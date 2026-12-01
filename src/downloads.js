// Reads the registry's downloads manifest (downloads/manifest.json). An entry is offered for download only
// when it names a file, its size and its SHA-256; anything else shows as "waiting for the latest file".

const SHA256 = /^[0-9a-f]{64}$/

export function safeFileUrl(file, base) {
  if (typeof file !== 'string' || !file.trim()) return null
  let url
  try { url = new URL(file, base) } catch { return null }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && (url.hostname === 'localhost' || url.hostname === '127.0.0.1'))) return null
  if (file.split(/[\\/]/).includes('..')) return null
  return url.href
}

export function normaliseEntry(raw, base) {
  if (!raw || typeof raw !== 'object' || typeof raw.hubSlot !== 'string' || typeof raw.name !== 'string') return null
  const href = safeFileUrl(raw.file, base)
  const bytes = Number.isSafeInteger(raw.bytes) && raw.bytes > 0 ? raw.bytes : null
  const sha256 = typeof raw.sha256 === 'string' && SHA256.test(raw.sha256.toLowerCase()) ? raw.sha256.toLowerCase() : null
  return {
    slot: raw.hubSlot,
    product: String(raw.product || ''),
    name: raw.name,
    version: raw.version ? String(raw.version) : null,
    platform: raw.platform ? String(raw.platform) : '',
    builtAt: raw.builtAt ? String(raw.builtAt) : null,
    sourceRepo: raw.sourceRepo ? String(raw.sourceRepo) : null,
    sourceCommit: raw.sourceCommit ? String(raw.sourceCommit) : null,
    licenceNotes: raw.licenceNotes ? String(raw.licenceNotes) : null,
    installNote: raw.installNote ? String(raw.installNote) : null,
    href, bytes, sha256,
    available: Boolean(href && bytes && sha256),
  }
}

export function parseManifest(json, base) {
  const list = Array.isArray(json) ? json : Array.isArray(json?.items) ? json.items : []
  return list.map(item => normaliseEntry(item, base)).filter(Boolean)
}

export function formatBytes(n) {
  if (!n) return ''
  const units = ['bytes', 'KB', 'MB', 'GB']
  let i = 0, v = n
  while (v >= 1000 && i < units.length - 1) { v /= 1000; i++ }
  return `${i ? v.toFixed(v < 10 ? 1 : 0) : v} ${units[i]}`
}

// A file appears in one device section; books, artwork and other resources stay separate.
export function downloadPlatform(entry) {
  const platform = String(entry?.platform || '').toLowerCase()
  const slot = String(entry?.slot || '')
  if (/android/.test(platform) || /\/android(?:-|\/)/.test(slot)) return 'android'
  if (/\bios\b|iphone|ipad|testflight/.test(platform) || /\/ios(?:-|\/)/.test(slot)) return 'ios'
  if (/chrome\/edge|chrome.*edge|browser extension|offline web/.test(platform) || /\/extension$/.test(slot)) return 'extensions'
  if (/macos|\bmac\b/.test(platform) || /\/mac(?:-|\/)/.test(slot) || /\.(dmg|pkg)(?:[?#]|$)/i.test(entry?.href || '')) return 'mac'
  if (/windows|\bpc\b/.test(platform) || slot === 'mahjong-tones/test-build' || /\.(exe|msi|msix|appx)(?:[?#]|$)/i.test(entry?.href || '')) return 'pc'
  return 'resources'
}

export const DOWNLOAD_FUNCTIONS = [
  ['word-games', 'Word Games'],
  ['music', 'Music'],
  ['reading', 'Reading'],
  ['travel', 'Travel'],
  ['classroom', 'Teaching & classroom'],
  ['video', 'Video & subtitles'],
  ['hub', 'LiANN Hub'],
  ['other', 'Other apps'],
]

export function downloadFunction(entry) {
  const product = String(entry?.product || '')
  if (['pinyin-tiles', 'pinyin-puzzle', 'mahjong-tones', 'liann-mahjong-tones'].includes(product)) return 'word-games'
  if (['polyflow', 'lyricsync', 'lyricflow'].includes(product)) return 'music'
  if (product === 'readreveal') return 'reading'
  if (['phrasepath', 'phrasepath-notes'].includes(product)) return 'travel'
  if (['alongside', 'alongside-mobile', 'alongside-dashboard'].includes(product)) return 'classroom'
  if (product === 'dual-subs') return 'video'
  if (product === 'liann-hub') return 'hub'
  return 'other'
}

export async function loadDownloads(url, fetchImpl = fetch) {
  const base = new URL(url, globalThis.location?.href || 'https://app.lwliann.com/').href
  const response = await fetchImpl(base, { cache: 'no-cache' })
  if (!response.ok) throw new Error(`Downloads list unavailable (HTTP ${response.status})`)
  return parseManifest(await response.json(), base)
}
