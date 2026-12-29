import { DATA_CHART_TYPES, DATA_FORMATS } from './config.js'
import { echartsBreakdownOption, formatTokens, svgCard, tokenMillions } from './format.js'

export const USAGE_TODAY_CHART_TITLE = '[i] DSH Token 今日消耗'
export const USAGE_TODAY_CHART_POINTS = 30

const TOKEN_FIELDS = [
  ['uncachedInput', 'uncachedInputTokens'],
  ['cacheRead', 'cacheReadTokens'],
  ['cacheWrite', 'cacheWriteTokens'],
  ['output', 'outputTokens'],
]

function zeroTokens() {
  return { uncachedInput: 0, cacheRead: 0, cacheWrite: 0, output: 0, total: 0 }
}

function usageTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'local'
  } catch {
    // Older or minimal ICU builds may not expose an IANA zone name.
    return 'local'
  }
}

function localMidnight(year, month, day) {
  return new Date(year, month, day).getTime()
}

function dayStart(time) {
  const date = new Date(time)
  return localMidnight(date.getFullYear(), date.getMonth(), date.getDate())
}

function addDays(time, amount) {
  const date = new Date(time)
  return localMidnight(date.getFullYear(), date.getMonth(), date.getDate() + amount)
}

/** The only usage range this plugin summarizes: the local calendar day. */
export function usageDayRange(now = Date.now()) {
  const start = dayStart(now)
  return { key: 'today', label: '今日', start, end: addDays(start, 1) }
}

function tokenCount(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null
}

/** Match DSH token-meter's provider-reported buckets, ignoring malformed samples. */
function bucketsFrom(usage) {
  if (!usage || typeof usage !== 'object') return null
  const input = tokenCount(usage.inputTokens)
  const output = tokenCount(usage.outputTokens)
  const cacheRead = tokenCount(usage.cacheReadTokens ?? 0)
  const cacheWrite = tokenCount(usage.cacheWriteTokens ?? 0)
  if (input === null || output === null || cacheRead === null || cacheWrite === null) return null
  return { uncachedInputTokens: input, outputTokens: output, cacheReadTokens: cacheRead, cacheWriteTokens: cacheWrite }
}

function bucketsEqual(left, right) {
  return left.uncachedInputTokens === right.uncachedInputTokens
    && left.outputTokens === right.outputTokens
    && left.cacheReadTokens === right.cacheReadTokens
    && left.cacheWriteTokens === right.cacheWriteTokens
}

function usageOf(event) {
  const data = event.data
  if (!data || typeof data !== 'object') return undefined
  if (event.type === 'assistant/message' && data.usage !== undefined) return data.usage
  if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return undefined
  if (!Array.isArray(data.stream)) return undefined
  // DSH stores the final raw usage chunk beside packed text records. Only raw
  // chunks can carry usage, so scanning backwards mirrors lastAssistantStreamChunk.
  for (let index = data.stream.length - 1; index >= 0; index -= 1) {
    const record = data.stream[index]
    if (record?.type === 'chunk' && record.chunk?.type === 'usage') return record.chunk.usage
  }
  return undefined
}

function streamHasFinish(event) {
  if (event.type !== 'assistant/attempt' || !Array.isArray(event.data?.stream)) return false
  for (let index = event.data.stream.length - 1; index >= 0; index -= 1) {
    const record = event.data.stream[index]
    if (record?.type === 'chunk' && record.chunk?.type === 'finish') return true
  }
  return false
}

function safeCount(value, fallback = 0) {
  return Number.isSafeInteger(value) && value >= 0 ? value : fallback
}

/**
 * Replay one session's own raw events using DSH token-meter's replacement
 * rules, but retain signed per-event contributions so each sample can be
 * attributed to the day of the event that established it. Fork-inherited
 * events are skipped because the parent session already accounts for them.
 */
