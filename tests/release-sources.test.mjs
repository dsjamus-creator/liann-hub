import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const catalogue = JSON.parse(await readFile(new URL('../data/downloads.json', import.meta.url), 'utf8'))
const registry = JSON.parse(await readFile(new URL('../data/release-sources.json', import.meta.url), 'utf8'))

test('published extension versions retain their reconciled source branch and commit', () => {
  for (const release of registry.releases.filter(item => item.hubSlot)) {
    const entries = catalogue.filter(item => item.hubSlot === release.hubSlot)
    assert.equal(entries.length, 1, release.hubSlot)
    const item = entries[0]
    for (const field of ['product', 'version', 'sourceRepo', 'sourceRef', 'sourceCommit']) {
      assert.equal(item[field], release[field], `${release.product}: ${field}; reconcile the release registry before publishing`)
    }
    assert.match(item.sourceCommit, /^[a-f0-9]{40}$/)
    assert.equal(item.sourceRef, `refs/heads/release/hub-${item.version}`)
    assert.ok(item.file && item.sha256 && item.bytes, 'published release must retain artifact integrity metadata')
  }
})

test('the Pinyin deployment is attributed to its actual Sites repository', () => {
  const release = registry.releases.find(item => item.product === 'pinyin-playtest')
  assert.equal(release.sourceProvider, 'sites')
  assert.ok(release.sourceRepo.endsWith(`/${release.projectId}.git`))
  assert.match(release.sourceCommit, /^[a-f0-9]{40}$/)
  assert.notEqual(release.sourceCommit, release.githubMirror.sourceCommit)
  assert.equal(release.sourceRef, 'refs/heads/main')
})
