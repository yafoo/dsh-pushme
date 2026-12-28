import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))

test('package manifest declares the verified DSH release line', () => {
  assert.equal(manifest.name, 'dsh-pushme')
  assert.equal(manifest.engines.dsh, '^0.4.0-rc.1')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.deepEqual(manifest.dsh.client.inject, ['@deepseek-ai/dsh-client-ui-settings'])
  assert.equal(manifest.exports['./client'], './client/client.js')
})
