import assert from 'node:assert/strict'
import test from 'node:test'

import { applyConfigPatch, defaultConfig } from '../lib/config.js'
import { PushmeEngine } from '../lib/engine.js'

const START = 1_800_000_000_000

class FakeTimers {
  constructor() {
    this.now = START
    this.nextId = 1
    this.jobs = new Map()
  }

  setTimer = (callback, ms) => {
    assert.ok(Number.isFinite(ms) && ms >= 0, `invalid delay ${ms}`)
    const id = this.nextId++
    this.jobs.set(id, { callback, at: this.now + ms })
    return id
  }

  clearTimer = id => {
    this.jobs.delete(id)
  }

  due() {
    return [...this.jobs.entries()].sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0] || null
  }

  nextAt() {
    const first = this.due()
    return first ? first[1].at : null
  }

  async advanceNext() {
    const first = this.due()
    if (!first) return false
    const [id, job] = first
    this.jobs.delete(id)
    this.now = Math.max(this.now, job.at)
    job.callback()
    await settle()
    return true
  }
}

async function settle() {
  for (let i = 0; i < 6; i++) await Promise.resolve()
  await new Promise(resolve => setImmediate(resolve))
  for (let i = 0; i < 4; i++) await Promise.resolve()
}

function configure(patch) {
  return applyConfigPatch(defaultConfig(), {
    enabled: true,
    pushKey: 'test-key',
    endpoint: 'https://push.example.test',
    ...patch,
  })
}

function createEngine(config, options = {}) {
  const timers = new FakeTimers()
  const sent = []
  const store = { get: () => structuredClone(config) }
  const engine = new PushmeEngine({
    store,
    send: async (cfg, message) => {
      sent.push({ cfg: { ...cfg }, message: { ...message } })
      return options.send?.(cfg, message, sent)
    },
    getAccount: () => options.account || null,
    getVersion: () => '0.3.0-test',
    now: () => timers.now,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
  })
  return { engine, timers, sent }
}

const tokenOnly = patch => configure({
  data: {
    tokens: { enabled: true, intervalSec: 60, points: 3, format: 'data' },
    balance: { enabled: false },
  },
  ...patch,
})

test('no key or master switch off: no notification, data or test send', async () => {
  const noKey = tokenOnly({ pushKey: '' })
  const first = createEngine(noKey)
  first.engine.start()
  first.engine.updateTokenUsage('s1', { uncachedInputTokens: 100, outputTokens: 10 })
  first.engine.handleSessionEvent({ id: 's1' }, { type: 'turn/end', seq: 1, data: { reason: { kind: 'completed' } } })
  const noKeyResult = await first.engine.sendTest()
  await settle()
  assert.equal(first.sent.length, 0)
  assert.equal(first.timers.jobs.size, 0)
  assert.equal(noKeyResult.ok, false)
  assert.equal(noKeyResult.code, 'NO_KEY')
  first.engine.dispose()

  const off = tokenOnly({ enabled: false })
  const second = createEngine(off)
  second.engine.start()
  second.engine.updateTokenUsage('s1', { uncachedInputTokens: 100, outputTokens: 10 })
  second.engine.handleSessionEvent({ id: 's1' }, { type: 'turn/end', seq: 1, data: { reason: { kind: 'completed' } } })
  const offResult = await second.engine.sendTest()
  await settle()
  assert.equal(second.sent.length, 0)
  assert.equal(second.timers.jobs.size, 0)
  assert.equal(offResult.ok, false)
  assert.equal(offResult.code, 'DISABLED')
  second.engine.dispose()
})

