import { DATA_CHART_TYPES, DATA_FORMATS, NOTIFICATION_TYPES } from './config.js'

export const TOKEN_TITLE = 'DSH Token 消耗'
export const BALANCE_TITLE = 'DSH 官方余额'

const STATUS_LABELS = {
  approval: '需要确认',
  question: '等待回答',
  started: '任务开始',
  completed: '任务完成',
  failed: '任务失败',
  aborted: '任务中止',
  blocked: '任务受阻',
  maxTokens: '输出达到上限',
  toolFailed: '工具执行失败',
}

const NOTIFICATION_META = {
  approval: { title: '[w] DSH 需要确认' },
  question: { title: '[w] DSH 等待你的回答' },
  started: { title: '[i] DSH 任务开始' },
  completed: { title: '[s] DSH 任务完成' },
  failed: { title: '[f] DSH 任务失败' },
  aborted: { title: '[i] DSH 任务已中止' },
  blocked: { title: '[w] DSH 任务受阻' },
  maxTokens: { title: '[w] DSH 输出达到上限' },
  toolFailed: { title: '[f] DSH 工具执行失败' },
}

const ABORT_REASONS = {
  user: '用户取消',
  parent: '父任务取消',
  hook: '钩子中止',
  disposed: '运行时释放',
  legacy: '历史中止记录',
}

