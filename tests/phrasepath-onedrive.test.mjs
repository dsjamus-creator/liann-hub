import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { mountOneDrive } from '../phrasepath/onedrive.js';
const A = '11111111-1111-4111-8111-111111111111';
class Element {
  constructor() { this.listeners = {}; this.children = []; this.textContent = ''; this.value = ''; this.hidden = false; this.disabled = false; }
  addEventListener(event, callback) { this.listeners[event] = callback; }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  showModal() { this.open = true; }
  close() { this.open = false; }
  async fire(event = 'click') { return this.listeners[event]?.(); }
}
function harness({ enabled = true, connected = true, downloadSwitch = false } = {}) {
  const elements = new Map(), requests = [], imports = [], downloads = [], intervals = new Map();
  let email = 'qa-a@example.invalid', opens = 0, nextInterval = 0;
  const element = selector => { if (!elements.has(selector)) elements.set(selector, new Element()); return elements.get(selector); };
  const document = { querySelector: element, createElement: () => new Element() };
  const config = { enabled, connected, accountId: A, connectionAttempt: 'previous-attempt', folder: null };
  const popup = { closed: false, location: 'about:blank', close() { this.closed = true; } };
  const window = {
    open() { opens++; return popup; },
    setInterval(callback) { const id = ++nextInterval; intervals.set(id, callback); return id; }, clearInterval(id) { intervals.delete(id); },
    async fetch(url, options) {
      downloads.push({ url, options });
      return { ok: true, async blob() { if (downloadSwitch) email = 'qa-b@example.invalid'; return new Blob(['Disposable QA']); } };
    },
  };
  const request = async (route, options) => {
    requests.push({ route, options });
    if (route === '/onedrive/config') return { ...config };
    if (route === '/onedrive/connect') return { authorizationUrl: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize?state=qa-state', connectionAttempt: 'new-attempt' };
    if (route.startsWith('/onedrive/items')) return { accountId: A, folder: { id: 'qa-folder', name: 'QA notes' }, items: [{ id: 'qa-file', name: 'disposable.txt', size: 13, folder: false, sourceKey: 'onedrive:qa-drive-item-hash' }], nextCursor: null };
    if (route === '/onedrive/connection') return { disconnected: true };
    throw Error('Unexpected request');
  };
  const ui = mountOneDrive({ request, account: { accessToken: async () => 'qa-lwl-token' }, api: 'https://backend.example.invalid/api/phrasepath',
    getEmail: () => email, importFiles: async (files, expected, check) => { check(); imports.push({ files, expected }); }, mimeFor: () => 'text/plain', document, window });
  return { ui, element, requests, imports, downloads, intervals, config, popup, opens: () => opens, switchAccount: () => { email = 'qa-b@example.invalid'; } };
}
async function selectFile(h) {
  await h.element('#importOneDriveFiles').fire();
  const checkbox = h.element('#oneDriveItems').children[0].children[0].children[0]; checkbox.checked = true; await checkbox.fire('change');
}

test('legacy or partially cached Notes markup remains usable without OneDrive controls', async () => {
  let requests = 0;
  for (const missing of ['all', '#oneDrivePicker']) {
    const ui = mountOneDrive({ request: async () => { requests++; throw Error('unexpected request'); },
      document: { querySelector: selector => missing === 'all' || selector === missing ? null : new Element() },
      window: {}, getEmail: () => 'qa-a@example.invalid' });
    await ui.load(); ui.reset();
  }
  assert.equal(requests, 0, 'optional integration never blocks the legacy Notes auth/import flow');
});

test('disabled setup leaves connection, folder and import controls disabled without opening Microsoft', async () => {
  const h = harness({ enabled: false, connected: false }); await h.ui.load();
  for (const selector of ['#connectOneDrive', '#chooseOneDriveFolder', '#importOneDriveFiles']) assert.equal(h.element(selector).disabled, true);
  await h.element('#connectOneDrive').fire(); assert.equal(h.opens(), 0); assert.equal(h.downloads.length, 0);
  assert.match(h.element('#oneDriveFolderState').textContent, /No connection is enabled/);
});
test('selected originals are downloaded through LWL and passed to the existing importer with canonical account binding', async () => {
  const h = harness(); await h.ui.load(); await selectFile(h); await h.element('#oneDriveImportSelected').fire();
  assert.equal(h.imports.length, 1); assert.equal(h.imports[0].expected, A);
  assert.equal(h.imports[0].files[0].phrasePathDriveFileId, 'onedrive:qa-drive-item-hash');
  assert.equal(h.element('#noteSource').value, 'Microsoft OneDrive');
  assert.equal(h.downloads[0].url, 'https://backend.example.invalid/api/phrasepath/onedrive/content/qa-file');
  assert.equal(h.downloads[0].options.headers['X-LWL-Account-ID'], A);
  assert.equal(h.downloads[0].options.redirect, 'error');
});
test('switching account during a download cancels the old selection before any Notes import', async () => {
  const h = harness({ downloadSwitch: true }); await h.ui.load(); await selectFile(h); await h.element('#oneDriveImportSelected').fire();
  assert.equal(h.imports.length, 0); assert.match(h.element('#oneDriveStatus').textContent, /account changed/);
});
test('a previous connected session cannot falsely complete a newer Microsoft connection attempt', async () => {
  const h = harness(); await h.ui.load(); await h.element('#connectOneDrive').fire();
  assert.equal(h.opens(), 1); assert.equal(h.intervals.size, 1);
  await [...h.intervals.values()][0](); assert.equal(h.intervals.size, 1);
  h.config.connectionAttempt = 'new-attempt'; await [...h.intervals.values()][0]();
  assert.equal(h.intervals.size, 0); assert.match(h.element('#oneDriveStatus').textContent, /No files have been imported/);
});
test('reset clears selected work and polling when the LWL session changes', async () => {
  const h = harness(); await h.ui.load(); await h.element('#connectOneDrive').fire(); h.switchAccount(); h.ui.reset();
  assert.equal(h.intervals.size, 0); assert.equal(h.element('#oneDrivePicker').open, false);
  assert.equal(h.element('#importOneDriveFiles').disabled, true);
});

const notesSource = readFileSync(new URL('../phrasepath/notes.js', import.meta.url), 'utf8');
const start = notesSource.indexOf('async function uploadAttachment('), end = notesSource.indexOf('async function driveRequest(', start);
const importerSource = notesSource.slice(start, end);
function importer({ existing = [], switchAfterText = false } = {}) {
  const writes = [], uploads = [], status = { textContent: '' };
  let changed = false;
  const context = {
    notes: existing, crypto: { randomUUID: () => 'new-qa-note' }, $: id => id === '#noteSource' ? { value: 'Microsoft OneDrive' } : status,
    say: text => { status.textContent = text; }, ext: () => 'txt', titleOf: file => file.name, pathOf: () => '', readText: async () => 'QA text',
    account: { accessToken: async () => 'qa-lwl-token' }, api: 'https://backend.example.invalid/api/phrasepath',
    request: async (path, options) => { writes.push({ path, options }); if (switchAfterText) changed = true; },
    fetch: async (url, options) => { uploads.push({ url, options }); return { ok: true }; }, loadNotes: async () => {}, console,
  };
  vm.runInNewContext(importerSource + ';this.run=importFiles', context);
  return { writes, uploads, status, run: files => context.run(files, A, () => { if (changed) throw Error('LWL account changed'); }) };
}
test('the expected account is sent on both note text and original attachment writes', async () => {
  const h = importer(); await h.run([{ name: 'qa.txt', size: 10 }]);
  assert.equal(h.writes[0].options.headers['X-LWL-Account-ID'], A);
  assert.equal(h.uploads[0].options.headers['X-LWL-Account-ID'], A);
});
test('an account switch after text save stops original attachment upload and later file writes', async () => {
  const h = importer({ switchAfterText: true });
  await assert.rejects(h.run([{ name: 'one.txt', size: 10 }, { name: 'two.txt', size: 10 }]), /account changed/);
  assert.equal(h.writes.length, 1); assert.equal(h.uploads.length, 0);
});
test('retrying a cloud original preserves existing note edits and reuses the note without duplicating it', async () => {
  const h = importer({ existing: [{ id: 'existing-qa-note', driveFileId: 'onedrive:qa', attachmentName: null, title: 'User edited title', body: 'User edited text' }] });
  await h.run([{ name: 'qa.txt', size: 10, phrasePathDriveFileId: 'onedrive:qa' }]);
  assert.equal(h.writes.length, 0, 'retry only attaches the original and never rewrites edited note text');
  assert.match(h.uploads[0].url, /existing-qa-note\/attachment$/);
  assert.match(h.status.textContent, /1 notes imported and synced/);
});
