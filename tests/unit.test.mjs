import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { parseManifest, safeFileUrl, formatBytes, downloadPlatform, downloadFunction } from '../src/downloads.js'
import { parseComics, clampPage, spreadsOf, spreadIndexOf, firstPageOf, visiblePages, lensGeometry } from '../src/comics.js'
import { createAccount } from '../src/account.js'
import { APPS, appUrl, config, TYPO } from '../src/config.js'
import { esc, vHub, vWho, statusOf, profileOf, sourceName } from '../src/views.js'

const BASE = 'https://app.lwliann.com/data/downloads.json'
const SHA = 'a'.repeat(64)

test('the shipped downloads manifest parses, and nothing without a checksum is offered', async () => {
  const raw = JSON.parse(await readFile(new URL('../data/downloads.json', import.meta.url), 'utf8'))
  const list = parseManifest(raw, BASE)
  assert.equal(list.length, raw.length)
  for (const d of list) assert.equal(d.available, Boolean(d.href && d.bytes && d.sha256))
})

test('every app that points at Downloads names a slot that exists in the manifest', async () => {
  const slots = new Set(JSON.parse(await readFile(new URL('../data/downloads.json', import.meta.url), 'utf8')).map(d => d.hubSlot))
  for (const a of APPS) for (const slot of [a.slot, ...(a.extraInstalls || []).map(item => item.slot)].filter(Boolean)) assert.ok(slots.has(slot), `${a.id} → ${slot}`)
})