test('token data is throttled to latest value, skips unchanged values and keeps failed points out of history', async () => {
  let failures = 1
  const { engine, timers, sent } = createEngine(tokenOnly({}), {
    send: async () => {
      if (failures-- > 0) throw new Error('temporary outage')
    },
  })
  engine.start()
  engine.updateTokenUsage('session-A', { uncachedInputTokens: 100, outputTokens: 20, cacheReadTokens: 30, cacheWriteTokens: 0 })
  engine.updateTokenUsage('session-A', { uncachedInputTokens: 100, outputTokens: 25, cacheReadTokens: 30, cacheWriteTokens: 0 })
  engine.updateTokenUsage('session-A', { uncachedInputTokens: 100, outputTokens: 30, cacheReadTokens: 30, cacheWriteTokens: 0 })
  assert.equal(timers.jobs.size, 1, 'rapid usage changes collapse to one pending send')
  assert.equal(timers.nextAt(), START, 'first attempt is immediate')
  await timers.advanceNext()
  assert.equal(sent.length, 1, 'the failed attempt reached the sender exactly once')
  assert.equal(sent[0].message.type, 'data')
  assert.equal(sent[0].message.content, '160', 'latest value, not every intermediate sample')
  assert.equal(engine.token.history.length, 0)
  assert.equal(engine.token.lastError, 'temporary outage')
  assert.equal(engine.token.consecutiveFailures, 1)
  assert.equal(timers.nextAt(), START + 60_000, 'failure retries after the configured interval')

  await timers.advanceNext()
  assert.equal(sent.length, 2)
  assert.equal(sent[1].message.content, '160')
  assert.equal(engine.token.lastError, null)
  assert.deepEqual(engine.token.history.map(point => point.value), [160])
  assert.equal(timers.jobs.size, 0, 'unchanged data needs no follow-up send')

  engine.updateTokenUsage('session-A', { uncachedInputTokens: 100, outputTokens: 30, cacheReadTokens: 30, cacheWriteTokens: 0 })
  assert.equal(timers.jobs.size, 0, 'identical counters are ignored')

  engine.updateTokenUsage('session-A', { uncachedInputTokens: 100, outputTokens: 45, cacheReadTokens: 30, cacheWriteTokens: 0 })
  assert.equal(timers.nextAt(), START + 120_000, 'next changed sample waits for cooldown')
  await timers.advanceNext()
  assert.equal(sent.length, 3)
  assert.equal(sent[2].message.content, '175')
  assert.deepEqual(engine.token.history.map(point => point.value), [160, 175])
  engine.dispose()
})

test('switching sessions clears token history instead of connecting cumulative totals', async () => {
  const { engine, timers, sent } = createEngine(tokenOnly({}))
  engine.start()
  engine.updateTokenUsage('session-A', { uncachedInputTokens: 150 })
  await timers.advanceNext()
  assert.deepEqual(engine.token.history.map(point => point.value), [150])

  engine.updateTokenUsage('session-B', { uncachedInputTokens: 50 })
  assert.equal(engine.token.history.length, 0)
  assert.equal(timers.nextAt(), START + 60_000)
  await timers.advanceNext()
  assert.equal(sent.length, 2)
  assert.equal(sent[1].message.content, '50')
  assert.deepEqual(engine.token.history.map(point => point.value), [50])
  engine.dispose()
})

test('a token send finishing after a session switch cannot append the old session to the new trend', async () => {
  let release
  let first = true
  const { engine, timers, sent } = createEngine(tokenOnly({}), {
    send: async () => {
      if (first) {
        first = false
        await new Promise(resolve => { release = resolve })
      }
    },
  })
  engine.start()
  engine.updateTokenUsage('session-A', { uncachedInputTokens: 100 })
  await timers.advanceNext()
  assert.equal(sent.length, 1)
  assert.equal(engine.token.inFlight, true)

  engine.updateTokenUsage('session-B', { uncachedInputTokens: 20 })
  release()
  await settle()
  assert.equal(engine.token.inFlight, false)
  assert.equal(engine.token.history.length, 0)
  assert.equal(timers.nextAt(), START + 60_000, 'new session is sent after the cooldown')
  await timers.advanceNext()
  assert.equal(sent.length, 2)
  assert.equal(sent[1].message.content, '20')
  assert.deepEqual(engine.token.history.map(point => point.value), [20])
  engine.dispose()
})

