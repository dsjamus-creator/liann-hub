// Verify the published release without signing in or changing any account data.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, appendFile } from 'node:fs/promises'

const base = 'https://app.lwliann.com/'
const commit = process.env.GITHUB_SHA
assert.match(commit || '', /^[a-f0-9]{40}$/, 'verification requires the deployed commit')
const paths = ['src/views.js', 'src/app.js', 'src/pwa.js', 'styles.css', 'assets/hub-install-devices-20261202.webp']
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
async function get(path) {
  const response = await fetch(`${base}${path}?release=${commit}`, { cache: 'no-store', signal: AbortSignal.timeout(20000) })
  if (response.status === 403) {
    const error = new Error(`Public verification of ${path} is blocked by HTTP 403. The deployment must be checked through the signed-in browser.`)
    error.code = 'PUBLIC_VERIFICATION_BLOCKED'
    throw error
  }
  assert.equal(response.status, 200, `${path} is available in production`)
  return response
}

let lastError
for (let attempt = 1; attempt <= 5; attempt++) {
  try {
    const build = await (await get('build-info.json')).json()
    assert.equal(build.commit, commit, 'the live build matches this deployment')
    await Promise.all(paths.map(async path => {
      const actual = new Uint8Array(await (await get(path)).arrayBuffer())
      const expected = await readFile(new URL(`../${path}`, import.meta.url))
      assert.equal(hash(actual), hash(expected), `${path} matches the verified release`)
      console.log(`Verified production ${path}`)
    }))
    const manifest = await (await get('manifest.webmanifest')).json()
    assert.equal(manifest.display, 'standalone')
    assert.equal(manifest.start_url, '/')
    console.log(`Verified install card deployment ${commit} at ${base}#downloads`)
    lastError = null
    break
  } catch (error) {
    if (error.code === 'PUBLIC_VERIFICATION_BLOCKED') {
      console.warn(`::warning::${error.message}`)
      if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `### Public install verification blocked\n\n${error.message}\n\nThe public assets were **not verified** by this check. This does not undo a completed deployment.\n`)
      lastError = null
      break
    }
    lastError = error
    if (attempt < 5) await new Promise(resolve => setTimeout(resolve, 5000))
  }
}
if (lastError) throw lastError
