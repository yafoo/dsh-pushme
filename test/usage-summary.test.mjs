import assert from 'node:assert/strict'
import test from 'node:test'

import {
  UsageSummaryCache,
  buildTodayUsageChartMessage,
  buildUsageSummaryMessage,
  collectUsageSummary,
  foldTokenContributions,
  summarizeSessionLogs,
  usagePeriodRanges,
} from '../lib/usage-summary.js'

const rawUsage = (input = 0, output = 0, cacheRead = 0, cacheWrite = 0) => ({
  inputTokens: input,
  outputTokens: output,
  cacheReadTokens: cacheRead,
  cacheWriteTokens: cacheWrite,
})

const attempt = (time, turn, step, usage) => ({
  type: 'assistant/attempt',
  time,
  data: {
    turn,
    step,
    stream: [
      { type: 'text', time, text: 'ignored' },
      { type: 'chunk', time, chunk: { type: 'usage', usage } },
    ],
  },
})

const message = (time, turn, step, usage) => ({
  type: 'assistant/message',
  time,
  data: { turn, step, usage },
})

test('usage periods use local calendar boundaries, Monday weeks and overlapping scopes', () => {
  const ranges = usagePeriodRanges(new Date(2026, 11, 27, 12).getTime())
  const byKey = Object.fromEntries(ranges.map(range => [range.key, range]))
  const at = (month, day, hour = 0) => new Date(2026, month, day, hour).getTime()
  assert.deepEqual(ranges.map(range => range.key), [
    'today', 'yesterday', 'dayBeforeYesterday', 'thisWeek', 'thisMonth', 'lastWeek',
  ])
  assert.deepEqual([byKey.today.start, byKey.today.end], [at(11, 27), at(11, 28)])
  assert.deepEqual([byKey.yesterday.start, byKey.yesterday.end], [at(11, 26), at(11, 27)])
  assert.deepEqual([byKey.dayBeforeYesterday.start, byKey.dayBeforeYesterday.end], [at(11, 25), at(11, 26)])
  assert.deepEqual([byKey.thisWeek.start, byKey.thisWeek.end], [at(11, 21), at(11, 28)])
  assert.deepEqual([byKey.lastWeek.start, byKey.lastWeek.end], [at(11, 14), at(11, 21)])
  assert.deepEqual([byKey.thisMonth.start, byKey.thisMonth.end], [new Date(2026, 11, 1).getTime(), new Date(2027, 0, 1).getTime()])

  const newYear = Object.fromEntries(usagePeriodRanges(new Date(2026, 0, 1, 12).getTime()).map(range => [range.key, range]))
  assert.equal(newYear.thisWeek.start, new Date(2025, 11, 29).getTime(), 'the week starts on Monday, across the year')
  assert.equal(newYear.lastWeek.start, new Date(2025, 11, 22).getTime())
  assert.equal(newYear.thisMonth.start, new Date(2026, 0, 1).getTime())
})

test('session fold ignores inherited history, replaces stream samples by delta and opens a new total after retry', () => {
  const time = new Date(2026, 11, 27, 1).getTime()
  const log = {
    inheritedEventCount: 1,
    events: [
      message(time, 0, 0, rawUsage(9000, 9000)),
      { type: 'llm/retry-started', time, data: { turn: 1, step: 1 } },
      attempt(time, 1, 1, rawUsage(100, 10, 20, 5)),
      attempt(time, 1, 1, rawUsage(150, 20, 25, 7)),
      attempt(time, 1, 1, rawUsage(150, 20, 25, 7)),
      message(time, 2, 1, rawUsage(40, 8)),
      { type: 'llm/retry-started', time, data: { turn: 2, step: 1 } },
      attempt(time, 2, 1, rawUsage(10, 2, 3, 1)),
    ],
  }
  const contributions = foldTokenContributions(log)
  assert.deepEqual(contributions.map(item => item.delta), [
    { uncachedInput: 100, output: 10, cacheRead: 20, cacheWrite: 5 },
    { uncachedInput: 50, output: 10, cacheRead: 5, cacheWrite: 2 },
    { uncachedInput: 40, output: 8, cacheRead: 0, cacheWrite: 0 },
    { uncachedInput: 10, output: 2, cacheRead: 3, cacheWrite: 1 },
  ])
  assert.deepEqual(contributions.map(item => Object.values(item.delta).reduce((sum, value) => sum + value, 0)), [135, 67, 48, 16])
  assert.ok(contributions.every(item => item.time === time))
})

