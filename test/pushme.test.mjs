import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import test from 'node:test'

import { applyConfigPatch, defaultConfig } from '../lib/config.js'
import { applyGroupToTitle, redact, sendPushme } from '../lib/pushme.js'

function configured(overrides = {}) {
  return applyConfigPatch(defaultConfig(), { enabled: true, pushKey: 'local-test-key', ...overrides })
}

async function withServer(run) {
  const requests = []
  const server = createServer((request, response) => {
    const chunks = []
    request.on('data', chunk => chunks.push(chunk))
    request.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8')
      requests.push({ method: request.method, url: request.url, headers: request.headers, body })
      if (request.url === '/prefix') {
        response.writeHead(200, { 'content-type': 'text/plain' })
        response.end('success\n')
      } else if (request.url === '/reject') {
        response.writeHead(200, { 'content-type': 'text/plain' })
        response.end('invalid local-test-key push_key=local-test-key')
      } else if (request.url === '/error') {
        response.writeHead(503, { 'content-type': 'text/plain' })
        response.end('temporarily unavailable local-test-key')
      } else if (request.url === '/redirect') {
        response.writeHead(302, { location: '/prefix' })
        response.end()
      } else {
        response.writeHead(404)
        response.end('not found')
      }
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const address = server.address()
  try {
    return await run({ base: `http://127.0.0.1:${address.port}`, requests })
  } finally {
    await new Promise(resolve => server.close(resolve))
  }
}

test('disabled or keyless configuration never calls fetch', async () => {
  let calls = 0
  const fetchImpl = async () => { calls += 1; throw new Error('must not be called') }
  const message = { type: 'text', title: 'title', content: 'content' }
  await assert.rejects(
    sendPushme({ ...configured(), enabled: false }, message, { fetchImpl }),
    error => error.code === 'DISABLED',
  )
  await assert.rejects(
    sendPushme(configured({ pushKey: '' }), message, { fetchImpl }),
    error => error.code === 'NO_KEY',
  )
  assert.equal(calls, 0)
})

test('a PushMe message posts the form directly to the configured service root', async () => {
  await withServer(async ({ base, requests }) => {
    const result = await sendPushme(configured({ endpoint: `${base}/prefix/` }), {
      type: 'chart', title: 'Token trend', content: 'line|3::100,200,300',
    })
    assert.deepEqual(result, { ok: true })
    assert.equal(requests.length, 1)
    const request = requests[0]
    assert.equal(request.method, 'POST')
    assert.equal(request.url, '/prefix')
    assert.match(request.headers['content-type'], /^application\/x-www-form-urlencoded/)
    assert.equal(request.headers.accept, 'text/plain')
    const form = new URLSearchParams(request.body)
    assert.equal(form.get('push_key'), 'local-test-key')
    assert.equal(form.get('title'), 'Token trend[#DSH]')
    assert.equal(form.get('content'), 'line|3::100,200,300')
    assert.equal(form.get('type'), 'chart')
    assert.equal(request.headers.authorization, undefined)
  })
})

test('HTTP 200 alone is not success and server text cannot leak the Push Key', async () => {
  await withServer(async ({ base }) => {
    const rejected = await sendPushme(configured({ endpoint: `${base}/reject` }), {
      type: 'text', title: 'title', content: 'content',
    }).then(() => assert.fail('must reject'), error => error)
    assert.equal(rejected.code, 'REJECTED')
    assert.match(rejected.message, /invalid \[redacted\]/)
    assert.equal(rejected.message.includes('local-test-key'), false)

    const failed = await sendPushme(configured({ endpoint: `${base}/error` }), {
      type: 'text', title: 'title', content: 'content',
    }).then(() => assert.fail('must reject'), error => error)
    assert.equal(failed.code, 'HTTP')
    assert.match(failed.message, /HTTP 503/)
    assert.equal(failed.message.includes('local-test-key'), false)
  })
})

test('redirects are not followed and network failures map to a redacted stable error', async () => {
  await withServer(async ({ base, requests }) => {
    await assert.rejects(
      sendPushme(configured({ endpoint: `${base}/redirect` }), { type: 'text', title: 'title', content: 'content' }),
      error => error.code === 'NETWORK' && !error.message.includes('local-test-key'),
    )
    assert.equal(requests.length, 1)
    assert.equal(requests[0].url, '/redirect')
  })
  assert.equal(redact('token local-test-key and push_key=local-test-key', 'local-test-key'), 'token [redacted] and push_key=[redacted]')
})

test('PushMe grouping is appended without breaking theme markers and respects explicit groups', async () => {
  await withServer(async ({ base, requests }) => {
    await sendPushme(configured({ endpoint: `${base}/prefix`, group: '  运营  ' }), {
      type: 'svg', title: '[w] DSH 需要确认', content: '<svg></svg>',
    })
    const custom = new URLSearchParams(requests[0].body)
    assert.equal(custom.get('title'), '[w] DSH 需要确认[#运营]')
    assert.equal(custom.get('type'), 'svg')
    assert.equal(custom.get('content'), '<svg></svg>')

    await sendPushme(configured({ endpoint: `${base}/prefix`, group: '' }), {
      type: 'text', title: '[w] DSH 原样标题', content: '正文',
    })
    assert.equal(new URLSearchParams(requests[1].body).get('title'), '[w] DSH 原样标题')
  })
  assert.equal(applyGroupToTitle('[w]hello[#Ops!😀]', 'DSH'), '[w]hello[#Ops!😀]')
  assert.equal(applyGroupToTitle('[i] chart[#Ops]', 'DSH'), '[i] chart[#Ops]')
  assert.equal(applyGroupToTitle('', 'DSH'), '[#DSH]')
  const long = applyGroupToTitle('x'.repeat(300), '运营')
  assert.equal(long.length, 256)
  assert.ok(long.endsWith('[#运营]'))
})

test('invalid PushMe groups fail before any request is made', async () => {
  let calls = 0
  const fetchImpl = async () => { calls += 1; throw new Error('must not be called') }
  const config = { ...configured(), group: 'bad]group' }
  await assert.rejects(
    sendPushme(config, { type: 'text', title: 'title', content: 'content' }, { fetchImpl }),
    error => error.code === 'BAD_GROUP',
  )
  assert.equal(calls, 0)
  await assert.rejects(
    sendPushme(configured({ group: 'DSH' }), { type: 'text', title: '', content: '' }, { fetchImpl }),
    error => error.code === 'EMPTY',
  )
  assert.equal(calls, 0)
})