export function foldTokenContributions(log) {
  const events = Array.isArray(log?.events) ? log.events : []
  const inherited = Math.min(events.length, safeCount(log?.inheritedEventCount))
  const contributions = []
  let last = null

  for (let index = inherited; index < events.length; index += 1) {
    const event = events[index]
    if (!event || typeof event !== 'object') continue
    const data = event.data
    if (event.type === 'llm/retry-started') {
      if (last && data && last.turn === data.turn && last.step === data.step) last = null
      continue
    }
    if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') continue
    const buckets = bucketsFrom(usageOf(event))
    if (!buckets || !data || typeof data !== 'object') continue
    const { turn, step } = data
    if (!Number.isSafeInteger(turn) || turn < 0 || !Number.isSafeInteger(step) || step < 0) continue
    const previous = last && last.turn === turn && last.step === step ? last.buckets : null
    // DSH token-meter closes the replacement slot when an attempt reaches its
    // finish chunk, not only on an explicit retry. A recovered request in the
    // same step is another billed attempt and must add its full sample.
    const nextLast = streamHasFinish(event) ? null : { turn, step, buckets }
    if (previous && bucketsEqual(previous, buckets)) {
      last = nextLast
      continue
    }
    const delta = {}
    for (const [name, field] of TOKEN_FIELDS) {
      delta[name] = buckets[field] - (previous ? previous[field] : 0)
    }
    last = nextLast
    if (Number.isFinite(event.time)) contributions.push({ time: event.time, delta })
  }
  return contributions
}

function emptySummary(now) {
  const range = usageDayRange(now)
  return {
    computedAt: now,
    timeZone: usageTimeZone(),
    periods: [{ ...range, tokens: zeroTokens() }],
  }
}

function addLogToToday(today, log) {
  for (const contribution of foldTokenContributions(log)) {
    if (contribution.time < today.start || contribution.time >= today.end) continue
    for (const [name] of TOKEN_FIELDS) {
      today.tokens[name] += contribution.delta[name]
      today.tokens.total += contribution.delta[name]
    }
  }
}

/** Aggregate complete session logs into the local calendar day's total. */
export function summarizeSessionLogs(logs, { now = Date.now() } = {}) {
  const summary = emptySummary(now)
  for (const log of Array.isArray(logs) ? logs : []) addLogToToday(summary.periods[0], log)
  return summary
}

/**
 * Read all logical sessions through DSH's own query service. Live sessions are
 * preferred by that service and fork inheritance is handled in the fold above.
 * A single unreadable log marks the result partial; it is never shown as zero
 * usage for that session, and callers must not mark an incomplete scan as a
 * successfully delivered total. Only today's running total is returned.
 */
export async function collectUsageSummary(sessionQuery, { now = Date.now() } = {}) {
  if (!sessionQuery || typeof sessionQuery.listSessions !== 'function' || typeof sessionQuery.readSession !== 'function') {
    const error = new Error('当前 DSH 未提供会话查询服务，无法读取全局 Token 用量。')
    error.code = 'USAGE_SOURCE_UNAVAILABLE'
    throw error
  }
  const records = await sessionQuery.listSessions()
  if (!Array.isArray(records)) throw new TypeError('DSH 会话查询服务返回了无法识别的结果。')
  const summary = emptySummary(now)
  let scanned = 0
  let failed = 0
  for (const record of records) {
    const id = record?.header?.id
    if (typeof id !== 'string' || !id) {
      failed += 1
      continue
    }
    try {
      const log = await sessionQuery.readSession(id)
      addLogToToday(summary.periods[0], log)
      scanned += 1
    } catch {
      failed += 1
    }
  }
  return {
    ...summary,
    coverage: { total: records.length, scanned, failed, partial: failed > 0 },
  }
}

/**
 * Today's all-session total is available in every PushMe data format. The
 * chart form keeps the original daily-bar contract: sending the same date
 * replaces that bar on the client, while a new date appends one.
 */
