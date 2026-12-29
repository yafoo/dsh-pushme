import assert from 'node:assert/strict'
import test from 'node:test'

import {
  USAGE_TODAY_CHART_POINTS,
  USAGE_TODAY_CHART_TITLE,
  buildTodayUsageChartMessage,
  buildTodayUsageMessage,
  collectUsageSummary,
  foldTokenContributions,
  summarizeSessionLogs,
  usageDayRange,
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

const finishedAttempt = (time, turn, step, usage) => ({
  ...attempt(time, turn, step, usage),
  data: {
    ...attempt(time, turn, step, usage).data,
    stream: [
      { type: 'chunk', time, chunk: { type: 'usage', usage } },
      { type: 'chunk', time, chunk: { type: 'finish', reason: 'stop' } },
    ],
  },
})

const message = (time, turn, step, usage) => ({
  type: 'assistant/message',
  time,
  data: { turn, step, usage },
})

test('usage range is only the local calendar day, including year boundary', () => {
  const noon = new Date(2026, 11, 27, 12).getTime()
  const range = usageDayRange(noon)
  assert.deepEqual(range, {
    key: 'today',
    label: '今日',
    start: new Date(2026, 11, 27).getTime(),
    end: new Date(2026, 11, 28).getTime(),
  })
  assert.equal(usageDayRange(new Date(2026, 11, 27, 23, 59, 59, 999).getTime()).start, range.start)
  assert.equal(usageDayRange(new Date(2026, 11, 28).getTime()).start, range.end)

  const newYearEve = usageDayRange(new Date(2026, 11, 31, 23, 59).getTime())
  assert.equal(newYearEve.end, new Date(2027, 0, 1).getTime())
  assert.equal(usageDayRange(newYearEve.end).start, newYearEve.end)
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

test('session fold opens a new total after a finished attempt in the same step', () => {
  const time = new Date(2026, 11, 27, 1).getTime()
  const contributions = foldTokenContributions({
    events: [
      attempt(time, 1, 1, rawUsage(100, 10)),
      attempt(time, 1, 1, rawUsage(120, 15)),
      finishedAttempt(time, 1, 1, rawUsage(120, 15)),
      attempt(time, 1, 1, rawUsage(30, 5)),
      finishedAttempt(time, 1, 1, rawUsage(30, 5)),
      finishedAttempt(time, 1, 1, rawUsage(30, 5)),
      attempt(time, 1, 1, rawUsage(7, 3)),
    ],
  })
  assert.deepEqual(contributions.map(item => item.delta), [
    { uncachedInput: 100, output: 10, cacheRead: 0, cacheWrite: 0 },
    { uncachedInput: 20, output: 5, cacheRead: 0, cacheWrite: 0 },
    { uncachedInput: 30, output: 5, cacheRead: 0, cacheWrite: 0 },
    { uncachedInput: 30, output: 5, cacheRead: 0, cacheWrite: 0 },
    { uncachedInput: 7, output: 3, cacheRead: 0, cacheWrite: 0 },
  ], 'a finish closes its replacement slot; the next same-step sample starts a new total, even if the total matches')
})

test('summary counts only today, attributes retries to event time and never double counts or drops buckets', () => {
  const now = new Date(2026, 11, 27, 12).getTime()
  const at = (month, day, hour = 0, minute = 0, second = 0, ms = 0) => new Date(2026, month, day, hour, minute, second, ms).getTime()
  const logs = [
    { events: [
      message(at(11, 26, 23, 59, 59, 999), 1, 1, rawUsage(10, 5)),
      message(at(11, 27, 0), 2, 1, rawUsage(20, 5, 100)),
      message(at(11, 28, 0), 3, 1, rawUsage(5000)),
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
  assert.equal(summary.periods.length, 1)
  assert.equal(summary.periods[0].key, 'today')
  assert.deepEqual(summary.periods[0].tokens, {
    uncachedInput: 180, cacheRead: 100, cacheWrite: 0, output: 17, total: 297,
  })
  assert.equal(summary.periods[0].tokens.total, summary.periods[0].tokens.uncachedInput
    + summary.periods[0].tokens.cacheRead + summary.periods[0].tokens.cacheWrite + summary.periods[0].tokens.output)
  assert.equal(summarizeSessionLogs(logs, { now: at(11, 28, 12) }).periods[0].tokens.total, 5000,
    'the same logs are re-read for the new day; nothing is carried over')
  assert.equal(summarizeSessionLogs([], { now }).periods[0].tokens.total, 0)
})

test('collect reads every logical session, reports partial failures and builds one rounded-million chart message', async () => {
  const now = new Date(2026, 11, 27, 12).getTime()
  const today = new Date(2026, 11, 27, 10).getTime()
  const logs = {
    a: { events: [message(today, 1, 1, rawUsage(1_200_000, 300_000, 2_000_000, 100_000))] },
    b: { events: [message(today, 1, 1, rawUsage(50_000, 10_000))] },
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
  assert.equal(summary.periods.length, 1)
  assert.equal(summary.periods[0].tokens.total, 3_660_000)

  logs.c = { events: [message(today, 1, 1, rawUsage(9_000, 1_000))] }
  damaged = false
  const complete = await collectUsageSummary(query, { now })
  assert.equal(complete.coverage.partial, false)
  assert.equal(complete.coverage.total, 3)
  assert.equal(complete.periods[0].tokens.total, 3_670_000)
  const chart = buildTodayUsageChartMessage(complete)
  const label = String(new Date(complete.computedAt).getDate()).padStart(2, '0')
  assert.deepEqual(chart, {
    title: '[i] DSH Token 今日消耗',
    content: `bar|30::4|${label}`,
    type: 'chart',
  })
  assert.equal(chart.type, 'chart', 'automatic usage is a chart data message, never a text/markdown digest')
  assert.equal(USAGE_TODAY_CHART_POINTS, 30)
  assert.equal(chart.title, USAGE_TODAY_CHART_TITLE)
  assert.match(chart.content.split('|')[2], /^\d+$/, 'the plotted value is a rounded integer in millions with no decimal point or unit suffix')
  assert.equal(buildTodayUsageChartMessage({ ...complete, computedAt: new Date(2026, 11, 28, 0, 1).getTime() }).content,
    'bar|30::4|28', 'a new local day uses a new two-digit label with the same fixed chart title')
  assert.equal(buildTodayUsageChartMessage({ ...complete, computedAt: new Date(2027, 0, 1, 0, 1).getTime() }).content,
    'bar|30::4|01')
  const rounded = total => buildTodayUsageChartMessage({
    computedAt: now, periods: [{ key: 'today', tokens: { total } }],
  }).content
  assert.equal(rounded(499_999), `bar|30::0|${label}`, 'below half a million rounds down')
  assert.equal(rounded(500_000), `bar|30::1|${label}`, 'half a million rounds up')
  assert.equal(rounded(1_234_567), `bar|30::1|${label}`, '1.23M becomes the integer 1')
  assert.equal(rounded(1_500_000), `bar|30::2|${label}`, '1.5M rounds to 2')
  assert.equal(rounded(12_500_000), `bar|30::13|${label}`, '12.5M rounds to 13')
  assert.equal(buildTodayUsageChartMessage({ computedAt: now, periods: [{ key: 'today', tokens: { total: 0 } }] }).content,
    `bar|30::0|${label}`, 'zero is a valid measured total')
  assert.throws(() => buildTodayUsageChartMessage({ ...complete, periods: [] }), /缺少有效的今日总量/)
  assert.throws(() => buildTodayUsageChartMessage({ ...complete, computedAt: 'invalid' }), /缺少有效的统计时间/)

  await assert.rejects(() => collectUsageSummary(null, { now }), error => error.code === 'USAGE_SOURCE_UNAVAILABLE')
})

test('today usage supports every PushMe message type and SVG declares its full canvas size', () => {
  const summary = {
    computedAt: new Date(2026, 11, 27, 12).getTime(),
    periods: [{
      key: 'today',
      tokens: {
        total: 3_670_000,
        uncachedInput: 1_259_000,
        output: 311_000,
        cacheRead: 2_000_000,
        cacheWrite: 100_000,
      },
    }],
  }
  const data = buildTodayUsageMessage(summary, 'data')
  assert.deepEqual(data, { title: '[i] DSH Token 今日消耗', content: '3.67', type: 'data' })

  const markdata = buildTodayUsageMessage(summary, 'markdata')
  assert.equal(markdata.type, 'markdata')
  assert.match(markdata.content, /今日 Token\*\*：3\.67M/)
  assert.match(markdata.content, /未缓存输入：1\.26M/)
  assert.match(markdata.content, /输出：0\.311M/)
  assert.match(markdata.content, /统计日期：2026-12-27/)

  assert.deepEqual(buildTodayUsageMessage(summary), buildTodayUsageMessage(summary, 'chart'))
  assert.equal(buildTodayUsageMessage(summary, 'chart').content, 'bar|30::4|27')
  assert.equal(buildTodayUsageMessage(summary, 'chart', 'line').content, 'line|30::4|27')
  assert.equal(buildTodayUsageMessage(summary, 'chart', 'pie').content,
    'pie|4::1259000|未缓存输入,311000|输出,2000000|缓存读,100000|缓存写')

  const echarts = buildTodayUsageMessage(summary, 'echarts')
  assert.equal(echarts.type, 'echarts')
  const option = JSON.parse(echarts.content)
  assert.equal(option.series[0].type, 'bar')
  assert.deepEqual(option.series[0].data, [1.259, 0.311, 2, 0.1])
  assert.match(option.title.subtext, /2026-12-27 · 合计 3\.67M/)
  assert.equal(JSON.parse(buildTodayUsageMessage(summary, 'echarts', 'line').content).series[0].type, 'line')
  const pie = JSON.parse(buildTodayUsageMessage(summary, 'echarts', 'pie').content)
  assert.equal(pie.series[0].type, 'pie')
  assert.deepEqual(pie.series[0].data, [
    { name: '未缓存输入', value: 1_259_000 }, { name: '输出', value: 311_000 },
    { name: '缓存读', value: 2_000_000 }, { name: '缓存写', value: 100_000 },
  ])

  const svg = buildTodayUsageMessage(summary, 'svg')
  assert.equal(svg.type, 'svg')
  assert.match(svg.content, /<svg [^>]*width="1080" height="528" viewBox="0 0 1080 528"/)
  assert.match(svg.content, /<rect width="1080" height="528"/)
  assert.match(svg.content, /3\.67M/)
  assert.match(svg.content, /2026-12-27/)
  assert.doesNotMatch(svg.content, /NaN|undefined/)
  assert.throws(() => buildTodayUsageMessage(summary, 'html'), /Unknown summary format/)
  assert.throws(() => buildTodayUsageMessage(summary, 'chart', 'radar'), /chartType for summary/)
})
