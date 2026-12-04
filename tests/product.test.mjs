import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, access } from 'node:fs/promises'
import { APPS } from '../src/config.js'
import { parseManifest } from '../src/downloads.js'
import { alsoFrom, setThemeMode, THEME_SWITCH, detectOS, orderPlatforms, platformModel, productHTML, STORES } from '../src/product.js'

const BASE = 'https://app.lwliann.com/data/downloads.json'
const products = JSON.parse(await readFile(new URL('../data/products.json', import.meta.url), 'utf8')).products
const manifest = parseManifest(JSON.parse(await readFile(new URL('../data/downloads.json', import.meta.url), 'utf8')), BASE)

test('every product has a page shell, an app card and manifest slots that exist', async () => {
  for (const p of products) {
    const shell = await readFile(new URL(`../${p.id}.html`, import.meta.url), 'utf8')
    assert.match(shell, new RegExp(`data-product="${p.id}"`), `${p.id}.html names its product`)
    assert.ok(shell.includes('src/product.js'), `${p.id}.html loads the product module`)
    assert.ok(shell.includes(`https://app.lwliann.com/${p.id}`), `${p.id}.html carries its canonical address`)
    if (p.app) {
      const app = APPS.find(a => a.id === p.app)
      assert.ok(app, `${p.id} → app card ${p.app}`)
      assert.equal(app.page, p.id, `${app.id}.page points back at the product`)
      assert.equal(app.g, p.glyph, `${p.id} glyph matches the card`)
    }
    for (const pl of p.platforms) {
      if (pl.slot) assert.ok(manifest.some(d => d.slot === pl.slot), `${p.id} ${pl.os} → slot ${pl.slot}`)
      if (pl.store) assert.ok(STORES[pl.store], `${p.id} ${pl.os} store ${pl.store}`)
      assert.ok(['ok', 'testing', 'soon'].includes(pl.status), `${p.id} ${pl.os} status`)
    }
  }
  for (const a of APPS.filter(a => a.page)) {
    assert.ok(products.some(p => p.id === a.page), `${a.id} → product ${a.page}`)
    await access(new URL(`../${a.page}.html`, import.meta.url))
  }
})

test('the visitor platform comes from the user agent, and their row goes first', () => {
  assert.equal(detectOS('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36'), 'android')
  assert.equal(detectOS('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15'), 'ios')
  assert.equal(detectOS('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130'), 'windows')
  assert.equal(detectOS('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15'), 'mac')
  assert.equal(detectOS(''), 'other')
  const poly = products.find(p => p.id === 'polyflow')
  assert.deepEqual(orderPlatforms(poly.platforms, 'android').map(p => p.os), ['android', 'web', 'windows', 'mac', 'mac'])
  assert.deepEqual(orderPlatforms(poly.platforms, 'windows').map(p => p.os), ['windows', 'web', 'android', 'mac', 'mac'])
  assert.deepEqual(orderPlatforms(poly.platforms, 'other').map(p => p.os), ['web', 'android', 'windows', 'mac', 'mac'])
  const dual = products.find(p => p.id === 'dual-subs')
  assert.equal(orderPlatforms(dual.platforms, 'mac')[0].os, 'chrome', 'a desktop visitor sees the browser rows first')
})