test('downloads separate Windows, Mac, mobile devices and browser extensions', async () => {
  const list = parseManifest(JSON.parse(await readFile(new URL('../data/downloads.json', import.meta.url), 'utf8')), BASE)
  for (const product of ['polyflow', 'readreveal']) {
    assert.equal(downloadPlatform(list.find(d => d.slot === `${product}/windows`)), 'pc')
    for (const arch of ['arm64', 'x64']) assert.equal(downloadPlatform(list.find(d => d.slot === `${product}/mac-${arch}`)), 'mac')
  }
  assert.equal(downloadPlatform(list.find(d => d.slot === 'hub/mac-arm64')), 'mac')
  assert.equal(downloadPlatform(list.find(d => d.slot === 'phrasepath/android-test')), 'android')
  assert.equal(downloadPlatform(list.find(d => d.slot === 'dualsubs/extension')), 'extensions')
  assert.equal(downloadPlatform({ platform: 'Chrome/Edge on Windows and Mac' }), 'extensions')
  assert.equal(downloadFunction({product: 'polyflow'}), 'music')
  assert.equal(downloadFunction({product: 'readreveal'}), 'reading')
  assert.equal(downloadFunction({product: 'phrasepath'}), 'travel')
  assert.equal(downloadFunction({product: 'pinyin-tiles'}), 'word-games')
  assert.equal(downloadFunction({product: 'future-app'}), 'other')
  assert.equal(downloadPlatform({ platform: 'TestFlight for iPad' }), 'ios')
  assert.equal(downloadPlatform({ href: 'https://example.com/app.dmg' }), 'mac')
  assert.equal(downloadPlatform({ href: 'https://example.com/app.exe' }), 'pc')
  const html = vHub({ user: { email: 'qa@example.test' }, page: 'downloads', theme: { ds: 'liann', t: 'dark' }, downloads: list })
  assert.deepEqual([...html.matchAll(/data-download-platform="([^"]+)"/g)].map(match => match[1]), ['pc', 'android', 'mac', 'ios', 'extensions', 'resources'])
  for (const entry of list.filter(d => !['figures', 'bella-liann'].includes(d.product))) assert.equal(html.split(`data-slot="${entry.slot}"`).length - 1, 1, `${entry.slot} is shown once`)
  assert.match(html, /id="downloads-pc-music">Music<\/h3>/)
  assert.match(html, /id="downloads-mac-reading">Reading<\/h3>/)
})

test('a complete entry is downloadable; unsafe or incomplete ones are not', () => {
  const [ok, http, dots, noSha, js] = parseManifest([
    { hubSlot: 'a', name: 'A', file: 'files/a.zip', bytes: 10, sha256: SHA },
    { hubSlot: 'b', name: 'B', file: 'http://evil.example/b.zip', bytes: 10, sha256: SHA },
    { hubSlot: 'c', name: 'C', file: '../secret.zip', bytes: 10, sha256: SHA },
    { hubSlot: 'd', name: 'D', file: 'd.zip', bytes: 10, sha256: 'nope' },
    { hubSlot: 'e', name: 'E', file: 'javascript:alert(1)', bytes: 10, sha256: SHA },
  ], BASE)
  assert.equal(ok.available, true); assert.equal(ok.href, 'https://app.lwliann.com/data/files/a.zip')
  for (const d of [http, dots, noSha, js]) assert.equal(d.available, false, d.slot)
  assert.equal(safeFileUrl('https://cdn.example/x.zip', BASE), 'https://cdn.example/x.zip')
  assert.equal(formatBytes(65252918), '65 MB')
})

test('Game 3 on the hub opens the web game and links to its Windows download', () => {
  const tones = APPS.find(a => a.id === 'tones')
  assert.equal(tones.st, 'ok')
  assert.equal(appUrl(tones), 'https://playtest.lwliann.com/playtest/Tones')
  assert.equal(statusOf(tones, []).text, 'Ready')
})

test('web games open on the games origin', () => {
  assert.equal(appUrl(APPS.find(a => a.id === 'tiles')), 'https://playtest.lwliann.com/playtest/game/')
  assert.equal(appUrl(APPS.find(a => a.id === 'puzzle')), 'https://playtest.lwliann.com/playtest/puzzle/')
})

test('rendering escapes names from the server', () => {
  const html = vHub({ user: { email: 'x@y.z' }, page: 'library', theme: { ds: 'liann', t: 'dark' },
    setlists: { status: 'ok', items: [{ id: '00000000-0000-0000-0000-000000000000', name: '<img src=x onerror=alert(1)>', words: 2 }] } })
  assert.ok(!html.includes('<img src=x'))
  assert.equal(esc(`"'<>&`), '&quot;&#39;&lt;&gt;&amp;')
  assert.deepEqual(profileOf({ email: 'ann.mingen@example.com' }), { name: 'Ann Mingen', g: 'A' })
})

function fakeServer() {
  const calls = [], store = new Map()
  const storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) }
  const reply = (status, body) => ({ ok: status < 400, status, json: async () => body })
  const routes = {
    'GET https://api.test/v1/auth/config': () => reply(200, { authentication: { enabled: true, supabaseUrl: 'https://sb.test', publishableKey: 'pk' } }),
    'POST https://sb.test/auth/v1/otp': () => reply(200, {}),
    'POST https://sb.test/auth/v1/verify': opts => JSON.parse(opts.body).token === '123456'
      ? reply(200, { access_token: 'at1', refresh_token: 'rt1', expires_in: 3600, user: { email: 'a@b.c' } }) : reply(403, { error_code: 'otp_expired', msg: 'Token has expired or is invalid' }),
    'POST https://sb.test/auth/v1/token?grant_type=refresh_token': () => reply(200, { access_token: 'at2', refresh_token: 'rt2', expires_in: 3600 }),
    'GET https://sb.test/auth/v1/user': () => reply(200, { email: 'A@B.C', email_confirmed_at: '2026-10-12' }),
    'GET https://be.test/learning/setlists': opts => opts.headers.Authorization?.startsWith('Bearer ') ? reply(200, { setlists: [{ id: 'x', name: 'L', words: 3 }] }) : reply(401, {}),
  }
  const fetchImpl = async (url, opts = {}) => { const key = `${opts.method || 'GET'} ${url}`; calls.push(key); return (routes[key] || (() => reply(404, {})))(opts) }
  return { calls, store, storage, fetchImpl }
}

