import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'

// Verify the public bytes offered by the Hub, without credentials or local installation.
const manifest = JSON.parse(await readFile(new URL('../data/downloads.json', import.meta.url), 'utf8'))
const products = [['alongside', 'alongside-dashboard'], ['polyflow', 'polyflow'], ['readreveal', 'readreveal']]
const entries = products.flatMap(([slotProduct, product]) => ['windows', 'mac-arm64', 'mac-x64'].map(platform => {
  const slot = `${slotProduct}/${platform}`
  const entry = manifest.find(x => x.hubSlot === slot)
  if (!entry || entry.product !== product || !entry.file || !Number.isSafeInteger(entry.bytes) || !/^[0-9a-f]{64}$/.test(entry.sha256)) throw Error(`Incomplete desktop release: ${slot}`)
  const url = new URL(entry.file)
  if (url.protocol !== 'https:' || url.hostname !== 'downloads.lwliann.com') throw Error(`Unexpected download host: ${slot}`)
  return { ...entry, expectedPlatform: platform }
}))

async function publicGet(url, method = 'GET') {
  const response = await fetch(url, { method, signal: AbortSignal.timeout(120000) })
  if (new URL(response.url).hostname !== 'downloads.lwliann.com') throw Error('Unexpected download redirect')
  return response
}

async function verify(entry) {
  const base = new URL('./', entry.file)
  const metadataResponse = await publicGet(new URL('release.json', base))
  if (!metadataResponse.ok) throw Error(`${entry.hubSlot}: release metadata HTTP ${metadataResponse.status}`)
  const metadata = await metadataResponse.json()
  for (const key of ['product', 'version', 'bytes', 'sha256', 'sourceRepo', 'sourceCommit']) {
    if (metadata[key] !== entry[key]) throw Error(`${entry.hubSlot}: metadata differs for ${key}`)
  }
  if (metadata.platform !== entry.expectedPlatform || new URL(metadata.file, base).href !== entry.file) throw Error(`${entry.hubSlot}: metadata points to another installer`)
  const checksumResponse = await publicGet(new URL('SHA256SUMS.txt', base))
  if (!checksumResponse.ok || (await checksumResponse.text()).trim() !== `${entry.sha256}  ${metadata.file}`) throw Error(`${entry.hubSlot}: checksum file differs`)
  const response = await publicGet(entry.file)
  if (!response.ok || !response.body) throw Error(`${entry.hubSlot}: installer HTTP ${response.status}`)
  const hash = createHash('sha256')
  let bytes = 0
  for await (const chunk of response.body) { bytes += chunk.length; hash.update(chunk) }
  const sha256 = hash.digest('hex')
  if (bytes !== entry.bytes || sha256 !== entry.sha256) throw Error(`${entry.hubSlot}: public installer bytes differ`)
  console.log(`PASS ${entry.hubSlot}: ${bytes} bytes SHA-256 ${sha256}`)
  return { slot: entry.hubSlot, file: entry.file, version: entry.version, bytes, sha256, sourceCommit: entry.sourceCommit }
}

const verified = []
for (let offset = 0; offset < entries.length; offset += 3) verified.push(...await Promise.all(entries.slice(offset, offset + 3).map(verify)))

// These earlier private distributions must stay blocked when a new release is made public.
for (const path of ['/alongside-dashboard/windows/0.1.0/AlongSide-Dashboard-Setup-0.1.0.exe', '/alongside-dashboard/android/', '/mahjong-tones/windows/', '/bella-liann/issue-1/']) {
  const response = await publicGet(`https://downloads.lwliann.com${path}`, 'HEAD')
  if (response.status !== 403) throw Error(`Private distribution restriction changed: ${path} HTTP ${response.status}`)
}
await mkdir('test-results', { recursive: true })
await writeFile('test-results/desktop-download-integrity.json', JSON.stringify({ checkedAt: new Date().toISOString(), verified, privateRestrictions: 'Four protected paths remain HTTP 403' }, null, 2) + '\n')
console.log('PASS all nine desktop installers and existing private-distribution restrictions')
