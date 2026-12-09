import test from 'node:test'
import assert from 'node:assert/strict'
import { createAccount } from '../src/account.js'

const never = () => new Promise(() => {})
const auth = { authentication: { enabled: true, supabaseUrl: 'https://auth.example.invalid', publishableKey: 'test-key' } }
function fixture(fetchImpl, expired = false) {
  const saved = JSON.stringify({ access_token: 'disposable-test-access', refresh_token: 'disposable-test-refresh', expires_at: expired ? 1 : 9999999999 })
  const values = new Map([['liann-hub-session-v1', saved], ['unrelated-saved-content', 'keep']])
  const storage = { getItem: k => values.get(k), setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) }
  return { values, saved, account: createAccount({ pinyinApi: 'https://config.example.invalid', backend: 'https://backend.example.invalid', storage, fetchImpl, requestTimeoutMs: 20 }) }
}
function preserved(f) {
  assert.equal(f.values.get('liann-hub-session-v1'), f.saved)
  assert.equal(f.values.get('unrelated-saved-content'), 'keep')
}

test('stalled startup configuration aborts and recovers without removing the session', async () => {
  let signal
  const f = fixture((_url, options) => { signal = options.signal; return never() })
  await assert.rejects(f.account.user(), { code: 'timeout' })
  assert.equal(signal.aborted, true)
  preserved(f)
})

test('a stalled response body also reaches the deadline', async () => {
  const f = fixture(async () => ({ status: 200, ok: true, json: never }))
  await assert.rejects(f.account.user(), { code: 'timeout' })
  preserved(f)
})

test('a stalled expired-session refresh keeps the saved credentials for retry', async () => {
  const f = fixture(async url => url.endsWith('/config') ? Response.json(auth) : never(), true)
  await assert.rejects(f.account.user(), { code: 'timeout' })
  preserved(f)
})

test('stalled permission checks time out without returning administrative access', async () => {
  const f = fixture(never)
  const results = await Promise.allSettled([f.account.adminAccess(), f.account.workspaceAccess()])
  assert.ok(results.every(r => r.status === 'rejected' && r.reason.code === 'timeout'))
  preserved(f)
})

test('a successful retry uses the original saved session', async () => {
  let available = false
  const f = fixture(async url => {
    if (!available) return never()
    return Response.json(url.endsWith('/config') ? auth : { email: 'startup.qa@example.invalid', email_confirmed_at: '2026-12-06' })
  })
  await assert.rejects(f.account.user(), { code: 'timeout' })
  available = true
  assert.deepEqual(await f.account.user(), { email: 'startup.qa@example.invalid', confirmed: true })
  preserved(f)
})