test('admin discovery trusts the backend role and admin requests never send cookies', async () => {
  const f = fakeServer(), requests = []
  let role = false
  const acct = createAccount({ pinyinApi: 'https://api.test', backend: 'https://be.test', storage: f.storage,
    fetchImpl: async (url, opts) => {
      if (!url.includes('/admin/')) return f.fetchImpl(url, opts)
      requests.push({ url, opts })
      return { ok: true, status: 200, json: async () => ({ email: 'a@b.c', superAdmin: role }) }
    } })
  await acct.verifyCode('a@b.c', '123456')
  assert.equal(await acct.adminAccess(), null)
  role = true
  assert.equal((await acct.adminAccess()).superAdmin, true)
  assert.equal((await acct.adminRequest('/me')).body.isAdmin, true)
  await acct.adminRequest('/admin/staff/a%40b.c/permissions', 'PUT', '{"permissions":[]}')
  for (const { opts } of requests) {
    assert.equal(opts.credentials, 'omit'); assert.equal(opts.headers.Authorization, 'Bearer at1')
    assert.equal(opts.cache, 'no-store')
  }
  for (const path of ['https://evil.example/admin/staff', '//evil.example/admin/staff', '/admin/../me', '/admin/%2e%2e/me', '/student'])
    await assert.rejects(acct.adminRequest(path), /Unknown admin request/)
  await assert.rejects(acct.adminRequest('/admin/staff', 'TRACE'), /Invalid admin request/)
})

test('the right-side admin rail and embedded controls require a verified super admin and an adult profile', () => {
  const s = { user: { email: 'a@b.c' }, page: 'admin', theme: { ds: 'liann', t: 'dark' } }
  for (const state of [s, { ...s, admin: { superAdmin: false } }, { ...s, admin: { superAdmin: true }, learner: { id: 'child' } }]) {
    const html = vHub(state)
    assert.ok(!html.includes('id="admin-frame"')); assert.ok(!html.includes('class="admin-rail"'))
  }
  const html = vHub({ ...s, admin: { superAdmin: true }, adminSection: 'staff' })
  assert.ok(html.includes('class="admin-rail"'))
  assert.ok(html.includes('data-admin="staff"'))
  assert.ok(html.includes('src="https://lwl-backend-mhgo.onrender.com/hub-admin"'))
  assert.ok(html.includes('title="AlongSide Super Admin controls"'))
})

test('email code sign-in stores a session and reads SetLists with a bearer token', async () => {
  const f = fakeServer(); let clock = 1_000_000_000_000
  const acct = createAccount({ pinyinApi: 'https://api.test', backend: 'https://be.test', fetchImpl: f.fetchImpl, storage: f.storage, now: () => clock })
  await acct.requestCode('a@b.c')
  await assert.rejects(acct.verifyCode('a@b.c', '000000'), /wrong or has expired/)
  assert.deepEqual(await acct.verifyCode('a@b.c', '123456'), { email: 'a@b.c', confirmed: true })
  assert.equal((await acct.setlists())[0].words, 3)
  clock += 2 * 3600 * 1000 // token expired → refreshed once
  assert.equal(await acct.accessToken(), 'at2')
  assert.ok(f.calls.includes('POST https://sb.test/auth/v1/token?grant_type=refresh_token'))
  await acct.signOut()
  assert.equal(acct.hasSession(), false)
  await assert.rejects(acct.setlists(), /Sign in/)
})