test('a platform row offers Open, a store badge or a checked file from the same record', async () => {
  const poly = products.find(p => p.id === 'polyflow')
  const windows = platformModel(poly.platforms.find(p => p.os === 'windows'), manifest)
  assert.equal(windows.status.text, 'Version 0.1.2 · Download')
  assert.deepEqual(windows.buttons.map(b => [b.kind, b.disabled || false, b.primary || false]), [['store', true, false], ['file', false, true]])
  assert.match(windows.buttons[1].href, /PolyFlow-Setup-0\.1\.2\.exe$/)
  assert.match(windows.buttons[1].meta, /Version 0\.1\.2 · 119 MB/)
  assert.equal(windows.buttons[1].sha256, undefined, 'the checksum stays on the Downloads page')
  const android = platformModel(poly.platforms.find(p => p.os === 'android'), manifest)
  assert.match(android.buttons[1].href, /PolyFlow-Android-0\.1\.1\.apk$/)
  const web = platformModel(poly.platforms.find(p => p.os === 'web'), manifest)
  assert.deepEqual(web.buttons.map(b => b.label), ['Open']); assert.equal(web.status.text, 'Ready')
  const ios = platformModel(products.find(p => p.id === 'alongside').platforms.find(p => p.os === 'ios'), manifest)
  assert.equal(ios.status.text, 'Coming soon'); assert.equal(ios.buttons[0].label, 'Coming to the App Store'); assert.equal(ios.buttons[0].disabled, true)
  const live = platformModel({ os: 'android', store: 'play', storeUrl: 'https://play.google.com/store/apps/details?id=com.lwliann.polyflow', status: 'ok' }, [])
  assert.equal(live.status.text, 'Ready'); assert.equal(live.buttons[0].href, 'https://play.google.com/store/apps/details?id=com.lwliann.polyflow'); assert.equal(live.buttons[0].primary, true, 'a live store badge is the primary action')
  const waiting = platformModel({ os: 'windows', slot: 'nope/none', status: 'soon' }, manifest)
  assert.equal(waiting.status.text, 'Waiting for the latest file'); assert.equal(waiting.status.cls, 'up'); assert.equal(waiting.buttons[0].disabled, true)
  const hubFiles = { 'hub/windows': /\/hub\/windows\/0\.1\.0\/LiANN-HUB-Setup-0\.1\.0\.exe\?v=/, 'hub/mac-x64': /\/hub\/mac-x64\/0\.1\.0\/LiANN-HUB-0\.1\.0-x64\.dmg\?v=/, 'hub/mac-arm64': /\/hub\/mac-arm64\/0\.1\.0\/LiANN-HUB-0\.1\.0-arm64\.dmg\?v=/ }
  for (const [slot, href] of Object.entries(hubFiles)) {
    const entry = manifest.find(d => d.slot === slot)
    assert.ok(entry, `${slot} is listed on the Downloads page`)
    assert.equal(entry.available, true, `${slot} has a file, size and checksum`)
    assert.match(entry.href, href)
    assert.match(entry.href, /^https:\/\/downloads\.lwliann\.com\//)
  }
})

test('the page escapes record text and shows every platform', () => {
  const html = productHTML({ id: 'x', app: 'poly', name: '<b>X</b>', glyph: '琴', kind: 'App', oneLine: 'One "line"', audience: 'A', points: ['<i>p</i>'],
    platforms: [{ os: 'web', url: 'https://example.com/?a=1&b=2', status: 'ok' }, { os: 'android', store: 'play', storeUrl: '', status: 'testing' }], links: [['G', 'https://example.com/g']], privacyUrl: 'https://example.com/p', support: 'a@b.c' }, [], 'android', [{ id: 'polyflow', glyph: '琴', name: 'PolyFlow' }])
  assert.ok(!html.includes('<b>X</b>') && html.includes('&lt;b&gt;X&lt;/b&gt;'))
  assert.ok(!html.includes('<i>p</i>'))
  assert.ok(html.includes('href="https://example.com/?a=1&amp;b=2"'))
  assert.match(html, /data-os="android"[\s\S]*data-os="web"/, 'the android visitor sees Android first')
  assert.ok(html.includes('Coming to Google Play') && html.includes('Privacy notice') && html.includes('mailto:a@b.c') && html.includes('href="/polyflow"'))
})

test('Dual Subs and PolyFlow never list each other under Also from; everything else does', () => {
  const ids = slug => alsoFrom(products, slug).map(p => p.id)
  assert.ok(!ids('dual-subs').includes('polyflow') && !ids('polyflow').includes('dual-subs'))
  assert.ok(ids('dual-subs').includes('alongside') && ids('polyflow').includes('lyricsync'))
  assert.ok(!ids('polyflow').includes('polyflow'), 'a page never lists itself')
  assert.equal(ids('pinyin-tiles').length, products.length - 1)
})

test('every product page offers Light and Dark, and the choice is stored under the hub key', () => {
  const html = productHTML(products[0], manifest, 'other', [])
  assert.ok(html.includes(THEME_SWITCH) && /data-mode="light"/.test(html) && /data-mode="dark"/.test(html))
  const root = { dataset: { ds: 'cadence', t: 'dark' } }, mem = {}
  const storage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = v } }
  setThemeMode('light', root, storage)
  assert.equal(root.dataset.t, 'light')
  assert.deepEqual(JSON.parse(mem['liann-hub-theme']), { ds: 'cadence', t: 'light' }, 'the hub palette is kept; only the mode changes')
  setThemeMode('sepia', root, storage)
  assert.equal(root.dataset.t, 'light', 'an unknown mode is ignored')
  assert.doesNotThrow(() => setThemeMode('dark', root, { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } }))
  assert.equal(root.dataset.t, 'dark', 'blocked storage still switches the page')
})

