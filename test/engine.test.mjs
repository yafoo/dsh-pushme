import assert from 'node:assert/strict'
import test from 'node:test'

import { applyConfigPatch, defaultConfig } from '../lib/config.js'
import { PushmeEngine } from '../lib/engine.js'
import { summarizeSessionLogs } from '../lib/usage-summary.js'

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
    getSessionTitle: options.getSessionTitle,
    now: () => timers.now,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    collectUsageSummary: options.collectUsageSummary,
    saveSummaryState: options.saveSummaryState,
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
  assert.equal(sent[0].message.content, '0.00016', 'latest value, not every intermediate sample')
  assert.equal(engine.token.history.length, 0)
  assert.equal(engine.token.lastError, 'temporary outage')
  assert.equal(engine.token.consecutiveFailures, 1)
  assert.equal(timers.nextAt(), START + 60_000, 'failure retries after the configured interval')

  await timers.advanceNext()
  assert.equal(sent.length, 2)
  assert.equal(sent[1].message.content, '0.00016')
  assert.equal(engine.token.lastError, null)
  assert.deepEqual(engine.token.history.map(point => point.value), [160])
  assert.equal(timers.jobs.size, 0, 'unchanged data needs no follow-up send')

  engine.updateTokenUsage('session-A', { uncachedInputTokens: 100, outputTokens: 30, cacheReadTokens: 30, cacheWriteTokens: 0 })
  assert.equal(timers.jobs.size, 0, 'identical counters are ignored')

  engine.updateTokenUsage('session-A', { uncachedInputTokens: 100, outputTokens: 45, cacheReadTokens: 30, cacheWriteTokens: 0 })
  assert.equal(timers.nextAt(), START + 120_000, 'next changed sample waits for cooldown')
  await timers.advanceNext()
  assert.equal(sent.length, 3)
  assert.equal(sent[2].message.content, '0.000175')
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
  assert.equal(sent[1].message.content, '0.00005')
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
  assert.equal(sent[1].message.content, '0.00002')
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

test('manual token push works while automatic sending is off, ignores dedupe and uses the selected format', async () => {
  const config = configure({
    data: {
      tokens: { enabled: false, intervalSec: 60, points: 3, format: 'svg' },
      balance: { enabled: false },
    },
  })
  const { engine, timers, sent } = createEngine(config)
  engine.start()
  engine.updateTokenUsage('session-manual', { uncachedInputTokens: 100_000, outputTokens: 20_000 })
  assert.equal(timers.jobs.size, 0, 'disabled automatic sending must not create a timer')

  assert.deepEqual(await engine.sendTokensNow(), { ok: true })
  assert.deepEqual(await engine.sendTokensNow(), { ok: true })
  assert.equal(sent.length, 2, 'each explicit request sends even when the snapshot is unchanged')
  assert.equal(sent[0].message.type, 'svg')
  assert.match(sent[0].message.content, /<svg [^>]*width="1080" height="528" viewBox="0 0 1080 528"/)
  assert.equal(sent[0].message.title, 'DSH Token 消耗')
  engine.dispose()
  assert.equal((await engine.sendTokensNow()).code, 'DISABLED')
})

test('manual balance push refreshes first and sends immediately without changing automatic schedule', async () => {
  let balance = { value: [{ currency: 'CNY', balance: '10.10' }], bonusWallets: [{ currency: 'CNY', balance: '0.20' }] }
  let fail = false
  let queries = 0
  const account = {
    async getState() {
      return { status: 'signed-in', links: { usageUrl: 'https://platform.example.test/usage' } }
    },
    async getBalance() {
      queries += 1
      if (fail) throw new Error('wallet endpoint unavailable')
      return { status: 'ready', ...balance }
    },
  }
  const config = configure({
    data: {
      tokens: { enabled: false },
      balance: { enabled: false, intervalSec: 30, points: 5, format: 'svg' },
    },
  })
  const { engine, timers, sent } = createEngine(config, { account })
  engine.start()
  assert.equal(timers.jobs.size, 0)

  assert.deepEqual(await engine.sendBalanceNow(), { ok: true })
  assert.equal(queries, 1)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].message.type, 'svg')
  assert.match(sent[0].message.content, /<svg [^>]*width="1080" height="528" viewBox="0 0 1080 528"/)

  balance = { value: [{ currency: 'CNY', balance: '8.05' }], bonusWallets: [] }
  timers.now += 5_000
  assert.deepEqual(await engine.sendBalanceNow(), { ok: true })
  assert.equal(queries, 2, 'immediate send must query the current wallet first')
  assert.equal(sent.length, 2)
  assert.equal(engine.balance.snapshot.total, '8.05')
  assert.deepEqual(engine.balance.history.map(point => point.value), [10.3, 8.05])
  assert.equal(timers.jobs.size, 0, 'manual sends do not start disabled automatic schedules')

  fail = true
  const failed = await engine.sendBalanceNow()
  assert.equal(failed.ok, false)
  assert.match(failed.error, /wallet endpoint unavailable/)
  assert.equal(sent.length, 2, 'a failed refresh sends nothing')
  assert.equal(engine.balance.snapshot.total, '8.05', 'last successful wallet remains available')
  engine.dispose()
  assert.equal((await engine.sendBalanceNow()).code, 'DISABLED')
})