test('the sign-in email link returns to this site, and the session in the address is accepted', async () => {
  const f = fakeServer(), sent = []
  const redirect = 'POST https://sb.test/auth/v1/otp?redirect_to=https%3A%2F%2Fapp.test%2F'
  const fetchImpl = async (u, o = {}) => { sent.push(`${o.method || 'GET'} ${u}`); return f.fetchImpl(u, o) }
  const acct = createAccount({ pinyinApi: 'https://api.test', backend: 'https://be.test', fetchImpl, storage: f.storage, origin: 'https://app.test' })
  // Supabase is asked to send the email link back here, not to the project's default site (the Pinyin Tiles game).
  const orig = f.fetchImpl; f.fetchImpl = async (u, o = {}) => (`${o.method || 'GET'} ${u}` === redirect ? { ok: true, status: 200, json: async () => ({}) } : orig(u, o))
  await acct.requestCode('a@b.c')
  assert.ok(sent.includes(redirect))
  // Other fragments (page links) are not sign-in links.
  assert.equal(acct.acceptLink('#read/ep1a'), null)
  assert.equal(acct.acceptLink(''), null)
  assert.equal(acct.hasSession(), false)
  // A sign-in link: the session comes in the fragment and the user is then looked up as usual.
  assert.deepEqual(acct.acceptLink('#access_token=at9&refresh_token=rt9&expires_in=3600&token_type=bearer&type=magiclink'), { ok: true })
  assert.equal(acct.hasSession(), true)
  assert.deepEqual(await acct.user(), { email: 'a@b.c', confirmed: true })
  // A half-formed fragment is refused rather than stored.
  const acct2 = createAccount({ pinyinApi: 'https://api.test', backend: 'https://be.test', fetchImpl: f.fetchImpl, storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }, origin: 'https://app.test' })
  assert.throws(() => acct2.acceptLink('#access_token=at9'), /incomplete/)
})

test('a sign-in link that was already used says so and points at the code', () => {
  const f = fakeServer()
  const acct = createAccount({ pinyinApi: 'https://api.test', backend: 'https://be.test', fetchImpl: f.fetchImpl, storage: f.storage })
  const used = acct.acceptLink('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired')
  assert.equal(used.ok, false)
  assert.match(used.message, /already used or has expired.*code/)
  assert.equal(acct.hasSession(), false)
  assert.match(acct.acceptLink('#error=server_error&error_description=Something+broke').message, /Something broke/)
})

test('a missing learner profile leads to AlongSide through a one-time pass, on AlongSide addresses only', async () => {
  const f = fakeServer(), profile = { url: 'https://be.test/student#profile', sessionPass: { url: 'https://be.test/learning/session-pass', next: '/student#profile' } }
  const acct = createAccount({ pinyinApi: 'https://api.test', backend: 'https://be.test', fetchImpl: f.fetchImpl, storage: f.storage })
  await acct.verifyCode('a@b.c', '123456')
  let sent
  const pass = (url = 'https://be.test/auth/liann/continue#pass=abc') => opts => { sent = opts; return { ok: true, status: 200, json: async () => ({ url, expiresInSeconds: 60 }) } }
  const route = (key, fn) => { const orig = f.fetchImpl; f.fetchImpl = async (u, o = {}) => `${o.method || 'GET'} ${u}` === key ? fn(o) : orig(u, o) }
  const acct2 = () => createAccount({ pinyinApi: 'https://api.test', backend: 'https://be.test', fetchImpl: (u, o) => f.fetchImpl(u, o), storage: f.storage })

  route('GET https://be.test/learning/setlists', () => ({ ok: false, status: 403, json: async () => ({ error: 'not_a_student', profile }) }))
  const error = await acct2().setlists().then(() => null, e => e)
  assert.equal(error.code, 'not_a_student')
  assert.deepEqual(error.profile, profile)

  route('POST https://be.test/learning/session-pass', pass())
  assert.equal(await acct2().profileLink(profile), 'https://be.test/auth/liann/continue#pass=abc')
  assert.equal(sent.headers.Authorization, 'Bearer at1')
  assert.deepEqual(JSON.parse(sent.body), { next: '/student#profile' })

  // A reply naming another site is never followed: the pass request stays on AlongSide, and so does the result.
  await acct2().profileLink({ sessionPass: { url: 'https://evil.test/steal', next: '//evil.test' } })
  assert.deepEqual(JSON.parse(sent.body), { next: '/student#profile' })
  route('POST https://be.test/learning/session-pass', pass('https://evil.test/x'))
  await assert.rejects(acct2().profileLink(profile), /unexpected address/)

  // An AlongSide without the pass yet: open the form itself.
  route('POST https://be.test/learning/session-pass', () => ({ ok: false, status: 404, json: async () => ({}) }))
  assert.equal(await acct2().profileLink(undefined), 'https://be.test/student#profile')
})