test('official balance uses the DSH account service, sends only on change and never turns failures into zero', async () => {
  let balance = { value: [{ currency: 'CNY', balance: '10.10' }], bonusWallets: [{ currency: 'CNY', balance: '0.20' }] }
  let fail = false
  const account = {
    async getState() {
      return { status: 'signed-in', links: { usageUrl: 'https://platform.example.test/usage' } }
    },
    async getBalance(metadata) {
      assert.equal(metadata.version, '0.3.0-test')
      assert.equal(metadata.locale, 'zh-CN')
      if (fail) throw new Error('wallet endpoint unavailable')
      return { status: 'ready', ...balance }
    },
  }
  const config = configure({
    data: {
      tokens: { enabled: false },
      balance: { enabled: true, intervalSec: 30, points: 5, format: 'data' },
    },
  })
  const { engine, timers, sent } = createEngine(config, { account })
  engine.start()
  await timers.advanceNext()
  assert.equal(engine.balance.status, 'ok')
  assert.equal(engine.balance.usageUrl, 'https://platform.example.test/usage')
  assert.equal(engine.balance.snapshot.total, '10.30')
  assert.equal(engine.balance.snapshot.toppedUp, '10.10')
  assert.equal(engine.balance.snapshot.bonus, '0.20')
  assert.equal(sent.length, 0, 'query result waits for its separate throttled sender')
  assert.equal(timers.nextAt(), START)
  await timers.advanceNext()
  assert.equal(sent.length, 1)
  assert.equal(sent[0].message.type, 'data')
  assert.equal(sent[0].message.content, '10.3')
  assert.deepEqual(engine.balance.history.map(point => point.value), [10.3])
  assert.equal(timers.nextAt(), START + 30_000)

  await timers.advanceNext()
  assert.equal(sent.length, 1, 'unchanged wallet is not re-sent')
  assert.equal(timers.nextAt(), START + 60_000)

  balance = { value: [{ currency: 'CNY', balance: '8.05' }], bonusWallets: [] }
  await timers.advanceNext()
  assert.equal(engine.balance.snapshot.total, '8.05')
  assert.equal(sent.length, 1)
  await timers.advanceNext()
  assert.equal(sent.length, 2)
  assert.equal(sent[1].message.content, '8.05')
  assert.deepEqual(engine.balance.history.map(point => point.value), [10.3, 8.05])

  fail = true
  await timers.advanceNext()
  assert.equal(engine.balance.status, 'failed')
  assert.match(engine.balance.lastQueryError, /wallet endpoint unavailable/)
  assert.equal(engine.balance.snapshot.total, '8.05', 'last successful wallet snapshot is preserved')
  assert.equal(sent.length, 2)
  assert.equal(timers.nextAt(), START + 120_000, 'only the next poll is scheduled after failure')
  engine.dispose()
})

test('notifications follow native DSH events, deduplicate sequence numbers and honor per-node switches', async () => {
  const config = configure({
    notifications: {
      approval: true, question: true, started: true, completed: true, failed: true,
      aborted: true, blocked: true, maxTokens: true, toolFailed: true,
    },
    data: { tokens: { enabled: false }, balance: { enabled: false } },
  })
  const { engine, sent } = createEngine(config)
  engine.start()
  const session = { id: 'session-1234567890' }
  const emit = (seq, type, data = {}) => engine.handleSessionEvent(session, { seq, type, data })
  emit(1, 'turn/start')
  emit(2, 'turn/end', { reason: { kind: 'completed' } })
  emit(3, 'turn/end', { reason: { kind: 'error', error: 'network\nreset' } })
  emit(4, 'turn/end', { reason: { kind: 'aborted', reason: { kind: 'user' } } })
  emit(5, 'turn/end', { reason: { kind: 'blocked' } })
  emit(6, 'turn/end', { reason: { kind: 'max-tokens' } })
  emit(7, 'tool/call', { callId: 'c1', name: 'shell' })
  emit(8, 'approval/asked', { callId: 'c1', reason: 'Run command?' })
  emit(9, 'tool/result', { callId: 'c1', error: 'exit code 1' })
  emit(10, 'tool/call', { callId: 'q1', name: 'ask_user_question' })
  emit(10, 'tool/call', { callId: 'q1', name: 'ask_user_question' })
  emit(11, 'tool/call', { callId: 'q1', name: 'ask_user_question' })
  await settle()
  assert.deepEqual(sent.map(entry => entry.message.title), [
    '[i] DSH 任务开始',
    '[s] DSH 任务完成',
    '[f] DSH 任务失败',
    '[i] DSH 任务已中止',
    '[w] DSH 任务受阻',
    '[w] DSH 输出达到上限',
    '[w] DSH 需要确认',
    '[f] DSH 工具执行失败',
    '[w] DSH 等待你的回答',
  ])
  assert.match(sent[2].message.content, /错误：network reset/)
  assert.match(sent[3].message.content, /原因：用户取消/)
  assert.match(sent[6].message.content, /工具：shell/)
  assert.match(sent[7].message.content, /错误：exit code 1/)
  assert.ok(sent.every(entry => !entry.message.content.includes('1234567890')))
  engine.dispose()
})

test('test notification respects the saved key, master switch and markdown format', async () => {
  const config = configure({
    notificationType: 'markdown',
    data: { tokens: { enabled: false }, balance: { enabled: false } },
  })
  const { engine, sent } = createEngine(config)
  engine.start()
  const result = await engine.sendTest()
  assert.deepEqual(result, { ok: true })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].message.type, 'markdown')
  assert.match(sent[0].message.title, /DSH PushMe 测试/)
  assert.match(sent[0].message.content, /^\*\*DeepSeek Harness\*\*/)
  engine.dispose()
  const disposed = await engine.sendTest()
  assert.equal(disposed.code, 'DISABLED')
})
