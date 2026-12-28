import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'

import { RuntimeStateStore, runtimeStatePath } from '../lib/state.js'

test('runtime state keeps delivery metadata atomically, survives reload and drops the legacy usage cache', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-pushme-state-'))
  try {
    assert.equal(runtimeStatePath({ DSH_HOME: dir }, 'ignored'), join(dir, 'pushme', 'state.json'))
    const file = join(dir, 'pushme', 'state.json')
    const store = new RuntimeStateStore(file)
    assert.deepEqual(await store.load(), { version: 2, summary: null })
    assert.equal(await store.update({ summary: { lastDeliveredSignature: 'abc' } }), true)
    const raw = JSON.parse(await readFile(file, 'utf8'))
    assert.deepEqual(raw, {
      version: 2,
      summary: { lastDeliveredSignature: 'abc' },
    })
    const reloaded = new RuntimeStateStore(file)
    assert.deepEqual(await reloaded.load(), raw)
    await writeFile(file, JSON.stringify({
      version: 1,
      usage: { version: 1, days: { '2026-12-27': { total: 25 } } },
      summary: { lastDeliveredSignature: 'old' },
    }))
    const migrated = new RuntimeStateStore(file)
    assert.deepEqual(await migrated.load(), { version: 2, summary: { lastDeliveredSignature: 'old' } })
    await migrated.update({ summary: { lastDeliveredSignature: 'new' } })
    assert.equal('usage' in JSON.parse(await readFile(file, 'utf8')), false)
    await writeFile(file, '{broken', 'utf8')
    const damaged = new RuntimeStateStore(file)
    assert.deepEqual(await damaged.load(), { version: 2, summary: null })
    assert.match(damaged.loadWarning, /Could not read/)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