test('the Library asks for the learner profile instead of showing an error', () => {
  const html = vHub({ user: { email: 'x@y.z' }, page: 'library', theme: { ds: 'liann', t: 'dark' }, setlists: { status: 'needs_profile' } })
  assert.match(html, /id="finishprofile"/)
  assert.match(html, /Finish your learner profile/)
  assert.doesNotMatch(html, /id="retrylib"/)
  const after = vHub({ user: { email: 'x@y.z' }, page: 'library', theme: { ds: 'liann', t: 'dark' }, setlists: { status: 'needs_profile', opened: true } })
  assert.match(after, /id="retrylib"/)
})

test('households: switched-off AlongSide hides them; profile SetLists use profileId', async () => {
  const f = fakeServer(), seen = []
  const acct = createAccount({ pinyinApi: 'https://api.test', backend: 'https://be.test', fetchImpl: (u, o = {}) => { seen.push(`${o.method || 'GET'} ${u}`); return f.fetchImpl(u, o) }, storage: f.storage })
  await acct.verifyCode('a@b.c', '123456')
  assert.equal(await acct.household(), null, 'a 404 means households are switched off')
  await acct.setlists('11111111-2222-4333-8444-555555555555').catch(() => {})
  assert.ok(seen.includes('GET https://be.test/learning/setlists?profileId=11111111-2222-4333-8444-555555555555'))
  await assert.rejects(acct.setlists('../../admin'), /Unknown profile/)
})

test('the picker lists child profiles and the Plan page shows the household only when switched on', () => {
  const base = { user: { email: 'ann@example.com' }, theme: { ds: 'liann', t: 'dark' } }
  const family = { household: { id: 'h', plan: 'family', role: 'owner', limits: { adults: 2, children: 4 } },
    members: [{ email: 'ann@example.com', role: 'owner', me: true, accountId: 'a' }], children: [{ id: '11111111-2222-4333-8444-555555555555', name: '<Mei>' }], invites: [], invitations: [] }
  const who = vWho({ ...base, household: family })
  assert.match(who, /data-pickchild="11111111-2222-4333-8444-555555555555"/)
  assert.ok(!who.includes('<Mei>'), 'names are escaped')
  assert.match(who, /id="addprofile"/)
  assert.doesNotMatch(vWho({ ...base, household: null }), /addprofile|pickchild/)
  const plan = vHub({ ...base, page: 'plan', household: family, policies: [{ slug: 'terms', title: 'Terms', version: 2, body_text: 'T' }] })
  assert.match(plan, /<h2>Household<\/h2>/); assert.match(plan, /id="hhchild"/); assert.match(plan, /id="hhinvite"/); assert.match(plan, /Terms \(version 2\)/)
  assert.doesNotMatch(vHub({ ...base, page: 'plan', household: null }), /<h2>Household<\/h2>/)
  const couple = { ...family, household: { ...family.household, plan: 'couple', limits: { adults: 2, children: 0 } }, children: [] }
  assert.doesNotMatch(vHub({ ...base, page: 'plan', household: couple }), /id="hhchild"/, 'Couple plans have no child profiles')
})

