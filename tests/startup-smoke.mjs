// Startup regressions use synthetic sessions and intercepted requests only.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { serve } from '../scripts/serve.mjs'

const server = await serve(0)
const base = `http://127.0.0.1:${server.address().port}/`
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/opt/pw-browsers/chromium' })
const session = { access_token: 'disposable-test-access', refresh_token: 'disposable-test-refresh', expires_at: 9999999999 }
let failures = 0

async function scenario(name, viewport, run, { signedIn = true, block = '', rejectModule = false } = {}) {
  const context = await browser.newContext({ viewport })
  const held = []
  let reached
  const reachedBlock = new Promise(resolve => { reached = resolve })
  await context.addInitScript(({ session, signedIn }) => {
    if (sessionStorage.getItem('startup-test-seeded')) return
    sessionStorage.setItem('startup-test-seeded', 'true')
    if (signedIn) localStorage.setItem('liann-hub-session-v1', JSON.stringify(session))
    localStorage.setItem('liann-hub-tour-done', 'true')
    localStorage.setItem('unrelated-saved-content', 'keep')
  }, { session, signedIn })
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (block && url.pathname === block) {
      reached()
      if (rejectModule) return route.abort()
      held.push(route); return
    }
    if (url.origin === new URL(base).origin) return route.continue()
    if (/fonts\.(googleapis|gstatic)\.com/.test(url.hostname)) return route.fulfill({ contentType: 'text/css', body: '' })
    if (url.pathname === '/v1/auth/config') return route.fulfill({ json: { authentication: { enabled: true, supabaseUrl: 'https://demo.supabase.co', publishableKey: 'test-key' } } })
    if (url.pathname === '/auth/v1/user') return route.fulfill({ json: { email: 'startup.qa@example.invalid', email_confirmed_at: '2026-12-06' } })
    if (url.pathname === '/admin/whoami') return route.fulfill({ json: { superAdmin: false } })
    if (url.pathname === '/learning/workspace') return route.fulfill({ json: { roles: [] } })
    return route.fulfill({ status: 404, json: { error: 'not_available' } })
  })
  const page = await context.newPage()
  try {
    await page.clock.install()
    await page.goto(base + '#downloads', { waitUntil: 'commit' })
    await page.waitForFunction(() => document.readyState !== 'loading')
    // The independent guard is async. Wait for its observable font activation
    // before advancing virtual time, including when the app module failed first.
    if (block !== '/css2') await page.waitForFunction(() => document.getElementById('hub-fonts')?.media === 'all')
    await run(page, reachedBlock, () => { block = '' })
    assert.equal(await page.evaluate(() => localStorage.getItem('unrelated-saved-content')), 'keep')
    if (signedIn) assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('liann-hub-session-v1'))), session)
    console.log(`ok   ${name}`)
  } catch (error) { failures++; console.error(`FAIL ${name}: ${error.message}`) }
  finally {
    for (const route of held) await route.abort().catch(() => {})
    await context.close()
  }
}

try {
  await scenario('an unavailable font host does not block sign-in', { width: 692, height: 768 }, async page => {
    await page.locator('#f1').waitFor({ timeout: 5000 })
    assert.equal(await page.locator('.hub-loading').count(), 0)
  }, { signedIn: false, block: '/css2' })

  await scenario('phone: stalled identity config exits the splash and retries the saved session', { width: 390, height: 844 }, async (page, reached, unblock) => {
    await reached
    await page.clock.fastForward(16000)
    await page.locator('#f1').waitFor({ timeout: 3000 })
    assert.match(await page.getByRole('alert').innerText(), /too long to respond/)
    assert.equal(await page.locator('.hub-loading').count(), 0)
    unblock()
    await page.getByRole('button', { name: 'Try opening LiANN again', exact: true }).click()
    await page.getByRole('heading', { name: 'Downloads', exact: true }).waitFor({ timeout: 5000 })
  }, { block: '/v1/auth/config' })

  await scenario('foldable: stalled access checks do not block the rest of the Hub', { width: 692, height: 768 }, async (page, reached) => {
    await reached
    await page.clock.fastForward(16000)
    await page.getByRole('heading', { name: 'Downloads', exact: true }).waitFor({ timeout: 3000 })
    assert.equal(await page.locator('.hub-loading').count(), 0)
    assert.equal(await page.getByRole('button', { name: 'Super Admin', exact: true }).count(), 0)
  }, { block: '/admin/whoami' })

  for (const viewport of [{ width: 390, height: 844 }, { width: 692, height: 768 }, { width: 1440, height: 900 }, { width: 844, height: 390 }]) {
    await scenario(`${viewport.width}x${viewport.height}: missing module offers a visible retry`, viewport, async (page, reached, unblock) => {
      await reached
      await page.clock.fastForward(21000)
      const retry = page.getByRole('button', { name: 'Try again', exact: true })
      await retry.waitFor({ timeout: 3000 })
      const fits = await retry.evaluate(el => {
        const r = el.getBoundingClientRect()
        return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth
      })
      assert.equal(fits, true)
      // The held first request stays paused. Reload issues a new request, which
      // uses the normal routes and can boot with the same saved credentials.
      unblock()
      await retry.click()
      await page.getByRole('heading', { name: 'Downloads', exact: true }).waitFor({ timeout: 5000 })
      assert.equal(await page.locator('.hub-loading').count(), 0)
    }, { block: '/src/app.js' })
  }

  await scenario('a rejected module download still offers recovery', { width: 390, height: 844 }, async page => {
    await page.clock.fastForward(21000)
    await page.getByRole('button', { name: 'Try again', exact: true }).waitFor({ timeout: 3000 })
  }, { block: '/src/app.js', rejectModule: true })
} finally {
  await browser.close()
  await new Promise(resolve => server.close(resolve))
}
if (failures) process.exitCode = 1