test('usage summary attributes replacements and retries to event time without double counting or dropping buckets', () => {
  const now = new Date(2026, 11, 27, 12).getTime()
  const at = (month, day, hour = 0, minute = 0, second = 0, ms = 0) => new Date(2026, month, day, hour, minute, second, ms).getTime()
  const logs = [
    { events: [
      message(at(11, 26, 23, 59, 59, 999), 1, 1, rawUsage(10, 5)),
      message(at(11, 27, 0), 2, 1, rawUsage(20, 5, 100)),
    ] },
    { events: [message(at(11, 21, 10), 1, 1, rawUsage(7))] },
    { events: [message(at(11, 14), 1, 1, rawUsage(3))] },
    { events: [message(at(11, 25, 10), 1, 1, rawUsage(4))] },
    { events: [message(at(11, 1), 1, 1, rawUsage(2))] },
    { inheritedEventCount: 1, events: [
      message(at(11, 27, 8), 1, 1, rawUsage(9999)),
      attempt(at(11, 27, 8), 2, 1, rawUsage(100, 10)),
      attempt(at(11, 27, 8), 2, 1, rawUsage(150, 10)),
      { type: 'llm/retry-started', time: at(11, 27, 9), data: { turn: 2, step: 1 } },
      attempt(at(11, 27, 9), 2, 1, rawUsage(10, 2)),
    ] },
  ]
  const summary = summarizeSessionLogs(logs, { now })
  const tokens = Object.fromEntries(summary.periods.map(period => [period.key, period.tokens]))
  assert.deepEqual(tokens.today, { uncachedInput: 180, cacheRead: 100, cacheWrite: 0, output: 17, total: 297 })
  assert.equal(tokens.yesterday.total, 15)
  assert.equal(tokens.dayBeforeYesterday.total, 4)
  assert.equal(tokens.thisWeek.total, 323, 'week contains the day samples plus Monday')
  assert.equal(tokens.lastWeek.total, 3, 'last week ends at this week Monday midnight')
  assert.equal(tokens.thisMonth.total, 328)
  assert.ok(summary.periods.every(period => period.tokens.total === period.tokens.uncachedInput + period.tokens.cacheRead + period.tokens.cacheWrite + period.tokens.output))
})

test('collect reads every logical session, reports partial failures and formats text and markdown', async () => {
  const now = new Date(2026, 11, 27, 12).getTime()
  const today = new Date(2026, 11, 27, 10).getTime()
  const logs = {
    a: { events: [message(today, 1, 1, rawUsage(1200, 300, 2000, 100))] },
    b: { events: [message(today, 1, 1, rawUsage(50, 10))] },
    c: { events: [] },
  }
  const ids = []
  let damaged = true
  const query = {
    async listSessions() {
      return Object.keys(logs).map(id => ({ header: { id }, live: id === 'a', persisted: true }))
    },
    async readSession(id) {
      ids.push(id)
      if (id === 'c' && damaged) throw new Error('damaged log')
      return logs[id]
    },
  }
  const summary = await collectUsageSummary(query, { now })
  assert.deepEqual(ids, ['a', 'b', 'c'])
  assert.deepEqual(summary.coverage, { total: 3, scanned: 2, failed: 1, partial: true })
  assert.equal(summary.periods[0].tokens.total, 3660)
  assert.match(buildUsageSummaryMessage(summary, 'text').content, /读取失败.*结果不完整/)

  logs.c = { events: [message(today, 1, 1, rawUsage(9, 1))] }
  damaged = false
  const complete = await collectUsageSummary(query, { now })
  assert.equal(complete.coverage.partial, false)
  assert.equal(complete.periods[0].tokens.total, 3670)
  const text = buildUsageSummaryMessage(complete, 'text')
  const markdown = buildUsageSummaryMessage(complete, 'markdown')
  assert.equal(text.title, '[i] DSH Token 消耗汇总')
  assert.equal(text.type, 'text')
  assert.equal(markdown.type, 'markdown')
  assert.match(text.content, /今日：3,670 tokens/)
  assert.match(text.content, /缓存读取 2,000/)
  assert.match(markdown.content, /\*\*今日\*\*：3,670 tokens/)
  assert.match(markdown.content, /^统计时间：/m)
  assert.match(markdown.content, /已读取 3 \/ 3 个会话/)

  const chart = buildTodayUsageChartMessage(complete)
  const computed = new Date(complete.computedAt)
  const label = [computed.getFullYear(), String(computed.getMonth() + 1).padStart(2, '0'), String(computed.getDate()).padStart(2, '0')].join('-')
  assert.deepEqual(chart, {
    title: '[i] DSH Token 今日消耗',
    content: `bar|30::3670|${label}`,
    type: 'chart',
  })
  assert.equal(buildTodayUsageChartMessage({ ...complete, computedAt: new Date(2026, 11, 28, 0, 1).getTime() }).content,
    'bar|30::3670|2026-12-28', 'a new local day uses a new label with the same fixed chart title')
  assert.throws(() => buildTodayUsageChartMessage({ ...complete, periods: [] }), /缺少有效的今日总量/)
  assert.throws(() => buildTodayUsageChartMessage({ ...complete, computedAt: 'invalid' }), /缺少有效的统计时间/)

  await assert.rejects(() => collectUsageSummary(null, { now }), error => error.code === 'USAGE_SOURCE_UNAVAILABLE')
})