export function buildTodayUsageMessage(summary, format = 'chart', chartType = 'bar') {
  if (!DATA_FORMATS.includes(format)) throw new RangeError(`Unknown summary format: ${format}`)
  if (!DATA_CHART_TYPES.summary.includes(chartType)) {
    throw new RangeError(`chartType for summary must be one of ${DATA_CHART_TYPES.summary.join(', ')}`)
  }
  const periods = Array.isArray(summary?.periods) ? summary.periods : []
  const today = periods.find(period => period?.key === 'today')
  const total = today?.tokens?.total
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new TypeError('Token 汇总缺少有效的今日总量，无法生成今日用量消息。')
  }
  const when = new Date(summary?.computedAt)
  if (!Number.isFinite(when.getTime())) {
    throw new TypeError('Token 汇总缺少有效的统计时间，无法生成今日用量消息。')
  }
  const date = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-${String(when.getDate()).padStart(2, '0')}`
  const title = USAGE_TODAY_CHART_TITLE

  if (format === 'data') {
    return { title, content: String(tokenMillions(total)), type: format }
  }

  if (format === 'markdata') {
    const tokens = today.tokens
    return {
      title,
      type: format,
      content: [
        `> **今日 Token**：${formatTokens(total)}  `,
        `> 未缓存输入：${formatTokens(tokens.uncachedInput)}  `,
        `> 输出：${formatTokens(tokens.output)}  `,
        `> 缓存读取：${formatTokens(tokens.cacheRead)}  `,
        `> 缓存写入：${formatTokens(tokens.cacheWrite)}  `,
        `> 统计日期：${date}（本地自然日，全部会话）`,
      ].join('\n'),
    }
  }

  if (format === 'echarts') {
    const rawValues = [
      tokensValue(today.tokens, 'uncachedInput'),
      tokensValue(today.tokens, 'output'),
      tokensValue(today.tokens, 'cacheRead'),
      tokensValue(today.tokens, 'cacheWrite'),
    ]
    const values = rawValues.map(value => chartType === 'pie' ? value : tokenMillions(value))
    return {
      title,
      type: format,
      content: JSON.stringify(echartsBreakdownOption({
        title: '今日 Token 构成',
        subtitle: `${date} · 合计 ${formatTokens(total)}`,
        categories: ['未缓存输入', '输出', '缓存读', '缓存写'],
        values,
        color: '#38bdf8',
        chartType,
      })),
    }
  }

  if (format === 'svg') {
    return {
      title,
      type: format,
      content: svgCard({
        title: 'DSH 今日 Token 消耗',
        value: formatTokens(total),
        subtitle: `本地自然日 · ${date} · 全部会话`,
        color: '#38bdf8',
      }),
    }
  }

  if (chartType === 'pie') {
    const labels = ['未缓存输入', '输出', '缓存读', '缓存写']
    const values = [
      tokensValue(today.tokens, 'uncachedInput'),
      tokensValue(today.tokens, 'output'),
      tokensValue(today.tokens, 'cacheRead'),
      tokensValue(today.tokens, 'cacheWrite'),
    ]
    return {
      title,
      content: `pie|4::${labels.map((label, index) => `${values[index]}|${label}`).join(',')}`,
      type: 'chart',
    }
  }

  // PushMe's chart parser accepts bare numbers only. Express today's total
  // in millions, rounded to a whole number: no decimal point or unit suffix.
  // DD is the day label; the same local day replaces its value, the next day appends.
  const millionTokens = Math.round(total / 1_000_000)
  const label = String(when.getDate()).padStart(2, '0')
  return {
    title,
    content: `${chartType}|${USAGE_TODAY_CHART_POINTS}::${millionTokens}|${label}`,
    type: 'chart',
  }
}

function tokensValue(tokens, name) {
  const value = Number(tokens?.[name])
  return Number.isFinite(value) && value >= 0 ? value : 0
}

export function buildTodayUsageChartMessage(summary, chartType = 'bar') {
  return buildTodayUsageMessage(summary, 'chart', chartType)
}
