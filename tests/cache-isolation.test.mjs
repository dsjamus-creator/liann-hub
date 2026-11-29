import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFile } from 'node:fs/promises'

test('Hub activation removes only obsolete Hub caches and waits for cleanup', async () => {
  const handlers = {}, deleted = [], events = []
  const keys = ['liann-hub-offline-v0', 'liann-hub-offline-v1', 'phrasepath-offline-v1', 'polyflow-static-v1', 'unrelated']
  const caches = {
    keys: async () => keys,
    delete: async key => { await Promise.resolve(); deleted.push(key); events.push('deleted'); return true },
  }
  const self = { addEventListener: (name, fn) => handlers[name] = fn, clients: { claim: async () => events.push('claimed') } }
  vm.runInNewContext(await readFile(new URL('../sw.js', import.meta.url), 'utf8'), { self, caches })
  let activation
  handlers.activate({ waitUntil: promise => activation = promise })
  await activation
  assert.deepEqual(deleted, ['liann-hub-offline-v0'])
  assert.deepEqual(events, ['deleted', 'claimed'])
})
