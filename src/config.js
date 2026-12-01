// One place for every address the hub uses. Public URLs only: no keys or secrets live in this repo.
// The Supabase publishable key is fetched at run time from the Pinyin API, as the games do.
const override = globalThis.LIANN_HUB_CONFIG || {}

export const config = {
  hubOrigin: 'https://app.lwliann.com',
  gamesOrigin: 'https://playtest.lwliann.com',
  pinyinApi: 'https://api.pinyintiles.com',
  backend: 'https://lwl-backend-mhgo.onrender.com',
  downloadsManifest: 'data/downloads.json',
  comicsManifest: 'data/comics.json',
  ...override,
}

// st: 'ok' opens a web app (url, or path on the games origin; a slot adds a Downloads button for its installer); 'native' is a store or desktop build listed in Downloads;
// 'desk' is a desktop browser extension; 'soon' is announced but not available. page: the product's public page, app.lwliann.com/<page> (data/products.json).
export const APPS = [
  { id: 'tones', page: 'mahjong-tones', g: '声', name: 'LiANN Pinyin Mahjong Tones', kind: 'Game · web and Windows', desc: 'Match word and meaning, then enter the tones.', st: 'ok', path: '/playtest/Tones', slot: 'mahjong-tones/test-build' },
  { id: 'tiles', page: 'pinyin-tiles', g: '拼', name: 'Pinyin Tiles', kind: 'Game · web', desc: 'Build connected words.', st: 'ok', path: '/playtest/game/' },
  { id: 'puzzle', page: 'pinyin-puzzle', g: '谜', name: 'Pinyin Puzzle', kind: 'Game · web', desc: 'Solve across and down.', st: 'ok', path: '/playtest/puzzle/' },
  { id: 'dash', page: 'alongside', g: '伴', name: 'AlongSide', kind: 'App · web, PC and Mac', desc: 'Classes, whiteboards, SetLists and progress.', st: 'ok', url: 'https://lwl-backend-mhgo.onrender.com/app', slot: 'alongside/windows', installLabel: 'Windows PC', extraInstalls: [{ slot: 'alongside/mac-arm64', label: 'Mac · Apple silicon' }, { slot: 'alongside/mac-x64', label: 'Mac · Intel' }] },
  { id: 'readreveal', page: 'readreveal', g: '阅', name: 'ReadReveal', kind: 'Reading app · web, PC and Mac', slot: 'readreveal/windows', installLabel: 'Windows preview', extraInstalls: [{ slot: 'readreveal/mac-x64', label: 'Mac Intel preview' }, { slot: 'readreveal/mac-arm64', label: 'Mac Apple silicon preview' }], desc: 'Read documents, reveal translations and save words.', st: 'ok', url: 'https://lwl-backend-mhgo.onrender.com/readreveal' },
  { id: 'poly', page: 'polyflow', g: '琴', icon: '/assets/polyflow-icon.svg', name: 'PolyFlow', kind: 'App · web, PC and Mac', extraInstalls: [{ slot: 'polyflow/mac-x64', label: 'Mac Intel preview' }, { slot: 'polyflow/mac-arm64', label: 'Mac Apple silicon preview' }], desc: 'Play the song. The lyrics follow you.', st: 'ok', url: 'https://lwl-backend-mhgo.onrender.com/music-app/polyflow/studio.html', slot: 'polyflow/windows' },
  { id: 'phrasepath-notes', g: '旅', icon: '/assets/phrasepath-notes-icon.svg', name: 'PhrasePath Notes', kind: 'Notes · web', desc: 'Import and organize notes in your LWL account.', st: 'ok', url: 'https://app.lwliann.com/phrasepath/notes' },
  { id: 'phrasepath', g: '旅', icon: '/assets/phrasepath-notes-icon.svg', name: 'PhrasePath', kind: 'Trip tracker · web, Android and Windows tests', desc: 'Track trips, stops and photos with Google Maps or Mapbox.', st: 'ok', url: 'https://lwl-backend-mhgo.onrender.com/phrasepath', slot: 'phrasepath/android-test', installLabel: 'Android test', extraInstalls: [{ slot: 'phrasepath/windows-test', label: 'Windows test' }] },
  { id: 'lyric', page: 'lyricsync', g: '歌', icon: '/assets/lyricsync-icon.svg', name: 'LyricSync', kind: 'YouTube app · Chrome / Edge on desktop', desc: 'Capture and edit lyrics from YouTube. Hanzi · Pinyin · English · Personal use only', st: 'desk', yt: 1, slot: 'lyricsync/extension' },
  { id: 'dual', page: 'dual-subs', g: '字', icon: '/assets/dual-subs-icon.svg', name: 'Dual Subs', kind: 'YouTube app · Chrome / Edge on desktop', desc: 'Real Videos. MultiLingual subtitles. Curated Lyrics. Saved Words. Personal use only', st: 'desk', yt: 1, slot: 'dualsubs/extension' },
  { id: 'trans', g: '练', name: 'TransApp', kind: 'Practice app', desc: 'Practice App Coming Soon.', st: 'soon' },
  { id: 'game', g: '游', name: 'Coming video game', kind: 'Game · native', desc: 'Announced soon.', st: 'soon' },
]

// One six-digit email code for every LiANN sign-in (owner, 13 Oct 2026): Supabase Auth > Email > "Email OTP length" = 6.
// account.js still accepts 6–10 digits.
export const CODE_LENGTH = 6

// Common misspellings of email domains, offered back as "Did you mean …?" on the sign-in form.
export const TYPO = {
  'gmil.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.co': 'gmail.com',
  'gmial.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmail.con': 'gmail.com',
  'googlemail.co': 'googlemail.com',
  'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmal.com': 'hotmail.com',
  'outlok.com': 'outlook.com', 'outloo.com': 'outlook.com',
  'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com',
  'icloud.co': 'icloud.com', 'iclod.com': 'icloud.com',
}

export const appUrl = app => app.url || (app.path ? new URL(app.path, config.gamesOrigin).href : null)

// The menu of the approved hub design (claude.ai/artifact/VtAytf4capbkRU6NDA35yh).
export const NAV = [['home', 'Home'], ['apps', 'Apps & Updates'], ['library', 'Library'], ['read', 'Read'], ['figures', 'Figures'], ['discover', 'DEMOSCENE'], ['kids', 'Kids'], ['shop', 'Shop'], ['downloads', 'Downloads'], ['plan', 'Plan']]