test('config holds public addresses only', async () => {
  const src = await readFile(new URL('../src/config.js', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /(service_role|sb_secret_|sb_publishable_|eyJhbGci)/)
  assert.equal(config.hubOrigin, 'https://app.lwliann.com')
})

test('Game 3 Unity files and the Issue One PDF are Claude-produced; every other download is expected from Codex', async () => {
  const raw = JSON.parse(await readFile(new URL('../data/downloads.json', import.meta.url), 'utf8'))
  for (const e of raw) assert.equal(e.producer, ['mahjong-tones', 'bella-liann'].includes(e.product) ? 'claude' : 'codex', e.hubSlot)
})

test('SetList sources show product names, and unknown ones pass through', () => {
  assert.equal(sourceName('lyricsync'), 'LyricSync')
  assert.equal(sourceName('liann-mahjong-tones'), 'Mahjong Tones')
  assert.equal(sourceName('something-new'), 'something-new')
})

test('comic manifest: only episodes with a usable page, https or relative URLs only, in episode order', () => {
  const base = 'https://app.lwliann.com/'
  const eps = parseComics({ episodes: [
    { id: 'ep2', title: 'Two', number: 2, pages: ['https://downloads.lwliann.com/c/2/1.webp'] },
    { id: 'ep1', title: 'One', number: 1, summary: 'Start', cover: 'assets/comic-1.jpg', pages: [{ src: 'assets/comic-1.jpg', alt: 'Bella in the cockpit' }, 'javascript:alert(1)', 'http://evil.example/x.jpg', { src: '../escape.jpg' }, 42] },
    { id: 'empty', title: 'No pages', pages: [] },
    { id: 'bad', pages: ['assets/a.jpg'] },
  ] }, base)
  assert.deepEqual(eps.map(e => e.id), ['ep1', 'ep2'])
  assert.deepEqual(eps[0].pages, ['https://app.lwliann.com/assets/comic-1.jpg'])
  assert.deepEqual(eps[0].alts, ['Bella in the cockpit'])
  assert.equal(eps[0].cover, 'https://app.lwliann.com/assets/comic-1.jpg')
  assert.equal(eps[1].cover, eps[1].pages[0])
  assert.deepEqual(parseComics({ episodes: [] }, base), [])
  assert.deepEqual(parseComics(null, base), [])
})

test('comic reader clamps page numbers', () => {
  assert.equal(clampPage(-3, 5), 0); assert.equal(clampPage(9, 5), 4); assert.equal(clampPage(2, 5), 2)
  assert.equal(clampPage(NaN, 5), 0); assert.equal(clampPage(0, 0), 0)
})

test('comic spreads: cover alone on the right, then pairs, an odd last page alone on the left', () => {
  assert.deepEqual(spreadsOf(6), [[null, 0], [1, 2], [3, 4], [5, null]])
  assert.deepEqual(spreadsOf(5), [[null, 0], [1, 2], [3, 4]])
  assert.deepEqual(spreadsOf(1), [[null, 0]]); assert.deepEqual(spreadsOf(0), [])
  assert.deepEqual([0, 1, 2, 3, 4, 5].map(i => spreadIndexOf(i, 6)), [0, 1, 1, 2, 2, 3])
  assert.deepEqual(spreadsOf(6).map(firstPageOf), [0, 1, 3, 5])
  assert.deepEqual(visiblePages(2, 6, true), [1, 2]); assert.deepEqual(visiblePages(2, 6, false), [2])
})

test('magnifier lens: maps the cursor onto the page inside its box and ignores the letterbox', () => {
  const box = { left: 100, top: 50, width: 400, height: 600 }
  // page fills the box: cursor 100px right and 150px down from the top-left corner, 2x lens of 100px
  assert.deepEqual(lensGeometry({ box, natural: { w: 800, h: 1200 }, align: 'left', x: 200, y: 200, zoom: 2, size: 100 }),
    { bgSize: [800, 1200], bgPos: [-150, -250] })
  // a wide page in a tall box is centred vertically: the bands above and below are not the page
  assert.equal(lensGeometry({ box, natural: { w: 800, h: 400 }, align: 'left', x: 200, y: 100, zoom: 2, size: 100 }), null)
  assert.notEqual(lensGeometry({ box, natural: { w: 800, h: 400 }, align: 'left', x: 200, y: 350, zoom: 2, size: 100 }), null)
  // a page pushed against the right edge (left page of a spread) starts partway across its box
  assert.equal(lensGeometry({ box, natural: { w: 400, h: 1200 }, align: 'right', x: 110, y: 200, zoom: 2, size: 100 }), null)
  assert.equal(lensGeometry({ box, natural: { w: 0, h: 0 }, align: 'left', x: 200, y: 200, zoom: 2, size: 100 }), null)
})

test('workspace actions use a constrained one-time pass and reject outside destinations', async () => {
 const data=new Map([['liann-hub-session-v1',JSON.stringify({access_token:'at',refresh_token:'rt',expires_at:9999999999})]])
 const requests=[]
 const account=createAccount({pinyinApi:'https://api.example.test',backend:'https://backend.example.test',storage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},fetchImpl:async(url,options)=>{requests.push({url,options});return Response.json({url:'https://backend.example.test/auth/liann/continue#pass=one-time'})}})
 assert.equal(await account.workspaceLink('/authorboard/'),'https://backend.example.test/auth/liann/continue#pass=one-time')
 assert.equal(requests[0].options.headers.Authorization,'Bearer at');assert.equal(JSON.parse(requests[0].options.body).next,'/authorboard/')
 assert.equal(await account.workspaceLink('/pinyin-challenge/'),'https://backend.example.test/auth/liann/continue#pass=one-time')
 assert.equal(JSON.parse(requests[1].options.body).next,'/pinyin-challenge/')
 for(const path of ['https://evil.example','//evil.example','/admin','/authorboard/../admin','/pinyin-challenge/../admin','/pinyin-challenge/?redirect=https://evil.example','/classroom/?lesson=x&role=tutor']) await assert.rejects(()=>account.workspaceLink(path))
 assert.equal(requests.length,2)
 await assert.rejects(()=>account.workspaceData('admin'))
})