/** Collapse untrusted event details to a single bounded plain-text line. */
export function cleanDetail(value, max = 500) {
  const text = String(value ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

export function shortSession(id) {
  const text = cleanDetail(id, 128)
  return text.length > 12 ? text.slice(0, 8) : text
}

function notificationFields(kind, detail) {
  const session = cleanDetail(detail.sessionTitle, 80) || shortSession(detail.sessionId)
  switch (kind) {
    case 'approval':
      return [
        ['工具', cleanDetail(detail.tool, 100) || '未知工具'],
        ...(detail.reason ? [['原因', cleanDetail(detail.reason)]] : []),
        ...(session ? [['会话', session]] : []),
        ['操作', '请回到 DeepSeek Harness 确认后继续。'],
      ]
    case 'question':
      return [
        ['说明', 'Agent 正在等待你的回答，请回到 DeepSeek Harness 处理。'],
        ...(session ? [['会话', session]] : []),
      ]
    case 'started':
      return [
        ['说明', '新一轮任务已开始。'],
        ...(session ? [['会话', session]] : []),
      ]
    case 'completed':
      return [
        ['说明', '本轮任务已完成。'],
        ...(session ? [['会话', session]] : []),
      ]
    case 'failed':
      return [
        ['说明', '本轮任务执行失败。'],
        ...(detail.error ? [['错误', cleanDetail(detail.error)]] : []),
        ...(session ? [['会话', session]] : []),
      ]
    case 'aborted':
      return [
        ['说明', '本轮任务已中止。'],
        ['原因', ABORT_REASONS[detail.reason] || '其他原因'],
        ...(session ? [['会话', session]] : []),
      ]
    case 'blocked':
      return [
        ['说明', '任务暂时受阻，需要处理。'],
        ...(session ? [['会话', session]] : []),
      ]
    case 'maxTokens':
      return [
        ['说明', '模型输出达到上限，任务可能需要继续。'],
        ...(session ? [['会话', session]] : []),
      ]
    case 'toolFailed':
      return [
        ['工具', cleanDetail(detail.tool, 100) || '未知工具'],
        ['说明', '工具执行失败。'],
        ...(detail.error ? [['错误', cleanDetail(detail.error)]] : []),
        ...(session ? [['会话', session]] : []),
      ]
    default:
      throw new RangeError(`Unknown notification kind: ${kind}`)
  }
}

/**
 * Build a PushMe notification (text or markdown). Only the bounded fields
 * explicitly listed here are used; message bodies and tool arguments never
 * enter this function from the engine.
 */
export function buildNotification(kind, detail = {}, format = 'text') {
  const meta = NOTIFICATION_META[kind]
  if (!meta) throw new RangeError(`Unknown notification kind: ${kind}`)
  if (!NOTIFICATION_TYPES.includes(format)) throw new RangeError(`Unknown notification format: ${format}`)
  const fields = notificationFields(kind, detail)
  const label = STATUS_LABELS[kind]
  const content = format === 'markdown'
    ? [`**DeepSeek Harness**`, ``, `- **状态**：${label}`, ...fields.map(([key, value]) => `- **${key}**：${value}`)].join('\n')
    : [`DeepSeek Harness`, `状态：${label}`, ...fields.map(([key, value]) => `${key}：${value}`)].join('\n')
  return { title: meta.title, content, type: format }
}

export function formatInt(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '0'
  const rounded = Math.round(number)
  return String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

export const TOKENS_PER_MILLION = 1_000_000

/** Numeric value in millions for machine-readable PushMe fields, without a suffix. */
export function tokenMillions(value) {
  return Number(value) / TOKENS_PER_MILLION
}

/**
 * Human-readable Token counts in millions. Values from one million upward
 * round to at most two decimals; smaller values keep up to six so one reported
 * Token is never rounded out of the settings page or a text summary.
 */
export function formatTokens(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '0'
  const rounded = Math.round(number)
  const abs = Math.abs(rounded)
  let whole
  let fraction
  if (abs < TOKENS_PER_MILLION) {
    whole = '0'
    fraction = String(abs % TOKENS_PER_MILLION).padStart(6, '0').replace(/0+$/, '')
  } else {
    // Round half-up to 0.01M using integer Token units to avoid binary float drift.
    const hundredths = Math.floor((abs + 5_000) / 10_000)
    whole = String(Math.floor(hundredths / 100))
    fraction = String(hundredths % 100).padStart(2, '0').replace(/0+$/, '')
  }
  whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${rounded < 0 ? '-' : ''}${whole}${fraction ? `.${fraction}` : ''}M`
}

function formatLocalTime(value) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return '未知'
  try {
    return date.toLocaleString('zh-CN', { hour12: false })
  } catch {
    return date.toISOString().replace('T', ' ').slice(0, 19)
  }
}

export function currencySymbol(currency) {
  if (currency === 'CNY') return '¥'
  if (currency === 'USD') return '$'
  return `${currency || '?'} `
}

function roundMoney(amount) {
  const text = String(amount ?? '').trim()
  if (!/^-?\d+(?:\.\d+)?$/.test(text)) return text
  const negative = text.startsWith('-')
  const unsigned = negative ? text.slice(1) : text
  const [whole, fraction = ''] = unsigned.split('.')
  let cents = BigInt(whole) * 100n + BigInt((fraction + '00').slice(0, 2))
  // Display balances to cents using decimal half-up rounding; snapshots keep
  // their full precision for change detection and charts.
  if ((fraction[2] || '0') >= '5') cents += 1n
  const digits = cents.toString().padStart(3, '0')
  return `${negative && cents !== 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`
}

export function formatMoney(currency, amount) {
  return `${currencySymbol(currency)}${roundMoney(amount)}`
}

/** Decimal addition for server-provided wallet strings; never round via float. */
export function addDecimals(values) {
  const valid = values.filter(value => typeof value === 'string' && /^-?\d+(?:\.\d+)?$/.test(value.trim()))
  if (!valid.length) return '0.00'
  // Always show at least cents, even when the wallet returns an integer string.
  const scale = Math.max(2, ...valid.map(value => (value.trim().split('.')[1] || '').length))
  let sum = 0n
  for (const value of valid) {
    const [whole, fraction = ''] = value.trim().split('.')
    sum += BigInt(whole + fraction.padEnd(scale, '0'))
  }
  const negative = sum < 0n
  const digits = (negative ? -sum : sum).toString().padStart(scale + 1, '0')
  const result = scale ? `${digits.slice(0, -scale)}.${digits.slice(-scale)}` : digits
  return `${negative ? '-' : ''}${result}`
}

function assertFormat(format) {
  if (!DATA_FORMATS.includes(format)) throw new RangeError(`Unknown data format: ${format}`)
}

function assertPoints(points) {
  if (!Number.isInteger(points) || points < 2 || points > 60) throw new RangeError('points must be an integer from 2 to 60')
}

function assertChartType(source, chartType) {
  if (!DATA_CHART_TYPES[source].includes(chartType)) {
    throw new RangeError(`chartType for ${source} must be one of ${DATA_CHART_TYPES[source].join(', ')}`)
  }
}

/** PushMe collapses CommonMark soft breaks, so force one display line per value. */
function markdownQuote(lines) {
  return lines.map((line, index) => index === lines.length - 1 ? `> ${line}` : `> ${line}  `).join('\n')
}

/** The most recent successful values, always ending with the current snapshot. */
function seriesFor(current, history, points) {
  const values = []
  for (const entry of Array.isArray(history) ? history : []) {
    const value = typeof entry === 'number' ? entry : entry?.value
    if (Number.isFinite(value)) values.push(value)
  }
  if (!values.length || values[values.length - 1] !== current) values.push(current)
  return values.slice(-points)
}

function echartsOption({ title, subtitle, values, color, chartType = 'line' }) {
  const bar = chartType === 'bar'
  return {
    backgroundColor: '#111827',
    animation: false,
    title: {
      text: title,
      subtext: subtitle,
      left: 16,
      top: 10,
      textStyle: { color: '#f8fafc', fontSize: 15, fontWeight: 600 },
      subtextStyle: { color: '#cbd5e1', fontSize: 12 },
    },
    tooltip: { trigger: 'axis' },
    grid: { left: 22, right: 18, top: 68, bottom: 18, containLabel: false },
    xAxis: { type: 'category', show: false, boundaryGap: bar, data: values.map((_, index) => String(index + 1)) },
    yAxis: { type: 'value', show: false, scale: true },
    series: [bar ? {
      name: title,
      type: 'bar',
      data: values,
      barMaxWidth: 36,
      itemStyle: { color, borderRadius: [5, 5, 0, 0] },
    } : {
      name: title,
      type: 'line',
      data: values,
      smooth: true,
      symbol: 'none',
      lineStyle: { color, width: 2 },
      areaStyle: { color, opacity: 0.16 },
    }],
  }
}

/** Shared ECharts card for today's token breakdown and legacy ECharts data. */
export function echartsBreakdownOption({
  title, subtitle, categories, values, color, chartType = 'bar',
}) {
  if (chartType === 'pie') {
    return {
      backgroundColor: '#111827',
      animation: false,
      title: {
        text: title,
        subtext: subtitle,
        left: 16,
        top: 10,
        textStyle: { color: '#f8fafc', fontSize: 15, fontWeight: 600 },
        subtextStyle: { color: '#cbd5e1', fontSize: 12 },
      },
      tooltip: { trigger: 'item' },
      series: [{
        name: title,
        type: 'pie',
        radius: ['42%', '68%'],
        center: ['50%', '62%'],
        avoidLabelOverlap: true,
        itemStyle: { borderColor: '#111827', borderWidth: 2 },
        label: { color: '#cbd5e1', formatter: '{b}' },
        labelLine: { length: 8, length2: 6 },
        data: categories.map((name, index) => ({ name, value: values[index] })),
      }],
    }
  }
  const bar = chartType === 'bar'
  return {
    backgroundColor: '#111827',
    animation: false,
    title: {
      text: title,
      subtext: subtitle,
      left: 16,
      top: 10,
      textStyle: { color: '#f8fafc', fontSize: 15, fontWeight: 600 },
      subtextStyle: { color: '#cbd5e1', fontSize: 12 },
    },
    tooltip: { trigger: 'axis' },
    grid: { left: 18, right: 18, top: 72, bottom: 16, containLabel: true },
    xAxis: {
      type: 'category',
      data: categories,
      axisLine: { lineStyle: { color: '#475569' } },
      axisTick: { show: false },
      axisLabel: { color: '#cbd5e1' },
    },
    yAxis: { type: 'value', show: false },
    series: [bar ? {
      name: title,
      type: 'bar',
      data: values,
      barMaxWidth: 48,
      itemStyle: { color, borderRadius: [6, 6, 0, 0] },
    } : {
      name: title,
      type: 'line',
      data: values,
      smooth: true,
      symbol: 'circle',
      symbolSize: 6,
      lineStyle: { color, width: 2 },
      itemStyle: { color },
      areaStyle: { color, opacity: 0.16 },
    }],
  }
}

function escapeXml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]))
}

function sparklinePoints(values, left, right, top, bottom) {
  if (!values.length) return ''
  if (values.length === 1) return `${((left + right) / 2).toFixed(1)},${((top + bottom) / 2).toFixed(1)}`
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  return values.map((value, index) => {
    const x = left + ((right - left) * index) / (values.length - 1)
    const y = bottom - ((value - min) / span) * (bottom - top)
    return `${x.toFixed(1)},${y.toFixed(1)}`
  }).join(' ')
}

export function svgCard({ title, value, subtitle, values = [], color }) {
  // Draw at 1080x528 so PushMe's SVG raster is sharp on high-density phone
  // screens. All dimensions are three times the original vector card.
  const size = value.length <= 13 ? 96 : value.length <= 19 ? 75 : 57
  // Keep the sparkline above the timestamp row: its 9px stroke needs clear
  // vertical space from both the subtitle glyphs and the footer.
  const points = sparklinePoints(values, 672, 1026, 114, 258)
  const dots = values.length === 1 ? `<circle cx="849" cy="186" r="9" fill="${color}"/>` : ''
  return [
    '<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="528" viewBox="0 0 1080 528">',
    '<rect width="1080" height="528" rx="54" fill="#111827"/>',
    `<rect x="60" y="66" width="12" height="48" rx="6" fill="${color}"/>`,
    `<text x="96" y="105" fill="#cbd5e1" font-family="system-ui, -apple-system, sans-serif" font-size="42">${escapeXml(title)}</text>`,
    `<text x="60" y="234" fill="#f8fafc" font-family="system-ui, -apple-system, sans-serif" font-size="${size}" font-weight="700">${escapeXml(value)}</text>`,
    `<text x="60" y="354" fill="#94a3b8" font-family="system-ui, -apple-system, sans-serif" font-size="36">${escapeXml(subtitle)}</text>`,
    points ? `<polyline points="${points}" fill="none" stroke="${color}" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>` : '',
    dots,
    `<text x="60" y="456" fill="#64748b" font-family="system-ui, -apple-system, sans-serif" font-size="33">DeepSeek Harness · PushMe</text>`,
    '</svg>',
  ].join('')
}

/** Missing, null and blank totals are not valid zero balances. */
function numericTotal(snapshot) {
  const value = snapshot?.total
  if (typeof value !== 'number' && typeof value !== 'string') return NaN
  if (typeof value === 'string' && !value.trim()) return NaN
  return Number(value)
}

function tokenSeries(snapshot, history, points) {
  const current = numericTotal(snapshot)
  if (!Number.isFinite(current)) throw new RangeError('token snapshot has no numeric total')
  return seriesFor(current, history, points)
}

function balanceSeries(snapshot, history, points) {
  const current = numericTotal(snapshot)
  if (!Number.isFinite(current)) throw new RangeError('balance snapshot has no numeric total')
  return seriesFor(current, history, points)
}

function nonNegativeNumber(value) {
  const number = Number(value)
  return Number.isFinite(number) && number >= 0 ? number : 0
}

function pieContent(pairs) {
  return `pie|${pairs.length}::${pairs.map(([label, value]) => `${value}|${label}`).join(',')}`
}

export function buildTokenMessage(format, snapshot, history = [], points = 10, chartType = 'line') {
  assertFormat(format)
  assertPoints(points)
  assertChartType('tokens', chartType)
  if (!Number.isFinite(numericTotal(snapshot))) throw new RangeError('token snapshot has no numeric total')
  const values = tokenSeries(snapshot, history, points)
  const total = numericTotal(snapshot)
  const millions = values.map(tokenMillions)
  const accent = '#38bdf8'
  const breakdown = [
    ['未缓存输入', nonNegativeNumber(snapshot.uncachedInput)],
    ['输出', nonNegativeNumber(snapshot.output)],
    ['缓存读', nonNegativeNumber(snapshot.cacheRead)],
    ['缓存写', nonNegativeNumber(snapshot.cacheWrite)],
  ]
  let content
  if (format === 'data') {
    // PushMe's numeric data messages have no unit field: send a bare number in M.
    content = String(tokenMillions(total))
  } else if (format === 'markdata') {
    content = markdownQuote([
      `**累计 Token**：${formatTokens(total)}`,
      `未缓存输入：${formatTokens(snapshot.uncachedInput)}`,
      `输出：${formatTokens(snapshot.output)}`,
      `缓存读取：${formatTokens(snapshot.cacheRead)}`,
      `缓存写入：${formatTokens(snapshot.cacheWrite)}`,
      ...(snapshot.sessionId ? [`会话：${shortSession(snapshot.sessionId)}`] : []),
      `最近更新：${formatLocalTime(snapshot.updatedAt)}`,
    ])
  } else if (format === 'chart') {
    // chart values must remain bare numbers; a suffix would be parsed as zero.
    content = chartType === 'pie'
      ? pieContent(breakdown)
      : `${chartType}|${points}::${millions.join(',')}`
  } else if (format === 'echarts') {
    content = chartType === 'pie'
      ? JSON.stringify(echartsBreakdownOption({
        title: 'Token 消耗',
        subtitle: `累计 ${formatTokens(total)}`,
        categories: breakdown.map(([label]) => label),
        values: breakdown.map(([, value]) => value),
        color: accent,
        chartType,
      }))
      : JSON.stringify(echartsOption({
        title: 'Token 消耗',
        subtitle: `累计 ${formatTokens(total)}`,
        values: millions,
        color: accent,
        chartType,
      }))
  } else {
    content = svgCard({
      title: 'DSH Token 消耗',
      value: formatTokens(total),
      subtitle: `最近 ${values.length} 次成功更新 · ${formatLocalTime(snapshot.updatedAt)}`,
      values,
      color: accent,
    })
  }
  return { title: TOKEN_TITLE, content, type: format }
}

export function buildBalanceMessage(format, snapshot, history = [], points = 10, chartType = 'line') {
  assertFormat(format)
  assertPoints(points)
  assertChartType('balance', chartType)
  if (!Number.isFinite(numericTotal(snapshot))) throw new RangeError('balance snapshot has no numeric total')
  const values = balanceSeries(snapshot, history, points)
  const total = numericTotal(snapshot)
  const money = formatMoney(snapshot.currency, snapshot.total)
  const accent = '#34d399'
  const breakdown = [
    ['充值余额', nonNegativeNumber(snapshot.toppedUp)],
    ['赠金余额', nonNegativeNumber(snapshot.bonus)],
  ]
  let content
  if (format === 'data') {
    content = String(total)
  } else if (format === 'markdata') {
    content = markdownQuote([
      `**可用余额**：${money}`,
      `充值余额：${formatMoney(snapshot.currency, snapshot.toppedUp)}`,
      `赠金余额：${formatMoney(snapshot.currency, snapshot.bonus)}`,
      `币种：${snapshot.currency}`,
      `来源：DeepSeek Harness 官方账户钱包`,
    ])
  } else if (format === 'chart') {
    content = chartType === 'pie'
      ? pieContent(breakdown)
      : `${chartType}|${points}::${values.join(',')}`
  } else if (format === 'echarts') {
    content = chartType === 'pie'
      ? JSON.stringify(echartsBreakdownOption({
        title: 'DSH 官方余额',
        subtitle: `可用 ${money}`,
        categories: breakdown.map(([label]) => label),
        values: breakdown.map(([, value]) => value),
        color: accent,
        chartType,
      }))
      : JSON.stringify(echartsOption({
        title: 'DSH 官方余额',
        subtitle: `可用 ${money}`,
        values,
        color: accent,
        chartType,
      }))
  } else {
    content = svgCard({
      title: 'DSH 官方余额',
      value: money,
      subtitle: `${snapshot.currency} · 充值 ${formatMoney(snapshot.currency, snapshot.toppedUp)} · 赠金 ${formatMoney(snapshot.currency, snapshot.bonus)}`,
      values,
      color: accent,
    })
  }
  return { title: BALANCE_TITLE, content, type: format }
}

export { NOTIFICATION_META }
