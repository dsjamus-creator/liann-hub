import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const source = readFileSync(process.env.PHRASEPATH_IMPORT_SOURCE || new URL('../phrasepath/notes.js', import.meta.url), 'utf8');
const importStart = source.indexOf('async function importFiles(');
const importEnd = source.indexOf('async function driveRequest(', importStart);
assert.ok(importStart >= 0 && importEnd > importStart, 'batch importer exists');
const importFunction = source.slice(importStart, importEnd);
const driveStart = source.indexOf("$('#importDriveFiles').addEventListener('click',async()=>{");
const driveEnd = source.indexOf("$('#disconnectDriveFolder')", driveStart);
assert.ok(driveStart >= 0 && driveEnd > driveStart, 'Drive import control exists');
const driveHandler = source.slice(driveStart, driveEnd);

function harness({ existing = [], failed = [], selectedSource = 'Samsung Notes', docs = [] } = {}) {
  const elements = new Map(), writes = [], attachments = [];
  const element = id => {
    if (!elements.has(id)) elements.set(id, { textContent: '', value: id === '#noteSource' ? selectedSource : '', addEventListener(_event, callback) { this.click = callback; } });
    return elements.get(id);
  };
  const scope = {
    notes: existing, crypto: { randomUUID: () => 'qa-note-' + (writes.length + 1) },
    $: element, say: text => { element('#importStatus').textContent = text; },
    ext: file => file.name.split('.').pop(), titleOf: file => file.name, pathOf: () => 'Disposable QA',
    readText: async file => 'QA body: ' + file.name,
    request: async (path, options) => { writes.push({ path, ...JSON.parse(options.body) }); },
    uploadAttachment: async (_id, file) => { attachments.push(file.name); if (failed.includes(file.name)) throw Error('Simulated original upload error'); },
    loadNotes: async () => {}, console,
    openDrivePicker: async () => docs, googleDriveToken: async () => 'qa-dummy-token',
    fetch: async () => ({ ok: true, blob: async () => new Blob(['QA file'], { type: 'text/plain' }) }),
    File, Blob,
  };
  vm.runInNewContext(importFunction + driveHandler + ';this.run=importFiles', scope);
  return { scope, element, writes, attachments, status: () => element('#importStatus').textContent };
}
const file = name => ({ name, lastModified: 1796385600000 });

test('mixed batch preserves original-upload failures in the final result', async () => {
  const h = harness({ failed: ['failed-original.txt'] });
  await h.scope.run([file('complete.txt'), file('failed-original.txt')]);
  assert.equal(h.writes.length, 2, 'both note texts remain saved');
  assert.match(h.status(), /1 notes imported and synced/);
  assert.match(h.status(), /1 original attachments failed \(failed-original.txt\)/);
  assert.doesNotMatch(h.status(), /2 notes imported and synced/);
});
test('existing Drive imports are skipped without duplicate writes', async () => {
  const h = harness({ existing: [{ driveFileId: 'drive-existing', attachmentName: 'duplicate.txt' }] });
  await h.scope.run([{ ...file('duplicate.txt'), phrasePathDriveFileId: 'drive-existing' }, file('new.txt')]);
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].title, 'new.txt');
  assert.equal(h.attachments.length, 1);
  assert.match(h.status(), /1 already-imported Drive files skipped/);
});
test('all-original-upload-failure batch cannot finish as a successful import', async () => {
  const h = harness({ failed: ['one.txt', 'two.txt'] });
  await h.scope.run([file('one.txt'), file('two.txt')]);
  assert.match(h.status(), /2 original attachments failed/);
  assert.doesNotMatch(h.status(), /notes imported and synced/);
});
test('Google Drive button records the Drive source on imported notes', async () => {
  const h = harness({ docs: [{ id: 'drive-file', name: 'drive.txt', mimeType: 'text/plain' }] });
  await h.element('#importDriveFiles').click();
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].source, 'Google Drive');
  assert.equal(h.writes[0].driveFileId, 'drive-file');
});