test('usage cache replaces only today, keeps closed days durable and falls back to a full scan on a new day', async () => {
  const day1 = new Date(2026, 11, 27, 12).getTime()
  const day2 = new Date(2026, 11, 28, 0, 5).getTime()
  const at = (month, day, hour = 0, minute = 0) => new Date(2026, month, day, hour, minute).getTime()
  const logs = {
    a: { events: [
      message(at(11, 26, 10), 1, 1, rawUsage(10)),
      message(at(11, 27, 9), 2, 1, rawUsage(20)),
    ] },
    b: { events: [message(at(11, 27, 10), 1, 1, rawUsage(5))] },
  }
  let damaged = false
  const query = {
    async listSessions() {
      return Object.keys(logs).map(id => ({ header: { id } }))
    },
    async readSession(id) {
      if (damaged && id === 'b') throw new Error('temporary read failure')
      return logs[id]
    },
  }
  let now = day1
  const saves = []
  const cache = new UsageSummaryCache({
    getSessionQuery: () => query,
    now: () => now,
    save: async value => { saves.push(structuredClone(value)) },
  })
  const total = summary => Object.fromEntries(summary.periods.map(period => [period.key, period.tokens.total]))

  const first = await cache.collect()
  assert.deepEqual(total(first), {
    today: 25, yesterday: 10, dayBeforeYesterday: 0,
    thisWeek: 35, thisMonth: 35, lastWeek: 0,
  })
  assert.equal(saves.length, 1)
  assert.equal(saves[0].dayKey, '2026-12-27')
  assert.equal(saves[0].days['2026-12-26'].total, 10)
  assert.equal(saves[0].days['2026-12-27'].total, 25)

  // A closed-day bucket is served from cache during the same day. Only today
  // is replaced, including a newly created session.
  logs.a.events[0] = message(at(11, 26, 10), 1, 1, rawUsage(100))
  logs.c = { events: [message(at(11, 27, 11), 1, 1, rawUsage(7))] }
  now = day1 + 1000
  const second = await cache.collect()
  assert.deepEqual(total(second), {
    today: 32, yesterday: 10, dayBeforeYesterday: 0,
    thisWeek: 42, thisMonth: 42, lastWeek: 0,
  })
  assert.equal(second.coverage.total, 3)
  assert.equal(saves.length, 2)
  assert.equal(saves[1].days['2026-12-26'].total, 10, 'closed day was not recalculated')
  assert.equal(saves[1].days['2026-12-27'].total, 32, 'today includes the new session')

  // An incomplete scan is surfaced but never overwrites the last complete cache.
  damaged = true
  logs.c.events[0] = message(at(11, 27, 11), 1, 1, rawUsage(9))
  const partial = await cache.collect()
  assert.equal(partial.coverage.partial, true)
  assert.equal(partial.periods[0].tokens.total, 29)
  assert.equal(saves.length, 2)
  assert.equal(cache.getCache().days['2026-12-27'].total, 32)
  damaged = false

  // Restarting on the same day restores the cache from disk.
  const restored = new UsageSummaryCache({
    getSessionQuery: () => query,
    now: () => now,
    initialCache: saves.at(-1),
    save: async value => { saves.push(structuredClone(value)) },
  })
  assert.ok(restored.getCache())
  logs.d = { events: [message(at(11, 28, 0, 1), 1, 1, rawUsage(11))] }
  now = day2
  const nextDay = await restored.collect()
  assert.deepEqual(total(nextDay), {
    today: 11, yesterday: 34, dayBeforeYesterday: 100,
    thisWeek: 11, thisMonth: 145, lastWeek: 134,
  })
  assert.equal(saves.at(-1).dayKey, '2026-12-28')
  assert.equal(saves.at(-1).days['2026-12-26'].total, 100, 'a new day performs a full rebuild')
})
