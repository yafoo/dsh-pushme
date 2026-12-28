import { NOTIFICATION_TYPES } from './config.js'
import { formatInt, formatTokens, tokenMillions } from './format.js'

export const USAGE_SUMMARY_TITLE = '[i] DSH Token 消耗汇总'
export const USAGE_TODAY_CHART_TITLE = '[i] DSH Token 今日消耗'
export const USAGE_TODAY_CHART_POINTS = 30
export const USAGE_CACHE_VERSION = 1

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

function dayKey(time) {
  const date = new Date(time)
  const pad = value => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function timeFromDayKey(key) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const time = localMidnight(year, month - 1, day)
  const date = new Date(time)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null
  return time
}

function addDelta(tokens, delta) {
  for (const [name] of TOKEN_FIELDS) {
    tokens[name] += delta[name]
    tokens.total += delta[name]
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

/**
 * Calendar ranges in the local timezone of the DSH process. Ends are
 * exclusive. Weeks start on Monday; overlapping ranges are intentional.
 */
export function usagePeriodRanges(now = Date.now()) {
  const today = dayStart(now)
  const yesterday = addDays(today, -1)
  const dayBeforeYesterday = addDays(today, -2)
  const tomorrow = addDays(today, 1)
  const weekday = (new Date(today).getDay() + 6) % 7
  const thisWeek = addDays(today, -weekday)
  const lastWeek = addDays(thisWeek, -7)
  const date = new Date(today)
  const thisMonth = localMidnight(date.getFullYear(), date.getMonth(), 1)
  const nextMonth = localMidnight(date.getFullYear(), date.getMonth() + 1, 1)
  return [
    { key: 'today', label: '今日', start: today, end: tomorrow },
    { key: 'yesterday', label: '昨日', start: yesterday, end: today },
    { key: 'dayBeforeYesterday', label: '前日', start: dayBeforeYesterday, end: yesterday },
    { key: 'thisWeek', label: '本周', start: thisWeek, end: addDays(thisWeek, 7) },
    { key: 'thisMonth', label: '本月', start: thisMonth, end: nextMonth },
    { key: 'lastWeek', label: '上周', start: lastWeek, end: thisWeek },
  ]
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
  const periods = usagePeriodRanges(now).map(period => ({ ...period, tokens: zeroTokens() }))
  return { computedAt: now, timeZone: usageTimeZone(), periods }
}

function addLogToPeriods(periods, log) {
  for (const contribution of foldTokenContributions(log)) {
    for (const period of periods) {
      if (contribution.time < period.start || contribution.time >= period.end) continue
      for (const [name] of TOKEN_FIELDS) {
        period.tokens[name] += contribution.delta[name]
        period.tokens.total += contribution.delta[name]
      }
    }
  }
}

/** Aggregate complete session logs into the six calendar totals. */
export function summarizeSessionLogs(logs, { now = Date.now() } = {}) {
  const summary = emptySummary(now)
  for (const log of Array.isArray(logs) ? logs : []) addLogToPeriods(summary.periods, log)
  return summary
}

/**
 * Read all logical sessions through DSH's own query service. Live sessions are
 * preferred by that service and fork inheritance is handled in the fold above.
 * A single unreadable log marks the result partial; it is never shown as zero
 * usage for that session. Only the six running totals are retained; each full
 * log snapshot becomes collectable before the next session is read.
 */
export async function collectUsageSummary(sessionQuery, { now = Date.now() } = {}) {
  if (!sessionQuery || typeof sessionQuery.listSessions !== 'function' || typeof sessionQuery.readSession !== 'function') {
    const error = new Error('当前 DSH 未提供会话查询服务，无法读取全局 Token 汇总。')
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
      addLogToPeriods(summary.periods, log)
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

function validCachedTokens(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const tokens = zeroTokens()
  for (const [name] of TOKEN_FIELDS) {
    if (!Number.isSafeInteger(value[name])) return null
    tokens[name] = value[name]
    tokens.total += value[name]
  }
  if (value.total !== tokens.total) return null
  return tokens
}

/**
 * A cache is usable only for the same local calendar day and timezone. Closed
 * days are immutable here; today is always replaced by a fresh incremental
 * scan. A clock/timezone change simply falls back to a full scan.
 */
function normalizeCache(value, now, timeZone) {
  if (!value || value.version !== USAGE_CACHE_VERSION || value.timeZone !== timeZone) return null
  const today = dayStart(now)
  if (value.dayKey !== dayKey(today) || !value.days || typeof value.days !== 'object' || Array.isArray(value.days)) return null
  const earliest = Math.min(...usagePeriodRanges(now).map(period => period.start))
  const days = {}
  for (const [key, raw] of Object.entries(value.days)) {
    const time = timeFromDayKey(key)
    if (time === null) return null
    if (time < earliest || time > today) continue
    const tokens = validCachedTokens(raw)
    if (!tokens) return null
    days[key] = tokens
  }
  return { version: USAGE_CACHE_VERSION, timeZone, dayKey: value.dayKey, days }
}

function summarizeDays(days, now, timeZone) {
  const periods = usagePeriodRanges(now).map(period => {
    const tokens = zeroTokens()
    for (const [key, day] of Object.entries(days)) {
      const time = timeFromDayKey(key)
      if (time < period.start || time >= period.end) continue
      for (const [name] of TOKEN_FIELDS) tokens[name] += day[name]
      tokens.total += day.total
    }
    return { ...period, tokens }
  })
  return { computedAt: now, timeZone, periods }
}

/**
 * Auto-summary cache. The first successful scan of a local day rebuilds all
 * six periods and stores one bucket per day. Later scans that day only replace
 * today's bucket; yesterday / week / month buckets come from the durable cache.
 * At a day, week or month boundary the first scan is full again so the newly
 * closed period is final before it is reused. Incomplete scans never replace a
 * previously complete cache and are never eligible for automatic delivery.
 */
export class UsageSummaryCache {
  constructor(options = {}) {
    this.getSessionQuery = options.getSessionQuery || (() => options.sessionQuery || null)
    this.now = options.now || (() => Date.now())
    this.save = options.save || (async () => true)
    this.logger = options.logger || null
    this.cache = null
    if (options.initialCache) this.restore(options.initialCache)
  }

  restore(value) {
    const now = this.now()
    this.cache = normalizeCache(value, now, usageTimeZone())
    return Boolean(this.cache)
  }

  getCache() {
    return this.cache ? structuredClone(this.cache) : null
  }

  async collect() {
    const now = this.now()
    const sessionQuery = this.getSessionQuery()
    if (!sessionQuery || typeof sessionQuery.listSessions !== 'function' || typeof sessionQuery.readSession !== 'function') {
      const error = new Error('当前 DSH 未提供会话查询服务，无法读取全局 Token 汇总。')
      error.code = 'USAGE_SOURCE_UNAVAILABLE'
      throw error
    }
    const records = await sessionQuery.listSessions()
    if (!Array.isArray(records)) throw new TypeError('DSH 会话查询服务返回了无法识别的结果。')

    const timeZone = usageTimeZone()
    const today = dayStart(now)
    const tomorrow = addDays(today, 1)
    const todayKey = dayKey(today)
    const cache = normalizeCache(this.cache, now, timeZone)
    const fullScan = !cache
    const earliest = Math.min(...usagePeriodRanges(now).map(period => period.start))
    const days = new Map()
    if (!fullScan) {
      for (const [key, tokens] of Object.entries(cache.days)) days.set(timeFromDayKey(key), tokens)
      // Today is never taken from the cache: it is the only open period.
      days.set(today, zeroTokens())
    } else {
      days.set(today, zeroTokens())
    }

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
        for (const contribution of foldTokenContributions(log)) {
          if (fullScan) {
            const bucket = dayStart(contribution.time)
            if (bucket < earliest || bucket > today) continue
            const tokens = days.get(bucket) || zeroTokens()
            addDelta(tokens, contribution.delta)
            if (!days.has(bucket)) days.set(bucket, tokens)
          } else if (contribution.time >= today && contribution.time < tomorrow) {
            addDelta(days.get(today), contribution.delta)
          }
        }
        scanned += 1
      } catch {
        failed += 1
      }
    }

    const summary = summarizeDays(
      Object.fromEntries([...days].map(([time, tokens]) => [dayKey(time), tokens])),
      now,
      timeZone,
    )
    summary.coverage = { total: records.length, scanned, failed, partial: failed > 0 }
    if (failed === 0) {
      const stored = {}
      for (const [time, tokens] of days) {
        if (time >= earliest && time <= today) stored[dayKey(time)] = tokens
      }
      this.cache = { version: USAGE_CACHE_VERSION, timeZone, dayKey: todayKey, days: stored }
      try {
        await this.save(this.getCache())
      } catch (error) {
        this.logger?.warn?.('[dsh-pushme] could not persist usage cache:', error?.message || error)
      }
    }
    return summary
  }
}

export function buildUsageSummaryMessage(summary, format = 'text') {
  if (!NOTIFICATION_TYPES.includes(format)) throw new RangeError(`Unknown notification format: ${format}`)
  const periods = Array.isArray(summary?.periods) ? summary.periods : []
  const when = new Date(summary?.computedAt)
  const stamp = Number.isFinite(when.getTime()) ? when.toLocaleString('zh-CN', { hour12: false }) : '未知'
  const lines = periods.map(period => {
    const tokens = period.tokens || zeroTokens()
    const details = `未缓存输入 ${formatTokens(tokens.uncachedInput)} · 缓存读取 ${formatTokens(tokens.cacheRead)} · 缓存写入 ${formatTokens(tokens.cacheWrite)} · 输出 ${formatTokens(tokens.output)}`
    return format === 'markdown'
      ? `- **${period.label}**：${formatTokens(tokens.total)}（${details}）`
      : `${period.label}：${formatTokens(tokens.total)}（${details}）`
  })
  const note = '口径：DSH 全部会话的提供方上报用量，四项之和为总量；不计继承历史。流式样本替换只计差额，重试后的新样本全额累加，均按产生差额的事件时间归属；跨午夜的替换可能分属两天。'
  const zone = `统计时间：${stamp}${summary?.timeZone ? `（${summary.timeZone}）` : ''}`
  const coverage = summary?.coverage
  const coverageLine = coverage
    ? `覆盖：已读取 ${formatInt(coverage.scanned)} / ${formatInt(coverage.total)} 个会话${coverage.partial ? `，${formatInt(coverage.failed)} 个读取失败（结果不完整）` : ''}。`
    : null
  const content = format === 'markdown'
    ? ['**DeepSeek Harness · Token 消耗汇总**', '', ...lines, '', zone, ...(coverageLine ? [coverageLine] : []), '', `> ${note}`].join('\n')
    : ['DeepSeek Harness · Token 消耗汇总', ...lines, '', zone, ...(coverageLine ? [coverageLine] : []), note].join('\n')
  return { title: USAGE_SUMMARY_TITLE, content, type: format }
}

/**
 * One point for the open day. PushMe's chart data message is keyed by title
 * and merges non-empty labels on the client: sending the same date replaces
 * that bar, while a new date appends one and retains the latest N dates.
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
  // Keep the bar label short for the PushMe chart axis. The same local day
  // reuses DD to update its bar; the next local day gets a new DD label.
  const label = String(when.getDate()).padStart(2, '0')
  return {
    title: USAGE_TODAY_CHART_TITLE,
    // The chart parser accepts numbers only: express the bar in millions, without "M".
    content: `bar|${USAGE_TODAY_CHART_POINTS}::${tokenMillions(total)}|${label}`,
    type: 'chart',
  }
}