test('sign-in typo hint catches common email-domain misspellings and never rewrites a real domain', () => {
  for (const [typo, fix] of [['gmial.com', 'gmail.com'], ['gamil.com', 'gmail.com'], ['gmil.com', 'gmail.com'], ['hotmial.com', 'hotmail.com'], ['outlok.com', 'outlook.com']]) assert.equal(TYPO[typo], fix)
  for (const real of ['gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.co.uk', 'outlook.com', 'yahoo.com', 'yahoo.co.uk', 'icloud.com', 'lwliann.com']) assert.equal(TYPO[real], undefined, `${real} is a real domain`)
  for (const fix of Object.values(TYPO)) assert.equal(TYPO[fix], undefined, `${fix} must not itself be treated as a typo`)
})


test('school challenge entry uses its verified school session without exposing the token in a URL', async t => {
 const previous=Object.getOwnPropertyDescriptor(globalThis,'sessionStorage')
 t.after(()=>{if(previous)Object.defineProperty(globalThis,'sessionStorage',previous);else delete globalThis.sessionStorage})
 const data=new Map([['liann-hub-school-session-v1',JSON.stringify({access_token:'school-token',expires_at:9999999999})]])
 Object.defineProperty(globalThis,'sessionStorage',{configurable:true,value:{getItem:k=>data.get(k),removeItem:k=>data.delete(k)}})
 const requests=[]
 const account=createAccount({pinyinApi:'https://api.example.test',backend:'https://backend.example.test',storage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},fetchImpl:async(url,options)=>{requests.push({url,options});return Response.json({url:'https://backend.example.test/auth/liann/continue#pass=one-time'})}})
 assert.equal(await account.workspaceLink('/pinyin-challenge/'),'https://backend.example.test/auth/liann/continue#pass=one-time')
 assert.equal(requests[0].url,'https://backend.example.test/api/pinyin-challenge/session-pass')
 assert.equal(requests[0].options.headers.Authorization,'Bearer school-token')
 assert.equal(requests[0].options.credentials,'omit')
 const html=vHub({institutional:true,user:{email:'test@example.invalid'},institutions:[]})
 assert.match(html,/data-workspace-open="\/pinyin-challenge\/"/)
 assert(!html.includes('school-token'))
})