test('manual pushes honor the independently selected chart type for every data card', async () => {
  const account = {
    async getState() {
      return { status: 'signed-in', links: { usageUrl: 'https://platform.example.test/usage' } }
    },
    async getBalance() {
      return { status: 'ready', value: [{ currency: 'CNY', balance: '10.10' }], bonusWallets: [{ currency: 'CNY', balance: '0.20' }] }
    },
  }
  const config = configure({
    data: {
      tokens: { enabled: false, intervalSec: 60, points: 3, format: 'chart', chartType: 'pie' },
      balance: { enabled: false, intervalSec: 30, points: 5, format: 'chart', chartType: 'bar' },
      summary: { enabled: false, intervalSec: 60, format: 'chart', chartType: 'line' },
    },
  })
  const { engine, sent } = createEngine(config, { account })
  engine.start()

  engine.updateTokenUsage('session-chart', { uncachedInputTokens: 100, outputTokens: 20, cacheReadTokens: 30, cacheWriteTokens: 0 })
  assert.deepEqual(await engine.sendTokensNow(), { ok: true })
  assert.equal(sent[0].message.type, 'chart')
  assert.equal(sent[0].message.content, 'pie|4::100|未缓存输入,20|输出,30|缓存读,0|缓存写')

  assert.deepEqual(await engine.sendBalanceNow(), { ok: true })
  assert.equal(sent[1].message.type, 'chart')
  assert.equal(sent[1].message.content, 'bar|5::10.3')

  assert.deepEqual(await engine.sendUsageSummary(usageSummaryAt(START, 3_670_000)), { ok: true })
  assert.equal(sent[2].message.type, 'chart')
  assert.equal(sent[2].message.content, `line|30::4|${usageDayLabel(START)}`)
  engine.dispose()
})

test('automatic token and balance cards honor their configured chart type', async () => {
  const tokenConfig = configure({
    data: {
      tokens: { enabled: true, intervalSec: 60, points: 3, format: 'chart', chartType: 'bar' },
      balance: { enabled: false },
      summary: { enabled: false },
    },
  })
  const tokens = createEngine(tokenConfig)
  tokens.engine.start()
  tokens.engine.updateTokenUsage('session-chart', { uncachedInputTokens: 100 })
  await tokens.timers.advanceNext()
  assert.equal(tokens.sent[0].message.type, 'chart')
  assert.equal(tokens.sent[0].message.content, 'bar|3::0.0001')
  tokens.engine.dispose()

  const balanceConfig = configure({
    data: {
      tokens: { enabled: false },
      balance: { enabled: true, intervalSec: 30, points: 5, format: 'chart', chartType: 'pie' },
      summary: { enabled: false },
    },
  })
  const account = {
    async getState() {
      return { status: 'signed-in', links: { usageUrl: 'https://platform.example.test/usage' } }
    },
    async getBalance() {
      return { status: 'ready', value: [{ currency: 'CNY', balance: '10.10' }], bonusWallets: [{ currency: 'CNY', balance: '0.20' }] }
    },
  }
  const balance = createEngine(balanceConfig, { account })
  balance.engine.start()
  await balance.timers.advanceNext()
  await balance.timers.advanceNext()
  assert.equal(balance.sent[0].message.type, 'chart')
  assert.equal(balance.sent[0].message.content, 'pie|2::10.1|充值余额,0.2|赠金余额')
  balance.engine.dispose()
})

