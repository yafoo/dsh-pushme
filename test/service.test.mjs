import assert from 'node:assert/strict'
import test from 'node:test'

import {
  PUSHME_SEND_TOOL,
  PUSHME_SERVICE,
  createPushmeSendTool,
  createPushmeService,
} from '../lib/service.js'
import { createExposureController, registerPermissionReminder } from '../lib/index.js'

test('public PushMe service waits for readiness, sends generic messages and exposes no secret', async () => {
  let release
  const ready = new Promise(resolve => { release = resolve })
  const calls = []
  const engine = {
    async sendCustom(message) {
      calls.push(message)
      return { ok: true, type: message.type || 'text', title: message.title || '' }
    },
    getStatus() {
      return {
        gate: { enabled: true, keyConfigured: true, pushKey: 'MUST-NOT-LEAK' },
        usageSummary: { enabled: true, active: true, intervalSec: 3600, lastSentAt: 123, lastError: null, secret: 'MUST-NOT-LEAK' },
      }
    },
  }
  const service = createPushmeService({ engine, ready, version: '0.2.0' })
  assert.equal(PUSHME_SERVICE, 'pushme')
  assert.equal(service.name, 'dsh-pushme')
  assert.equal(service.version, '0.2.0')
  const pending = service.send({ title: 'Hello', content: 'from another plugin', type: 'markdown' })
  await Promise.resolve()
  assert.equal(calls.length, 0, 'send waits for config/state readiness')
  release()
  assert.deepEqual(await pending, { ok: true, type: 'markdown', title: 'Hello' })
  assert.equal(calls.length, 1)
  const status = await service.getStatus()
  assert.deepEqual(status, {
    name: 'dsh-pushme',
    version: '0.2.0',
    enabled: true,
    keyConfigured: true,
    ready: true,
    usageSummary: { enabled: true, active: true, intervalSec: 3600, lastSentAt: 123, lastError: null },
  })
  assert.ok(!JSON.stringify(status).includes('MUST-NOT-LEAK'))
})

test('model send tool exposes only text/markdown notifications and renders actionable results', async () => {
  const sent = []
  const tool = createPushmeSendTool({
    async send(message) {
      sent.push(message)
      return message.title === 'fail'
        ? { ok: false, code: 'NO_KEY', error: '未配置 Key' }
        : { ok: true }
    },
  })
  assert.equal(tool.name, PUSHME_SEND_TOOL)
  assert.equal(tool.host, 'independent')
  assert.deepEqual(tool.parameters.properties.type.enum, ['text', 'markdown'])
  assert.deepEqual(tool.parameters.required, ['content'])
  assert.match(await tool.execute({ content: 'hello' }), /已通过 PushMe 发送/)
  assert.deepEqual(sent[0], { title: '', content: 'hello', type: 'text' })
  assert.match(await tool.execute({ title: '报告', content: '**完成**', type: 'markdown' }), /「报告」（markdown）/)
  assert.deepEqual(sent[1], { title: '报告', content: '**完成**', type: 'markdown' })
  assert.match(await tool.execute({ content: '<svg></svg>', type: 'svg' }), /只支持 text 或 markdown/)
  assert.match(await tool.execute({ content: '   ' }), /content 必须是非空字符串/)
  assert.match(await tool.execute({ content: 'x', type: 'html' }), /只支持 text 或 markdown/)
  assert.match(await tool.execute({ title: 'fail', content: 'x' }), /发送失败（NO_KEY）：未配置 Key/)
  assert.equal(sent.length, 3)
  assert.deepEqual(tool.output.render({}, '完成'), [{ type: 'text', text: '完成' }])
})

test('the enabled switch removes and restores the Cordis service and model tool without duplicates', async () => {
  const events = []
  const tools = []
  const dispatches = []
  const service = { name: 'dsh-pushme' }
  const ctx = {
    provide(name, value) {
      assert.equal(name, PUSHME_SERVICE)
      assert.equal(value, service)
      events.push('provide')
      dispatches.push(async () => {
        await Promise.resolve()
        events.push('unprovide')
      })
      return dispatches.at(-1)
    },
    inject(deps, callback) {
      assert.deepEqual(deps, ['tools'])
      events.push('inject')
      callback({ tools: { register(tool) { tools.push(tool) } } })
      assert.equal(tools[0].name, PUSHME_SEND_TOOL)
      return {
        async dispose() {
          await Promise.resolve()
          events.push('untool')
          tools.length = 0
        },
      }
    },
  }
  const engine = { config: { enabled: false } }
  const controller = createExposureController(ctx, engine, service)

  await controller.sync()
  assert.deepEqual(events, [], 'a disabled plugin neither provides nor registers')

  engine.config.enabled = true
  await controller.sync()
  assert.deepEqual(events, ['provide', 'inject'])
  assert.equal(tools.length, 1)
  await controller.sync()
  assert.deepEqual(events, ['provide', 'inject'], 'enabling twice does not create duplicate registrations')

  engine.config.enabled = false
  await controller.sync()
  assert.deepEqual(events, ['provide', 'inject', 'untool', 'unprovide'])
  assert.equal(tools.length, 0)
  await controller.sync()
  assert.equal(events.length, 4, 'disabling twice does not dispose another owner\'s registration')

  engine.config.enabled = true
  await controller.sync()
  assert.deepEqual(events, ['provide', 'inject', 'untool', 'unprovide', 'provide', 'inject'])
  assert.equal(tools.length, 1)
  engine.config.enabled = false
  await controller.sync()
})

test('permission reminders prepend a global passive observer ahead of the desktop answerer', async () => {
  const subscriptions = []
  const ctx = {
    on(name, listener, options) {
      subscriptions.push({ name, listener, options })
      return () => {}
    },
  }
  const observed = []
  const engine = {
    notifyUserQuestionRequest(request) {
      observed.push(request)
      return true
    },
  }

  registerPermissionReminder(ctx, engine)

  assert.equal(subscriptions.length, 1)
  assert.equal(subscriptions[0].name, 'user-questions/request')
  assert.deepEqual(subscriptions[0].options, { prepend: true, global: true })

  const request = {
    agent: { id: 'session-permission' },
    wait: { callId: 'browser-1' },
    questions: [{ id: 'access', intent: { kind: 'approval' } }],
  }
  let delegated = 0
  const desktopOutcome = 'allowed-once'
  assert.equal(await subscriptions[0].listener(request, () => {
    delegated += 1
    return Promise.resolve(desktopOutcome)
  }), desktopOutcome)
  assert.deepEqual(observed, [request])
  assert.equal(delegated, 1, 'the reminder never claims or blocks the real answerer')

  const failingEngine = {
    notifyUserQuestionRequest() {
      throw new Error('push queue unavailable')
    },
  }
  const failing = []
  registerPermissionReminder({
    on(name, listener, options) {
      failing.push({ name, listener, options })
    },
  }, failingEngine)
  let fallback = 0
  assert.equal(failing[0].listener(request, () => {
    fallback += 1
    return 'rejected'
  }), 'rejected', 'notification failures do not interrupt the real answerer')
  assert.equal(fallback, 1)
})