test('a product without app art (the hub) gets a full-width hero with no picture box', () => {
  const hub = { id: 'x', app: null, name: 'LiANN HUB', glyph: '', kind: 'Hub', oneLine: 'One place.', audience: 'Learners.', points: [], platforms: [{ os: 'web', url: 'https://example.com/', status: 'ok' }], links: [] }
  const html = productHTML(hub, manifest, 'other', [])
  assert.ok(html.includes('class="hero solo"') && !html.includes('class="pic"'))
  const poly = productHTML(products.find(p => p.id === 'polyflow'), manifest, 'other', [])
  assert.ok(poly.includes('class="hero"') && poly.includes('class="pic"'), 'app pages keep their picture')
})

test('the hub hero heading is the 3D wordmark and still reads LiANN HUB to assistive technology', () => {
  const html = productHTML({ id: 'x', app: null, name: 'LiANN HUB', glyph: '', kind: 'Hub', oneLine: 'One place.', audience: 'Learners.', points: [], platforms: [{ os: 'web', url: 'https://example.com/', status: 'ok' }], links: [] }, manifest, 'other', [])
  const h1 = html.match(/<h1>([\s\S]*?)<\/h1>/)[1]
  assert.ok(h1.includes('class="l3" aria-hidden="true"') && h1.includes('>Learning with<') && h1.includes('>LiANN<'))
  assert.match(h1, /<span class="vh">LiANN HUB<\/span>/)
  assert.match(productHTML(products.find(p => p.id === 'polyflow'), manifest, 'other', []), /<h1>PolyFlow<\/h1>/, 'app pages keep a plain heading')
})

test('the three Pinyin games link the games privacy notice, and every privacy link is a lwliann.com notice page', () => {
  for (const id of ['pinyin-tiles', 'pinyin-puzzle', 'mahjong-tones']) {
    const p = products.find(x => x.id === id)
    assert.equal(p.privacyUrl, 'https://lwliann.com/privacy-pinyin-games.html', `${id} links the games notice`)
    assert.ok(productHTML(p, manifest, 'other', []).includes('href="https://lwliann.com/privacy-pinyin-games.html" target="_blank" rel="noopener">Privacy notice</a>'), `${id} page shows it`)
  }
  for (const p of products) if (p.privacyUrl) assert.match(p.privacyUrl, /^https:\/\/lwliann\.com\/privacy-[a-z-]+\.html$/, `${p.id} privacy link`)
})


test('ReadReveal has its own web entry and all three verified desktop downloads', () => {
  const reader = products.find(p => p.id === 'readreveal')
  assert.ok(reader, 'the production ReadReveal product URL must resolve to a product')
  const rows = reader.platforms.map(p => platformModel(p, manifest))
  assert.equal(rows.find(p => p.os === 'web').buttons[0].href, 'https://lwl-backend-mhgo.onrender.com/readreveal/desktop.html')
  assert.deepEqual(rows.flatMap(p => p.buttons.filter(b => b.kind === 'file' && !b.disabled).map(b => b.href)).sort(),
    manifest.filter(d => d.product === 'readreveal' && d.available).map(d => d.href).sort())
  assert.equal(rows.flatMap(p => p.buttons.filter(b => b.kind === 'file' && !b.disabled)).length, 3)
  for (const row of rows.filter(p => p.os === 'windows')) assert.match(row.note, /unsigned/i)
  for (const row of rows.filter(p => p.os === 'mac')) assert.match(row.note, /signed and notarised/i)
  const html = productHTML(reader, manifest, 'windows', [])
  assert.match(html, /<h1>ReadReveal<\/h1>/)
  assert.match(html, /readreveal-notebook-20261202\.webp/)
  assert.ok(html.includes('class="pic"'), 'render the supplied notebook graphic')
  for (const row of rows.filter(p => ['android', 'ios'].includes(p.os))) {
    assert.ok(row.buttons.every(b => b.disabled), 'unreleased mobile downloads stay disabled')
    assert.match(row.note, /released|not available/)
  }
  assert.match(html, /login\?redirect=%2Freadreveal%2Fdesktop\.html/)
})