test('automatic today-token push honors the configured message type and deduplicates the rendered data', async () => {
  for (const format of ['data', 'markdata', 'echarts', 'svg']) {
    const config = configure({
      data: {
        tokens: { enabled: false },
        balance: { enabled: false },
        summary: { enabled: true, intervalSec: 60, format },
      },
    })
    const { engine, timers, sent } = createEngine(config, {
      collectUsageSummary: async () => usageSummaryAt(START, 3_670_000),
    })
    engine.start()
    await timers.advanceNext()
    assert.equal(sent.length, 1, format + ' sends once when a new summary is checked')
    assert.equal(sent[0].message.type, format)
    if (format === 'svg') {
      assert.match(sent[0].message.content, /<svg [^>]*width="1080" height="528" viewBox="0 0 1080 528"/)
    }
    await timers.advanceNext()
    assert.equal(sent.length, 1, format + ' stays silent for an unchanged rendered summary')
    assert.equal(engine.getStatus().usageSummary.format, format)
    engine.dispose()
  }
})

test('automatic today-token push honors the selected line, bar or pie chart', async () => {
  for (const chartType of ['line', 'bar', 'pie']) {
    const config = configure({
      data: {
        tokens: { enabled: false },
        balance: { enabled: false },
        summary: { enabled: true, intervalSec: 60, format: 'chart', chartType },
      },
    })
    const { engine, timers, sent } = createEngine(config, {
      collectUsageSummary: async () => usageSummaryAt(START, 3_670_000),
    })
    engine.start()
    await timers.advanceNext()
    assert.equal(sent.length, 1, chartType + ' sends once when a new summary is checked')
    assert.equal(sent[0].message.type, 'chart')
    if (chartType === 'pie') {
      assert.equal(sent[0].message.content, 'pie|4::3670000|未缓存输入,0|输出,0|缓存读,0|缓存写')
    } else {
      assert.equal(sent[0].message.content, `${chartType}|30::4|${usageDayLabel(START)}`)
    }
    await timers.advanceNext()
    assert.equal(sent.length, 1, chartType + ' stays silent for an unchanged summary')
    assert.equal(engine.getStatus().usageSummary.chartType, chartType)
    engine.dispose()
  }
})

test('notifications follow native DSH events, deduplicate sequence numbers and honor per-node switches', async () => {
  const config = configure({
    notifications: {
      approval: true, question: true, started: true, completed: true, failed: true,
      aborted: true, blocked: true, maxTokens: true, toolFailed: true,
    },
    data: { tokens: { enabled: false }, balance: { enabled: false } },
  })
  const { engine, sent } = createEngine(config, {
    getSessionTitle: (_id, session) => session?.title || '',
  })
  engine.start()
  const session = { id: 'session-1234567890', title: '排查登录超时' }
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
  assert.ok(sent.every(entry => entry.message.content.includes('会话：排查登录超时')))
  engine.dispose()
})

