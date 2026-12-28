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
    if (previous && bucketsEqual(previous, buckets)) continue
    const delta = {}
    for (const [name, field] of TOKEN_FIELDS) {
      delta[name] = buckets[field] - (previous ? previous[field] : 0)
    }
    last = { turn, step, buckets }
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
 * One point for today. PushMe's chart data message is keyed by title and
 * merges non-empty labels on the client: sending the same date replaces that
 * bar, while a new date appends one and retains the latest N dates. There is
 * no ordinary text/markdown digest in automatic or manual summary delivery.
 */
export function buildTodayUsageChartMessage(summary) {
  const periods = Array.isArray(summary?.periods) ? summary.periods : []
  const today = periods.find(period => period?.key === 'today')
  const total = today?.tokens?.total
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new TypeError('Token 汇总缺少有效的今日总量，无法生成今日柱状图。')
  }
  const when = new Date(summary?.computedAt)
  if (!Number.isFinite(when.getTime())) {
    throw new TypeError('Token 汇总缺少有效的统计时间，无法生成今日柱状图。')
  }
  // PushMe's chart parser accepts bare numbers only. Express today's total
  // in millions, rounded to a whole number: no decimal point or unit suffix.
  // DD is the bar label; the same local day replaces its value, the next day appends.
  const millionTokens = Math.round(total / 1_000_000)
  const label = String(when.getDate()).padStart(2, '0')
  return {
    title: USAGE_TODAY_CHART_TITLE,
    content: `bar|${USAGE_TODAY_CHART_POINTS}::${millionTokens}|${label}`,
    type: 'chart',
  }
}