test('session notifications prefer the live title, sanitize it and fall back to the short id', async () => {
  const config = configure({
    notifications: {
      approval: false, question: false, started: false, completed: true, failed: false,
      aborted: false, blocked: false, maxTokens: false, toolFailed: false,
    },
    data: { tokens: { enabled: false }, balance: { enabled: false } },
  })
  let title = '修复\n登录页面'
  let failLookup = false
  let seenSession
  const { engine, sent } = createEngine(config, {
    getSessionTitle: (_id, session) => {
      seenSession = session
      if (failLookup) throw new Error('title unavailable')
      return title
    },
  })
  engine.start()
  const session = { id: 'session-title-1234567890' }
  const complete = seq => engine.handleSessionEvent(session, {
    seq, type: 'turn/end', data: { reason: { kind: 'completed' } },
  })
  complete(1)
  await settle()
  assert.equal(seenSession, session)
  assert.match(sent[0].message.content, /会话：修复 登录页面/)
  assert.ok(!sent[0].message.content.includes('session-title'))

  title = `很长的标题${'甲'.repeat(100)}`
  complete(2)
  await settle()
  assert.match(sent[1].message.content, /会话：很长的标题甲+…$/)
  assert.ok(!sent[1].message.content.includes('甲'.repeat(85)), 'title is bounded before rendering')

  title = ''
  complete(3)
  await settle()
  assert.match(sent[2].message.content, /会话：session-.*$/)
  assert.ok(!sent[2].message.content.includes('session-title-1234567890'))

  failLookup = true
  complete(4)
  await settle()
  assert.match(sent[3].message.content, /会话：session-.*$/, 'a title lookup error never suppresses the notification')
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

test('approval-intent user questions notify once, delegate nothing themselves and leave ordinary questions alone', async () => {
  const config = configure({
    notifications: {
      approval: true, question: false, started: false, completed: false, failed: false,
      aborted: false, blocked: false, maxTokens: false, toolFailed: false,
    },
    data: { tokens: { enabled: false }, balance: { enabled: false } },
  })
  const { engine, sent } = createEngine(config, {
    getSessionTitle: (_id, session) => session?.title || '',
  })
  engine.start()
  const session = { id: 'session-permission-123456', title: '授权电脑操作' }
  const request = {
    agent: { id: session.id, session },
    wait: { callId: 'permission-1', timed: true },
    questions: [{
      id: 'access',
      header: '允许访问应用',
      question: '允许此代理操作这台电脑上的应用吗？',
      intent: { kind: 'approval', approve: '允许', reject: '拒绝', subject: { name: '电脑操作' } },
    }],
  }
  assert.equal(engine.notifyUserQuestionRequest(request), true)
  assert.equal(engine.notifyUserQuestionRequest(request), false, 'same call is deduplicated')
  engine.handleSessionEvent(session, { seq: 1, type: 'tool/call', data: { callId: 'permission-1', name: 'computer_use' } })
  engine.handleSessionEvent(session, { seq: 2, type: 'approval/asked', data: { callId: 'permission-1', reason: 'legacy duplicate' } })
  assert.equal(engine.notifyUserQuestionRequest({
    agent: session,
    questions: [{ id: 'ordinary', question: '选哪一个？' }],
  }), false)
  assert.equal(engine.notifyUserQuestionRequest({
    agent: session,
    questions: [{ id: 'plan', question: '批准计划？', intent: { kind: 'plan-review', approve: '批准' } }],
  }), false)
  await settle()
  assert.equal(sent.length, 1)
  assert.equal(sent[0].message.title, '[w] DSH 需要确认')
  assert.match(sent[0].message.content, /工具：电脑操作/)
  assert.match(sent[0].message.content, /原因：允许此代理操作这台电脑上的应用吗？/)
  assert.match(sent[0].message.content, /会话：授权电脑操作/)
  assert.ok(!sent[0].message.content.includes('permission-123456'))
  engine.dispose()
})

test('manual usage push sends only one bare-numeric chart, ignores text format and node switches, and refuses partial totals', async () => {
  const config = configure({
    notificationType: 'markdown',
    notifications: {
      approval: false, question: false, started: false, completed: false, failed: false,
      aborted: false, blocked: false, maxTokens: false, toolFailed: false,
    },
    data: { tokens: { enabled: false }, balance: { enabled: false } },
  })
  const { engine, sent } = createEngine(config)
  engine.start()
  const summary = summarizeSessionLogs([{
    events: [{
      type: 'assistant/message',
      time: START,
      data: { turn: 1, step: 1, usage: { inputTokens: 1_000_000, outputTokens: 200_000, cacheReadTokens: 3_000_000, cacheWriteTokens: 50_000 } },
    }],
  }], { now: START })
  summary.coverage = { total: 1, scanned: 1, failed: 0, partial: false }
  assert.deepEqual(await engine.sendUsageSummary(summary), { ok: true })
  assert.equal(sent.length, 1, 'a manual push is one data message, never a text/markdown digest')
  assert.deepEqual(sent[0].message, {
    type: 'chart',
    title: '[i] DSH Token 今日消耗',
    content: `bar|30::4|${usageDayLabel(summary.computedAt)}`,
  })
  assert.equal(sent[0].message.content.split('|')[1].split('::')[1], '4', 'millions of Tokens are rounded to a bare integer, without decimals or a unit')
  assert.deepEqual(engine.recentSends.slice(0, 1).map(entry => entry.kind), ['usageChart'])
  assert.equal(typeof engine.summary.lastDeliveredSignature, 'string')

  assert.equal((await engine.sendUsageSummary({ ...summary, coverage: { ...summary.coverage, partial: true, failed: 1 } })).code, 'INCOMPLETE')
  assert.equal(sent.length, 1, 'incomplete totals never reach PushMe')
  engine.dispose()

  const noKey = createEngine(configure({ pushKey: '', data: { tokens: { enabled: false }, balance: { enabled: false } } }))
  assert.equal((await noKey.engine.sendUsageSummary(summary)).code, 'NO_KEY')
  assert.equal(noKey.sent.length, 0)
  const disabled = createEngine(configure({ enabled: false, data: { tokens: { enabled: false }, balance: { enabled: false } } }))
  assert.equal((await disabled.engine.sendUsageSummary(summary)).code, 'DISABLED')
  assert.equal(disabled.sent.length, 0)
})

function usageSummaryAt(now, total) {
  const summary = summarizeSessionLogs([{
    events: [{
      type: 'assistant/message',
      time: now,
      data: { turn: 1, step: 1, usage: { inputTokens: total, outputTokens: 0 } },
    }],
  }], { now })
  summary.coverage = { total: 1, scanned: 1, failed: 0, partial: false }
  return summary
}

function usageDayLabel(time) {
  return String(new Date(time).getDate()).padStart(2, '0')
}

const summaryOnly = () => configure({
  data: {
    tokens: { enabled: false },
    balance: { enabled: false },
    summary: { enabled: true, intervalSec: 60 },
  },
})

test('automatic usage sends one chart on change, stays silent for unchanged totals and restores delivery state across restart', async () => {
  const config = summaryOnly()
  let scans = 0
  let current = usageSummaryAt(START, 600_000)
  const saves = []
  const { engine, timers, sent } = createEngine(config, {
    collectUsageSummary: async () => { scans += 1; return current },
    saveSummaryState: state => { saves.push(structuredClone(state)) },
  })
  engine.start()
  assert.equal(scans, 0)
  assert.equal(timers.nextAt(), START, 'first configured digest is checked immediately')

  await timers.advanceNext()
  assert.equal(scans, 1)
  assert.equal(sent.length, 1, 'automatic usage sends only the chart data message')
  assert.equal(sent[0].message.type, 'chart')
  assert.equal(sent[0].message.title, '[i] DSH Token 今日消耗')
  assert.equal(sent[0].message.content, `bar|30::1|${usageDayLabel(START)}`)
  assert.equal(engine.getStatus().usageSummary.lastSentAt, START)
  assert.deepEqual(engine.recentSends.slice(0, 1).map(entry => entry.kind), ['usageChartAuto'])
  assert.equal(timers.nextAt(), START + 60_000)

  await timers.advanceNext()
  assert.equal(scans, 2)
  assert.equal(sent.length, 1, 'an unchanged total is not pushed again')
  assert.equal(timers.nextAt(), START + 120_000)

  current = usageSummaryAt(timers.now, 2_500_000)
  await timers.advanceNext()
  assert.equal(scans, 3)
  assert.equal(sent.length, 2)
  assert.equal(sent[1].message.content, `bar|30::3|${usageDayLabel(START)}`)
  const persisted = saves.at(-1)
  assert.equal(persisted.lastSentAt, START + 120_000)
  assert.equal(typeof persisted.lastDeliveredSignature, 'string')
  assert.equal('lastDeliveredChartSignature' in persisted, false)
  engine.dispose()

  let restartedScans = 0
  const restarted = createEngine(config, {
    collectUsageSummary: async () => { restartedScans += 1; return current },
  })
  restarted.timers.now = START + 130_000
  assert.equal(restarted.engine.restoreSummaryState(persisted), true)
  restarted.engine.start()
  assert.equal(restarted.timers.nextAt(), START + 180_000, 'restart preserves the cadence')
  restarted.timers.now = START + 180_000
  await restarted.timers.advanceNext()
  assert.equal(restartedScans, 1)
  assert.equal(restarted.sent.length, 0, 'same totals after restart are not duplicated')

  current = usageSummaryAt(new Date(2027, 0, 16, 0, 1).getTime(), 2_500_000)
  restarted.timers.now = current.computedAt
  await restarted.timers.advanceNext()
  assert.equal(restartedScans, 2)
  assert.equal(restarted.sent.length, 1, 'a new day pushes a new January 16 bar even when the numeric total is unchanged')
  assert.equal(restarted.sent[0].message.type, 'chart')
  assert.equal(restarted.sent[0].message.content, 'bar|30::3|16')
  restarted.engine.dispose()
})

test('manual usage push refuses to overlap an automatic check and releases its slot afterwards', async () => {
  let releaseScan
  const scanGate = new Promise(resolve => { releaseScan = resolve })
  const summary = usageSummaryAt(START, 600_000)
  const { engine, timers, sent } = createEngine(summaryOnly(), {
    collectUsageSummary: async () => {
      await scanGate
      return summary
    },
  })
  engine.start()
  await timers.advanceNext()
  assert.equal(engine.getStatus().usageSummary.inFlight, true)
  assert.deepEqual(await engine.sendUsageSummary(summary), {
    ok: false,
    error: '今日用量正在检查或推送，请稍后重试。',
    code: 'BUSY',
  })
  assert.equal(sent.length, 0, 'manual push waits instead of racing the automatic delivery')

  releaseScan()
  await settle()
  assert.equal(sent.length, 1)
  assert.equal(engine.getStatus().usageSummary.inFlight, false)
  assert.equal(engine.recentSends[0].kind, 'usageChartAuto')

  assert.deepEqual(await engine.sendUsageSummary(summary), { ok: true })
  assert.equal(sent.length, 2, 'the manual action succeeds once the automatic check finishes')
  assert.equal(engine.recentSends[0].kind, 'usageChart')
  assert.equal(engine.getStatus().usageSummary.inFlight, false)
  engine.dispose()
})

test('automatic usage summary skips failed or partial scans and retries after one interval', async () => {
  let scans = 0
  let mode = 'error'
  const { engine, timers, sent } = createEngine(summaryOnly(), {
    collectUsageSummary: async () => {
      scans += 1
      if (mode === 'error') throw new Error('scan exploded')
      const summary = usageSummaryAt(timers.now, 50)
      if (mode === 'partial') summary.coverage = { total: 2, scanned: 1, failed: 1, partial: true }
      return summary
    },
  })
  engine.start()
  await timers.advanceNext()
  assert.equal(scans, 1)
  assert.equal(sent.length, 0)
  assert.match(engine.getStatus().usageSummary.lastError, /scan exploded/)
  assert.equal(timers.nextAt(), START + 60_000)

  mode = 'partial'
  await timers.advanceNext()
  assert.equal(scans, 2)
  assert.equal(sent.length, 0, 'partial totals never reach PushMe automatically')
  assert.match(engine.getStatus().usageSummary.lastError, /读取失败/)
  assert.equal(timers.nextAt(), START + 120_000)

  mode = 'ok'
  await timers.advanceNext()
  assert.equal(scans, 3)
  assert.equal(sent.length, 1)
  assert.deepEqual(sent.map(item => item.message.type), ['chart'])
  assert.equal(engine.getStatus().usageSummary.lastError, null)
  engine.dispose()
})

test('automatic usage retries a failed today chart after one interval without recording it as delivered', async () => {
  let chartAttempts = 0
  let current = usageSummaryAt(START, 100)
  const { engine, timers, sent } = createEngine(summaryOnly(), {
    collectUsageSummary: async () => current,
    send: async (_cfg, message) => {
      if (message.type === 'chart') {
        chartAttempts += 1
        if (chartAttempts === 1) throw new Error('temporary chart outage')
      }
    },
  })
  engine.start()
  await timers.advanceNext()
  assert.deepEqual(sent.map(item => item.message.type), ['chart'])
  assert.equal(chartAttempts, 1)
  assert.equal(engine.summary.lastDeliveredSignature, null)
  assert.match(engine.getStatus().usageSummary.lastError, /temporary chart outage/)
  assert.equal(engine.summary.consecutiveFailures, 1)
  assert.equal(engine.recentSends[0].kind, 'usageChartAuto')
  assert.equal(engine.recentSends[0].ok, false)

  await timers.advanceNext()
  assert.deepEqual(sent.map(item => item.message.type), ['chart', 'chart'])
  assert.equal(chartAttempts, 2)
  assert.equal(typeof engine.summary.lastDeliveredSignature, 'string')
  assert.equal(engine.getStatus().usageSummary.lastError, null)
  assert.equal(engine.summary.consecutiveFailures, 0)

  current = usageSummaryAt(START, 100)
  await timers.advanceNext()
  assert.equal(sent.length, 2, 'the delivered signature now suppresses unchanged checks')
  engine.dispose()
})

test('generic custom send accepts PushMe message types, validates input and honors the key gate', async () => {
  const config = configure({
    data: { tokens: { enabled: false }, balance: { enabled: false }, summary: { enabled: false } },
  })
  const { engine, sent } = createEngine(config)
  assert.deepEqual(await engine.sendCustom({ title: '部署完成', content: '**OK**', type: 'markdown' }), {
    ok: true, type: 'markdown', title: '部署完成',
  })
  assert.deepEqual(sent[0].message, { type: 'markdown', title: '部署完成', content: '**OK**' })
  assert.equal(engine.recentSends[0].kind, 'custom')
  assert.equal((await engine.sendCustom({ title: '用量卡片', content: '<svg></svg>', type: 'svg' })).ok, true)
  assert.equal(sent[1].message.type, 'svg')
  assert.equal((await engine.sendCustom({ title: 'x', content: 'y', type: 'script' })).code, 'INVALID_MESSAGE')
  assert.equal((await engine.sendCustom({ title: ' ', content: '' })).code, 'INVALID_MESSAGE')
  assert.equal((await engine.sendCustom({ title: 'x', content: 'y', type: 'html', extra: true })).ok, true)
  assert.equal(sent.length, 3)
  engine.dispose()

  const noKey = createEngine(configure({
    pushKey: '',
    data: { tokens: { enabled: false }, balance: { enabled: false }, summary: { enabled: false } },
  }))
  assert.equal((await noKey.engine.sendCustom({ content: 'hello' })).code, 'NO_KEY')
  assert.equal(noKey.sent.length, 0)
})

test('changing the PushMe group resets delivery state and sends current data to the new group', async () => {
  const config = tokenOnly({ group: 'DSH' })
  const { engine, timers, sent } = createEngine(config)
  engine.start()
  engine.updateTokenUsage('session-A', { uncachedInputTokens: 100, outputTokens: 20 })
  await timers.advanceNext()
  assert.equal(sent.length, 1)
  assert.equal(sent[0].cfg.group, 'DSH')
  assert.equal(engine.token.history.length, 1)

  const next = applyConfigPatch(config, { group: '运营' })
  engine.updateConfig(engine.config, next)
  assert.equal(engine.token.lastDeliveredSignature, null)
  assert.equal(engine.token.history.length, 0)
  assert.equal(timers.nextAt(), START, 'current usage is eligible immediately in the new group')
  await timers.advanceNext()
  assert.equal(sent.length, 2)
  assert.equal(sent[1].cfg.group, '运营')
  assert.equal(sent[1].message.title, 'DSH Token 消耗', 'transport, not the engine, adds the title marker')
  assert.equal(engine.token.history.length, 1)

  const same = applyConfigPatch(next, { group: '  运营  ' })
  engine.updateConfig(engine.config, same)
  assert.equal(engine.token.lastDeliveredSignature !== null, true)
  assert.equal(engine.token.history.length, 1, 'normalizing to the same group is not a destination change')
  engine.dispose()
})

test('summary and balance delivery signatures include the configured group', () => {
  const config = summaryOnly()
  const { engine } = createEngine(config)
  engine.token.snapshot = {
    sessionId: 's1', total: 150, uncachedInput: 100, output: 20, cacheRead: 30, cacheWrite: 0,
  }
  engine.balance.snapshot = { currency: 'CNY', total: '10.00', toppedUp: '8.00', bonus: '2.00' }
  const before = {
    chart: engine._summaryMessageSignature({ type: 'chart', title: '今日', content: 'bar|30::100|28' }),
    fingerprint: engine._summaryFingerprint(),
    token: engine._tokenDesiredSignature(),
    balance: engine._balanceDesiredSignature(),
  }
  const changed = applyConfigPatch(config, { group: '运营' })
  engine.updateConfig(engine.config, changed)
  assert.notEqual(engine._summaryMessageSignature({ type: 'chart', title: '今日', content: 'bar|30::100|28' }), before.chart)
  assert.notEqual(engine._summaryFingerprint(), before.fingerprint)
  assert.notEqual(engine._tokenDesiredSignature(), before.token)
  assert.notEqual(engine._balanceDesiredSignature(), before.balance)
  engine.dispose()
})
