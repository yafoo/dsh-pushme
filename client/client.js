/* PushMe settings page for DeepSeek Harness.
 *
 * A small hand-written web bundle: no build step and no dependencies beyond
 * the platform's React seed. The host half lives in ../lib/index.js.
 */
window.__ModuleLoader__.load({
  id: 'dsh-pushme',
  factory: (require) => {
    const React = require('react')
    const h = React.createElement
    const API = '/pushme/api'

    const C = {
      text: 'var(--dsw-alias-label-primary, #1f2328)',
      muted: 'var(--dsw-alias-label-secondary, #667085)',
      faint: 'var(--dsw-alias-label-tertiary, #98a2b3)',
      border: 'var(--dsw-alias-border-l2, rgba(127,127,127,.24))',
      card: 'var(--dsw-alias-settings-card-fill, rgba(127,127,127,.06))',
      stroke: 'var(--dsw-alias-settings-card-stroke, rgba(127,127,127,.20))',
      hover: 'var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.12))',
      input: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08))',
      error: 'var(--dsw-alias-state-error-primary, #d92d20)',
      ok: 'var(--dsw-alias-state-success-primary, #079455)',
      accent: '#4d6bfe',
      warn: '#d97706',
    }

    const S = {
      root: {
        width: '100%', maxWidth: 920, margin: '0 auto', paddingBottom: 28,
        display: 'flex', flexDirection: 'column', gap: 14, boxSizing: 'border-box',
        color: C.text, fontSize: 13, lineHeight: 1.55,
      },
      header: { display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', padding: '2px 2px 4px' },
      headerText: { flex: '1 1 280px', minWidth: 0 },
      title: { margin: 0, fontSize: 19, lineHeight: 1.35, fontWeight: 650, color: C.text },
      subtitle: { margin: '4px 0 0', fontSize: 12, color: C.muted },
      card: {
        display: 'flex', flexDirection: 'column', gap: 12, padding: '16px 18px',
        border: `1px solid ${C.stroke}`, borderRadius: 12, background: C.card, boxSizing: 'border-box',
      },
      cardHead: { display: 'flex', alignItems: 'flex-start', gap: 10, flexWrap: 'wrap' },
      cardHeadText: { flex: '1 1 240px', minWidth: 0 },
      cardTitle: { fontSize: 15, lineHeight: 1.4, fontWeight: 650, color: C.text },
      cardDesc: { marginTop: 3, fontSize: 12, color: C.muted },
      actions: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
      spacer: { flex: 1 },
      field: { display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 },
      fieldLabel: { fontSize: 12, fontWeight: 600, color: C.text },
      fieldRow: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
      helper: { margin: 0, fontSize: 11.5, lineHeight: 1.55, color: C.muted },
      input: {
        width: '100%', minWidth: 0, height: 34, padding: '6px 10px', boxSizing: 'border-box',
        border: `1px solid ${C.border}`, borderRadius: 8, background: C.input,
        color: C.text, fontSize: 13, fontFamily: 'inherit',
      },
      select: {
        width: '100%', minWidth: 0, height: 34, padding: '5px 8px', boxSizing: 'border-box',
        border: `1px solid ${C.border}`, borderRadius: 8, background: C.input,
        color: C.text, fontSize: 13, fontFamily: 'inherit',
      },
      btn: {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
        minHeight: 32, padding: '6px 12px', border: `1px solid ${C.border}`, borderRadius: 8,
        background: 'transparent', color: C.text, fontSize: 12.5, fontWeight: 550,
        fontFamily: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap',
      },
      btnPrimary: {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6,
        minHeight: 32, padding: '6px 14px', border: `1px solid ${C.accent}`, borderRadius: 8,
        background: C.accent, color: '#fff', fontSize: 12.5, fontWeight: 600,
        fontFamily: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap',
      },
      btnDanger: {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        minHeight: 26, padding: '3px 8px', border: `1px solid ${C.error}`, borderRadius: 7,
        background: 'transparent', color: C.error, fontSize: 11.5, fontFamily: 'inherit',
        cursor: 'pointer', whiteSpace: 'nowrap',
      },
      btnSmall: {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        minHeight: 26, padding: '3px 9px', border: `1px solid ${C.border}`, borderRadius: 7,
        background: 'transparent', color: C.text, fontSize: 11.5, fontFamily: 'inherit',
        cursor: 'pointer', whiteSpace: 'nowrap',
      },
      badge: {
        display: 'inline-flex', alignItems: 'center', gap: 5, padding: '2px 9px',
        borderRadius: 999, border: '1px solid currentColor', fontSize: 11, fontWeight: 600,
        whiteSpace: 'nowrap',
      },
      toneOk: { color: C.ok },
      toneWarn: { color: C.warn },
      toneMuted: { color: C.muted },
      toneError: { color: C.error },
      notice: {
        display: 'flex', alignItems: 'flex-start', gap: 8, padding: '9px 11px',
        borderRadius: 9, border: '1px solid currentColor', fontSize: 12,
      },
      noticeOk: { color: C.ok, background: 'rgba(7,148,85,.06)' },
      noticeError: { color: C.error, background: 'rgba(217,45,32,.06)' },
      noticeInfo: { color: C.accent, background: 'rgba(77,107,254,.07)' },
      noticeWarn: { color: C.warn, background: 'rgba(217,119,6,.07)' },
      noticeText: { flex: 1, minWidth: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' },
      dirty: { fontSize: 11.5, color: C.warn },
      checkItem: {
        display: 'flex', alignItems: 'flex-start', gap: 9, padding: '9px 11px',
        border: `1px solid ${C.border}`, borderRadius: 9, cursor: 'pointer', minWidth: 0,
      },
      checkbox: { width: 15, height: 15, margin: '3px 0 0', flex: '0 0 auto', accentColor: C.accent, cursor: 'pointer' },
      checkText: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 },
      checkLabel: { fontSize: 12.5, fontWeight: 600, color: C.text },
      checkDesc: { fontSize: 11.5, lineHeight: 1.45, color: C.muted },
      checkGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: 8 },
      dataGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 12 },
      dataBox: {
        display: 'flex', flexDirection: 'column', gap: 10, padding: '12px 13px',
        border: `1px solid ${C.border}`, borderRadius: 10, minWidth: 0, boxSizing: 'border-box',
      },
      dataHead: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
      dataTitle: { flex: '1 1 auto', fontSize: 13.5, fontWeight: 650 },
      twoCols: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 9 },
      dim: { opacity: 0.55 },
      code: { fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', fontSize: 11 },
      statusGrid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(270px, 1fr))', gap: 10 },
      statusBox: {
        display: 'flex', flexDirection: 'column', gap: 8, padding: '12px 13px',
        border: `1px solid ${C.border}`, borderRadius: 10, minWidth: 0, boxSizing: 'border-box',
      },
      statusHead: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
      statusTitle: { flex: '1 1 auto', fontSize: 13, fontWeight: 650 },
      bigNumber: { fontSize: 23, lineHeight: 1.2, fontWeight: 700, letterSpacing: '-.02em', overflowWrap: 'anywhere' },
      numberUnit: { marginLeft: 6, fontSize: 11.5, fontWeight: 500, color: C.muted },
      miniGrid: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '5px 10px' },
      miniLabel: { fontSize: 11, color: C.muted },
      miniValue: { fontSize: 12, fontWeight: 550, overflowWrap: 'anywhere' },
      errorText: { fontSize: 11.5, color: C.error, overflowWrap: 'anywhere' },
      sendList: { display: 'flex', flexDirection: 'column', gap: 0, border: `1px solid ${C.border}`, borderRadius: 10, overflow: 'hidden' },
      sendRow: { display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 11px', minWidth: 0 },
      sendBody: { flex: 1, minWidth: 0 },
      sendTitle: { fontSize: 12, fontWeight: 550, overflowWrap: 'anywhere' },
      sendMeta: { fontSize: 11, color: C.muted },
      dot: { width: 7, height: 7, borderRadius: '50%', marginTop: 6, flex: '0 0 auto' },
      footerNote: { padding: '0 2px', fontSize: 11.5, color: C.faint },
      saveBar: {
        position: 'sticky', bottom: 0, zIndex: 20, boxSizing: 'border-box',
        display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap',
        padding: '10px 12px', border: `1px solid ${C.stroke}`, borderRadius: 12,
        background: 'var(--dsw-alias-bg-layer-1, Canvas)',
        boxShadow: '0 -4px 16px rgba(0, 0, 0, .08)',
      },
    }

    const NOTIFY_OPTIONS = [
      { key: 'approval', label: '需要确认 / 授权', desc: '工具或插件（包括电脑操作）需要你确认、授权时。' },
      { key: 'question', label: '需要回答', desc: '代理通过提问工具向你询问时。' },
      { key: 'started', label: '开始处理', desc: '新一轮代理处理开始时。' },
      { key: 'completed', label: '任务完成', desc: '一轮处理正常结束时。' },
      { key: 'failed', label: '任务失败', desc: '一轮处理因错误结束时。' },
      { key: 'aborted', label: '任务中止', desc: '一轮处理被中止时。' },
      { key: 'blocked', label: '任务受阻', desc: '一轮处理被阻塞、需要处理阻碍时。' },
      { key: 'maxTokens', label: '达到输出上限', desc: '一轮回复因达到 max tokens 上限而结束。' },
      { key: 'toolFailed', label: '工具执行失败', desc: '某个工具返回错误时；可能比较频繁。' },
    ]

    const DATA_FORMATS = [
      { value: 'data', label: '纯数据（data）' },
      { value: 'markdata', label: 'Markdown 数据（markdata）' },
      { value: 'chart', label: '折线图（chart）' },
      { value: 'echarts', label: 'ECharts 图表（echarts）' },
      { value: 'svg', label: 'SVG 卡片（svg）' },
    ]

    const POINT_FORMATS = new Set(['chart', 'echarts', 'svg'])
    const SEND_LABELS = {
      test: '测试通知', tokens: 'Token 数据', balance: '余额数据', usageSummary: '手动 Token 汇总',
      usageChart: '手动今日 Token 图表', usageSummaryAuto: '自动 Token 汇总',
      usageChartAuto: '自动今日 Token 图表', custom: '自定义消息',
    }
    const BALANCE_STATUS = {
      idle: { label: '尚未查询', tone: 'muted' },
      ok: { label: '余额可用', tone: 'ok' },
      signedOut: { label: '未登录官方账户', tone: 'warn' },
      unavailable: { label: '当前 DSH 不提供余额服务', tone: 'warn' },
      failed: { label: '查询失败', tone: 'error' },
      empty: { label: '未返回钱包', tone: 'warn' },
    }

    function errorText(error) {
      if (error === null || error === undefined) return '未知错误'
      if (typeof error === 'object' && error.message !== undefined) return String(error.message)
      return String(error)
    }

    async function api(path, body) {
      const options = body === undefined
        ? { method: 'GET', headers: { Accept: 'application/json' }, credentials: 'same-origin' }
        : {
            method: 'POST',
            headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-Pushme-API': '1' },
            credentials: 'same-origin',
            body: JSON.stringify(body),
          }
      const response = await fetch(API + path, options)
      const text = await response.text()
      let data = null
      try {
        data = text ? JSON.parse(text) : null
      } catch {
        data = null
      }
      if (!response.ok) throw new Error((data && data.error) || ('HTTP ' + response.status))
      if (data === null) throw new Error('服务返回了无法识别的响应。')
      return data
    }

    function timeText(ms) {
      if (!ms) return '—'
      const date = new Date(ms)
      return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('zh-CN', { hour12: false })
    }

    function formatInt(value) {
      const number = Number(value)
      return Number.isFinite(number) ? number.toLocaleString('zh-CN', { maximumFractionDigits: 0 }) : '—'
    }

    function formatTokens(value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '—'
      const rounded = Math.round(number)
      const abs = Math.abs(rounded)
      let whole
      let fraction
      if (abs < 1_000_000) {
        whole = '0'
        fraction = String(abs % 1_000_000).padStart(6, '0').replace(/0+$/, '')
      } else {
        const hundredths = Math.floor((abs + 5_000) / 10_000)
        whole = String(Math.floor(hundredths / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
        fraction = String(hundredths % 100).padStart(2, '0').replace(/0+$/, '')
      }
      return (rounded < 0 ? '-' : '') + whole + (fraction ? '.' + fraction : '') + 'M'
    }

    function formatMoney(currency, value) {
      const number = Number(value)
      if (!Number.isFinite(number)) return '—'
      try {
        return new Intl.NumberFormat('zh-CN', { style: 'currency', currency }).format(number)
      } catch {
        return String(currency || '') + ' ' + number.toLocaleString('zh-CN', { maximumFractionDigits: 8 })
      }
    }

    function toDraft(config) {
      return {
        enabled: config.enabled,
        pushKey: '',
        clearKey: false,
        keySet: config.pushKeySet,
        endpoint: config.endpoint,
        group: config.group ?? 'DSH',
        notificationType: config.notificationType,
        notifications: { ...config.notifications },
        data: {
          tokens: { ...config.data.tokens, intervalSec: String(config.data.tokens.intervalSec), points: String(config.data.tokens.points) },
          balance: { ...config.data.balance, intervalSec: String(config.data.balance.intervalSec), points: String(config.data.balance.points) },
          summary: { ...config.data.summary, intervalSec: String(config.data.summary.intervalSec) },
        },
      }
    }

    function readInteger(raw, label, min, max) {
      const text = String(raw).trim()
      if (!/^\d+$/.test(text)) throw new Error(label + '必须是整数。')
      const value = Number(text)
      if (!Number.isInteger(value) || value < min || value > max) throw new Error(label + '必须在 ' + min + ' 到 ' + max + ' 之间。')
      return value
    }

    function buildPatch(draft) {
      const data = {}
      for (const [source, label, minInterval] of [['tokens', 'Token', 10], ['balance', '余额', 30]]) {
        const item = draft.data[source]
        data[source] = {
          enabled: Boolean(item.enabled),
          format: item.format,
          intervalSec: readInteger(item.intervalSec, label + '数据间隔（秒）', minInterval, 3600),
          points: readInteger(item.points, label + '数据趋势点数', 2, 60),
        }
      }
      data.summary = {
        enabled: Boolean(draft.data.summary.enabled),
        intervalSec: readInteger(draft.data.summary.intervalSec, '自动汇总检查间隔（秒）', 60, 86400),
      }
      const patch = {
        enabled: Boolean(draft.enabled),
        endpoint: draft.endpoint,
        group: draft.group,
        notificationType: draft.notificationType,
        notifications: {},
        data,
      }
      for (const option of NOTIFY_OPTIONS) patch.notifications[option.key] = Boolean(draft.notifications[option.key])
      if (draft.clearKey) patch.clearKey = true
      else if (draft.pushKey.trim()) patch.pushKey = draft.pushKey.trim()
      return patch
    }

    function Checkbox(props) {
      const boxed = props.boxed !== false
      return h('label', { style: boxed ? S.checkItem : { display: 'flex', alignItems: 'flex-start', gap: 9, cursor: props.disabled ? 'not-allowed' : 'pointer', minWidth: 0, opacity: props.disabled ? 0.6 : 1 } },
        h('input', {
          type: 'checkbox', checked: Boolean(props.checked), disabled: Boolean(props.disabled),
          onChange: event => props.onChange(event.target.checked), style: S.checkbox,
        }),
        h('span', { style: S.checkText },
          h('span', { style: S.checkLabel }, props.label),
          props.description ? h('span', { style: S.checkDesc }, props.description) : null,
        ),
      )
    }

    function Notice(props) {
      return h('div', { style: { ...S.notice, ...S['notice' + (props.kind || 'Info')] }, role: props.kind === 'Error' ? 'alert' : 'status', 'aria-live': 'polite' },
        h('span', { style: S.noticeText }, props.children),
      )
    }

    function toneStyle(tone) {
      return tone === 'ok' ? S.toneOk : tone === 'error' ? S.toneError : tone === 'warn' ? S.toneWarn : S.toneMuted
    }

    function sendKindLabel(kind) {
      if (SEND_LABELS[kind]) return SEND_LABELS[kind]
      if (typeof kind === 'string' && kind.startsWith('notify:')) {
        const option = NOTIFY_OPTIONS.find(item => item.key === kind.slice(7))
        return '通知 · ' + (option ? option.label : kind.slice(7))
      }
      return kind || '发送'
    }

    function TokenStatus(props) {
      const status = props.status
      const snap = status.snapshot
      return h('div', { style: S.statusBox },
        h('div', { style: S.statusHead },
          h('span', { style: S.statusTitle }, 'Token 消耗'),
          h('span', { style: { ...S.badge, ...(status.enabled ? S.toneOk : S.toneMuted) } }, status.enabled ? '数据推送已开启' : '数据推送已关闭'),
          status.pending ? h('span', { style: { ...S.badge, ...S.toneWarn } }, '等待发送') : null,
        ),
        snap
          ? h(React.Fragment, null,
              h('div', { style: S.bigNumber }, formatTokens(snap.total), h('span', { style: S.numberUnit }, '当前会话累计')),
              h('div', { style: S.miniGrid },
                h('div', null, h('div', { style: S.miniLabel }, '未缓存输入'), h('div', { style: S.miniValue }, formatTokens(snap.uncachedInput))),
                h('div', null, h('div', { style: S.miniLabel }, '输出'), h('div', { style: S.miniValue }, formatTokens(snap.output))),
                h('div', null, h('div', { style: S.miniLabel }, '缓存读取'), h('div', { style: S.miniValue }, formatTokens(snap.cacheRead))),
                h('div', null, h('div', { style: S.miniLabel }, '缓存写入'), h('div', { style: S.miniValue }, formatTokens(snap.cacheWrite))),
              ),
            )
          : h('div', { style: S.helper }, '还没有收到 tokenUsage 更新。开始一个会话并产生用量后会显示在这里。'),
        h('div', { style: S.helper }, '上次成功发送：' + timeText(status.lastSentAt)),
        status.lastError ? h('div', { style: S.errorText }, '最近一次发送失败：' + status.lastError) : null,
      )
    }

    function BalanceStatus(props) {
      const status = props.status
      const snap = status.snapshot
      const meta = BALANCE_STATUS[status.status] || { label: status.status || '未知状态', tone: 'muted' }
      return h('div', { style: S.statusBox },
        h('div', { style: S.statusHead },
          h('span', { style: S.statusTitle }, '官方账户余额'),
          h('span', { style: { ...S.badge, ...toneStyle(meta.tone) } }, meta.label),
          status.enabled ? null : h('span', { style: { ...S.badge, ...S.toneMuted } }, '数据推送已关闭'),
          status.querying ? h('span', { style: { ...S.badge, ...S.toneMuted } }, '查询中…') : null,
        ),
        snap
          ? h(React.Fragment, null,
              h('div', { style: S.bigNumber }, formatMoney(snap.currency, snap.total), h('span', { style: S.numberUnit }, '可用余额')),
              h('div', { style: S.miniGrid },
                h('div', null, h('div', { style: S.miniLabel }, '充值余额'), h('div', { style: S.miniValue }, formatMoney(snap.currency, snap.toppedUp))),
                h('div', null, h('div', { style: S.miniLabel }, '赠金余额'), h('div', { style: S.miniValue }, formatMoney(snap.currency, snap.bonus))),
              ),
            )
          : h('div', { style: S.helper }, '尚未取得余额快照。可点击上方「立即刷新余额」，或等待定时查询。'),
        h('div', { style: S.helper }, '上次查询：' + timeText(status.lastQueryAt) + ' · 上次成功发送：' + timeText(status.lastSentAt)),
        status.lastQueryError ? h('div', { style: S.errorText }, '余额查询：' + status.lastQueryError) : null,
        status.lastError ? h('div', { style: S.errorText }, '最近一次发送失败：' + status.lastError) : null,
        status.usageUrl && /^https?:\/\//i.test(status.usageUrl)
          ? h('a', { href: status.usageUrl, target: '_blank', rel: 'noopener noreferrer', style: { color: C.accent, fontSize: 11.5, alignSelf: 'flex-start' } }, '打开官方用量页面')
          : null,
      )
    }

    function UsageSummary(props) {
      const summary = props.summary
      if (!summary) {
        return h('div', { style: S.helper }, '点击「读取全部会话」可立即查看；开启自动汇总后也会按下方间隔在后台统计，并显示最近一次结果。读取只在本机进行。')
      }
      const coverage = summary.coverage || {}
      return h(React.Fragment, null,
        coverage.partial
          ? h('div', { style: S.errorText }, '有 ' + formatInt(coverage.failed) + ' 个会话读取失败，以下数据不完整，请查看 DSH 日志后重试；不完整的结果不会推送。')
          : null,
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 } },
          (Array.isArray(summary.periods) ? summary.periods : []).map(period => h('div', { key: period.key, style: S.statusBox },
            h('div', { style: { fontSize: 12.5, fontWeight: 650 } }, period.label),
            h('div', { style: S.bigNumber }, formatTokens(period.tokens.total)),
            h('div', { style: S.miniGrid },
              h('div', null, h('div', { style: S.miniLabel }, '未缓存输入'), h('div', { style: S.miniValue }, formatTokens(period.tokens.uncachedInput))),
              h('div', null, h('div', { style: S.miniLabel }, '输出'), h('div', { style: S.miniValue }, formatTokens(period.tokens.output))),
              h('div', null, h('div', { style: S.miniLabel }, '缓存读取'), h('div', { style: S.miniValue }, formatTokens(period.tokens.cacheRead))),
              h('div', null, h('div', { style: S.miniLabel }, '缓存写入'), h('div', { style: S.miniValue }, formatTokens(period.tokens.cacheWrite))),
            ),
          )),
        ),
        h('div', { style: S.helper }, '统计时间：' + timeText(summary.computedAt) + (summary.timeZone ? ' · 时区 ' + summary.timeZone : '')
          + ' · 已读取 ' + formatInt(coverage.scanned) + ' / ' + formatInt(coverage.total) + ' 个会话'),
        h('div', { style: S.helper }, '口径：读取 DSH 全部逻辑会话的提供方上报用量，四项之和为总量。每个会话只计自己的事件，不重复计继承历史；重试与流式样本替换遵循 DSH token-meter 规则。今日/昨日/前日、本周/上周与本月是相互重叠的日历范围，不要相加。'),
      )
    }

    function PushmeSettingsView() {
      const [snapshot, setSnapshot] = React.useState(null)
      const [draft, setDraft] = React.useState(null)
      const [loading, setLoading] = React.useState(true)
      const [busy, setBusy] = React.useState(null)
      const [dirty, setDirty] = React.useState(false)
      const [message, setMessage] = React.useState(null)
      const [usageSummary, setUsageSummary] = React.useState(null)

      async function load(resetDraft) {
        if (resetDraft) setLoading(true)
        try {
          const data = await api('/status')
          setSnapshot(data)
          if (resetDraft) {
            setDraft(toDraft(data.config))
            setDirty(false)
            if (data.status?.usageSummary?.lastSummary) setUsageSummary(data.status.usageSummary.lastSummary)
          }
          if (resetDraft) setMessage(null)
        } catch (error) {
          if (resetDraft) setMessage({ kind: 'Error', text: '无法读取 PushMe 设置：' + errorText(error) })
        } finally {
          if (resetDraft) setLoading(false)
        }
      }

      React.useEffect(() => {
        let alive = true
        load(true)
        const timer = setInterval(async () => {
          if (!alive) return
          try {
            const data = await api('/status')
            if (alive) {
              setSnapshot(data)
              const latest = data.status?.usageSummary?.lastSummary
              if (latest) setUsageSummary(previous => !previous || latest.computedAt >= previous.computedAt ? latest : previous)
            }
          } catch {
            // A transient status refresh failure must not wipe an in-progress form.
          }
        }, 8000)
        return () => {
          alive = false
          clearInterval(timer)
        }
      }, [])

      const locked = busy !== null

      function edit(updater) {
        setDraft(previous => previous ? updater(previous) : previous)
        setDirty(true)
        setMessage(null)
      }

      async function saveDraft(successText) {
        const data = await api('/save', { config: buildPatch(draft) })
        setSnapshot(data)
        setDraft(toDraft(data.config))
        setDirty(false)
        if (successText) setMessage({ kind: 'Success', text: successText })
        return data
      }

      async function onSave() {
        if (locked || !draft) return
        setBusy('save')
        setMessage(null)
        try {
          await saveDraft('设置已保存，新的推送配置已生效。')
        } catch (error) {
          setMessage({ kind: 'Error', text: '保存失败：' + errorText(error) })
        } finally {
          setBusy(null)
        }
      }

      async function onTest() {
        if (locked || !draft) return
        if ((!draft.keySet && !draft.pushKey.trim()) || draft.clearKey) {
          setMessage({ kind: 'Error', text: '请先填写 Push Key 并保存，再发送测试通知。未配置 Push Key 时不会发送任何消息。' })
          return
        }
        if (!draft.enabled) {
          setMessage({ kind: 'Error', text: '请先勾选「启用自动推送」并保存，再发送测试通知。' })
          return
        }
        setBusy('test')
        setMessage(null)
        try {
          await saveDraft(null)
          const data = await api('/test', {})
          setSnapshot(data)
          if (data.result && data.result.ok) {
            setMessage({ kind: 'Success', text: '测试通知已发送，请检查 PushMe 设备是否收到。' })
          } else {
            setMessage({ kind: 'Error', text: '测试通知发送失败：' + errorText(data.result && data.result.error) })
          }
        } catch (error) {
          setMessage({ kind: 'Error', text: '测试通知发送失败：' + errorText(error) })
        } finally {
          setBusy(null)
        }
      }

      async function onRefreshBalance() {
        if (locked || !draft) return
        setBusy('balance')
        setMessage(null)
        try {
          const data = await api('/refresh', {})
          setSnapshot(data)
          const balance = data.status.balance
          if (balance.status === 'ok') {
            setMessage({ kind: 'Success', text: '已刷新官方账户余额。余额数据消息仍会遵守你设置的发送间隔。' })
          } else if (balance.status === 'signedOut') {
            setMessage({ kind: 'Warn', text: '尚未登录 DeepSeek 官方账户，无法获取余额。本插件不会把未登录当作 0 余额推送。' })
          } else {
            setMessage({ kind: 'Warn', text: '余额暂时不可用：' + errorText(balance.lastQueryError || '官方账户服务未返回可用余额。') })
          }
        } catch (error) {
          setMessage({ kind: 'Error', text: '刷新余额失败：' + errorText(error) })
        } finally {
          setBusy(null)
        }
      }

      async function onUsageSummary(send) {
        if (locked) return
        setBusy(send ? 'usagePush' : 'usage')
        setMessage(null)
        try {
          const data = await api('/usage-summary', { send })
          setUsageSummary(data.summary)
          if (send) {
            setSnapshot(data)
            if (data.result && data.result.ok) {
              setMessage({ kind: 'Success', text: 'Token 消耗汇总和今日柱状图已推送到 PushMe。' })
            } else {
              setMessage({ kind: 'Error', text: 'Token 汇总推送未全部完成：' + errorText(data.result && data.result.error) })
            }
          } else if (data.summary.coverage && data.summary.coverage.partial) {
            setMessage({ kind: 'Warn', text: '汇总已读取，但有 ' + formatInt(data.summary.coverage.failed) + ' 个会话读取失败，结果不完整。' })
          } else {
            setMessage({ kind: 'Success', text: '已读取全部会话的 Token 消耗汇总。' })
          }
        } catch (error) {
          setMessage({ kind: 'Error', text: (send ? '推送 Token 汇总失败：' : '读取 Token 汇总失败：') + errorText(error) })
        } finally {
          setBusy(null)
        }
      }

      if (loading) return h('div', { style: S.root }, h('div', { style: S.helper }, '正在加载 PushMe 推送设置…'))
      if (!draft || !snapshot) {
        return h('div', { style: S.root },
          h('div', { style: S.title }, 'PushMe 推送'),
          message ? h(Notice, { kind: message.kind }, message.text) : null,
          h('div', null, h('button', { type: 'button', style: S.btn, onClick: () => load(true) }, '重试')),
        )
      }

      const savedConfig = snapshot.config
      const status = snapshot.status
      const gate = !savedConfig.pushKeySet
        ? { label: '未配置 Key · 不会发送', tone: 'warn' }
        : !savedConfig.enabled
          ? { label: '自动推送已暂停', tone: 'warn' }
          : { label: '自动推送已启用', tone: 'ok' }

      function renderDataEditor(source) {
        const isTokens = source === 'tokens'
        const item = draft.data[source]
        const title = isTokens ? 'Token 消耗' : '官方余额'
        const minInterval = isTokens ? 10 : 30
        const usesPoints = POINT_FORMATS.has(item.format)
        return h('div', { style: S.dataBox },
          h('div', { style: S.dataHead },
            h('span', { style: S.dataTitle }, title),
            isTokens ? null : h('button', { type: 'button', style: { ...S.btnSmall, ...(locked ? { opacity: 0.5, cursor: 'not-allowed' } : {}) }, disabled: locked, onClick: onRefreshBalance }, busy === 'balance' ? '查询中…' : '立即刷新余额'),
          ),
          h(Checkbox, {
            boxed: false, checked: item.enabled, disabled: locked, label: '启用' + title + '数据消息',
            description: '作为 PushMe 数据消息发送，不是普通文本通知。',
            onChange: checked => edit(previous => ({ ...previous, data: { ...previous.data, [source]: { ...previous.data[source], enabled: checked } } })),
          }),
          h('label', { style: S.field },
            h('span', { style: S.fieldLabel }, '消息类型'),
            h('select', {
              style: { ...S.select, ...(locked ? S.dim : {}) }, value: item.format, disabled: locked, 'aria-label': title + '数据消息类型',
              onChange: event => edit(previous => ({ ...previous, data: { ...previous.data, [source]: { ...previous.data[source], format: event.target.value } } })),
            }, DATA_FORMATS.map(format => h('option', { key: format.value, value: format.value }, format.label))),
          ),
          h('div', { style: S.twoCols },
            h('label', { style: S.field },
              h('span', { style: S.fieldLabel }, isTokens ? '更新间隔（秒）' : '查询 / 最小发送间隔（秒）'),
              h('input', {
                type: 'number', min: minInterval, max: 3600, step: 1, value: item.intervalSec, disabled: locked,
                style: { ...S.input, ...(locked ? S.dim : {}) },
                onChange: event => edit(previous => ({ ...previous, data: { ...previous.data, [source]: { ...previous.data[source], intervalSec: event.target.value } } })),
              }),
            ),
            h('label', { style: S.field },
              h('span', { style: S.fieldLabel }, '趋势点数（2–60）'),
              h('input', {
                type: 'number', min: 2, max: 60, step: 1, value: item.points, disabled: locked || !usesPoints,
                title: usesPoints ? '取最近 N 次成功发送的快照' : '仅 chart、echarts、svg 使用趋势点数',
                style: { ...S.input, ...(locked || !usesPoints ? S.dim : {}) },
                onChange: event => edit(previous => ({ ...previous, data: { ...previous.data, [source]: { ...previous.data[source], points: event.target.value } } })),
              }),
            ),
          ),
          h('p', { style: S.helper },
            isTokens
              ? '间隔范围 ' + minInterval + '–3600 秒。短时间内的多次用量变化会合并为最新值；累计用量变化才发送，失败后至少等待一个间隔再重试。统计来自当前会话的 tokenUsage 投影。'
              : '间隔范围 ' + minInterval + '–3600 秒，同时约束余额查询与两次数据消息之间的最小间隔。余额变化才发送；未登录或查询失败时保留上次有效快照，不会推送伪造的 0 余额。',
          ),
          h('p', { style: S.helper }, usesPoints ? '趋势点数取最近 N 次成功发送的快照，包含当前值。' : '当前类型不使用趋势点数；切换到 chart、echarts 或 svg 后生效。'),
        )
      }

      const recent = Array.isArray(status.recentSends) ? status.recentSends.slice(0, 6) : []
      const summaryStatus = status.usageSummary || {}

      return h('div', { style: S.root },
        h('div', { style: S.header },
          h('div', { style: S.headerText },
            h('h2', { style: S.title }, 'PushMe 推送'),
            h('p', { style: S.subtitle }, '把 DeepSeek Harness 的确认请求、任务状态、Token 消耗和官方账户余额推送到 PushMe。'),
          ),
          h('span', { style: { ...S.badge, ...toneStyle(gate.tone) } }, gate.label),
        ),

        message ? h(Notice, { kind: message.kind }, message.text) : null,
        snapshot.loadWarning ? h(Notice, { kind: 'Warn' }, snapshot.loadWarning + ' 保存一次设置即可修复。') : null,

        h('section', { style: S.card },
          h('div', { style: S.cardHead },
            h('div', { style: S.cardHeadText },
              h('div', { style: S.cardTitle }, '连接与发送'),
              h('div', { style: S.cardDesc }, '配置 PushMe 的 Push Key 与服务地址，并选择普通通知的文本格式。'),
            ),
          ),
          (!draft.keySet && !draft.pushKey.trim()) || draft.clearKey
            ? h(Notice, { kind: 'Warn' }, draft.clearKey ? '已标记清除 Push Key。保存后将停止所有推送；如不想清除请点击「撤销」。' : '尚未配置 Push Key。填写并保存前不会发送任何消息，包括任务通知和数据消息。')
            : null,
          h(Checkbox, {
            boxed: false, checked: draft.enabled, disabled: locked, label: '启用自动推送',
            description: '关闭后暂停全部自动通知、数据消息和测试发送；已保存的配置仍会保留。',
            onChange: checked => edit(previous => ({ ...previous, enabled: checked })),
          }),
          h('label', { style: S.field },
            h('span', { style: S.fieldLabel }, 'Push Key'),
            h('input', {
              type: 'password', name: 'pushme-push-key', autoComplete: 'off', spellCheck: false,
              value: draft.pushKey, disabled: locked,
              placeholder: draft.keySet ? '已保存 Push Key；留空保持不变' : '输入 PushMe 提供的 Push Key',
              style: { ...S.input, ...(locked ? S.dim : {}) },
              onChange: event => edit(previous => ({ ...previous, pushKey: event.target.value, clearKey: false })),
            }),
            h('div', { style: S.fieldRow },
              h('span', { style: S.helper }, draft.keySet ? '已保存 Push Key（不会回显任何字符）。' : '尚未保存 Push Key。'),
              draft.keySet && !draft.clearKey
                ? h('button', { type: 'button', style: { ...S.btnDanger, ...(locked ? { opacity: 0.5, cursor: 'not-allowed' } : {}) }, disabled: locked, onClick: () => edit(previous => ({ ...previous, pushKey: '', clearKey: true })) }, '清除已保存的 Key')
                : null,
              draft.clearKey
                ? h('button', { type: 'button', style: S.btnSmall, disabled: locked, onClick: () => edit(previous => ({ ...previous, clearKey: false })) }, '撤销')
                : null,
            ),
            h('p', { style: S.helper }, '输入新的 Key 会替换已保存的值；留空保存则保持原值。Push Key 仅保存在本机 DSH 配置目录，不会在界面回显完整值。'),
          ),
          h('label', { style: S.field },
            h('span', { style: S.fieldLabel }, '服务地址'),
            h('input', {
              type: 'text', name: 'pushme-endpoint', inputMode: 'url', autoComplete: 'off', spellCheck: false,
              value: draft.endpoint, disabled: locked, placeholder: 'https://push.i-i.me（官方服务）',
              style: { ...S.input, ...(locked ? S.dim : {}) },
              onChange: event => edit(previous => ({ ...previous, endpoint: event.target.value })),
            }),
            h('p', { style: S.helper }, '留空代表使用 PushMe 官方地址 https://push.i-i.me。使用自建服务时填写 HTTP(S) 根地址，不要包含用户名、查询参数或 #片段。'),
            h('p', { style: S.helper }, '当前生效地址：' + savedConfig.effectiveEndpoint),
          ),
          h('label', { style: S.field },
            h('span', { style: S.fieldLabel }, 'PushMe 分组'),
            h('input', {
              type: 'text', name: 'pushme-group', maxLength: 64, autoComplete: 'off', spellCheck: false,
              value: draft.group, disabled: locked, placeholder: 'DSH',
              style: { ...S.input, ...(locked ? S.dim : {}) },
              onChange: event => edit(previous => ({ ...previous, group: event.target.value })),
            }),
            h('p', { style: S.helper }, '本插件发出的所有消息默认归入此分组；留空则不分组。PushMe 客户端会按分组归类消息，消息类型和内容不变。'),
            h('p', { style: S.helper }, '分组名最多 64 个字符，不能包含 [、]、! 或控制字符。调用方在标题中写明了 PushMe 分组标记时，会保留该标记，不再追加这里的默认分组。'),
          ),
          h('label', { style: S.field },
            h('span', { style: S.fieldLabel }, '通知消息格式'),
            h('select', {
              value: draft.notificationType, disabled: locked, style: { ...S.select, ...(locked ? S.dim : {}) },
              onChange: event => edit(previous => ({ ...previous, notificationType: event.target.value })),
            },
              h('option', { value: 'text' }, '纯文本（text）'),
              h('option', { value: 'markdown' }, 'Markdown（markdown）'),
            ),
            h('p', { style: S.helper }, '用于任务状态通知、测试通知和自动 Token 汇总（均为会弹出手机通知的普通消息）。Token 与余额数据消息在下方各自选择类型。'),
          ),
        ),

        h('section', { style: S.card },
          h('div', { style: S.cardHead },
            h('div', { style: S.cardHeadText },
              h('div', { style: S.cardTitle }, '通知消息节点'),
              h('div', { style: S.cardDesc }, '勾选需要实时通知的 DSH 状态；每个事件单独控制，可随时回来修改。'),
            ),
          ),
          h('div', { style: S.checkGrid },
            NOTIFY_OPTIONS.map(option => h(Checkbox, {
              key: option.key, checked: draft.notifications[option.key], disabled: locked,
              label: option.label, description: option.desc,
              onChange: checked => edit(previous => ({ ...previous, notifications: { ...previous.notifications, [option.key]: checked } })),
            })),
          ),
          h('p', { style: S.helper }, '通知发送不排队、不做频率合并；一次状态变化对应一条普通通知消息。自动推送还要求已启用、已保存 Push Key，并且服务地址有效。'),
        ),

        h('section', { style: S.card },
          h('div', { style: S.cardHead },
            h('div', { style: S.cardHeadText },
              h('div', { style: S.cardTitle }, '数据消息'),
              h('div', { style: S.cardDesc }, '用 PushMe 数据消息展示 Token 消耗和官方账户余额；每个来源独立控制开关、类型、频率与趋势点数。'),
            ),
          ),
          h('div', { style: S.dataGrid },
            renderDataEditor('tokens'),
            renderDataEditor('balance'),
          ),
          h('p', { style: S.helper }, '数据消息只在数值变化时发送，同一来源遵循最小间隔；间隔期间的新变化会合并为最新值，不会补发或堆积多条。余额来自 DSH 官方账户服务，本插件不读取你的模型 API Key。'),
        ),

        h('section', { style: S.card },
          h('div', { style: S.cardHead },
            h('div', { style: S.cardHeadText },
              h('div', { style: S.cardTitle }, '全部会话 Token 消耗汇总'),
              h('div', { style: S.cardDesc }, '自动或按需读取 DSH 会话日志，汇总今日、昨日、前日、本周、本月和上周的全部会话 Token 消耗；不是仅当前会话，也不是官方账户账单。'),
            ),
            h('div', { style: S.actions },
              h('button', { type: 'button', style: { ...S.btn, ...(locked ? S.dim : {}) }, disabled: locked, onClick: () => onUsageSummary(false) }, busy === 'usage' ? '读取中…' : usageSummary ? '重新读取' : '读取全部会话'),
              h('button', { type: 'button', style: { ...S.btnPrimary, ...(locked || !usageSummary ? S.dim : {}) }, disabled: locked || !usageSummary, onClick: () => onUsageSummary(true) }, busy === 'usagePush' ? '推送中…' : '推送汇总'),
            ),
          ),
          h('div', { style: S.dataBox },
            h(Checkbox, {
              boxed: false, checked: draft.data.summary.enabled, disabled: locked,
              label: '自动推送 Token 消耗汇总',
              description: '按上方 text / markdown 格式发送普通汇总通知，并单独发送一条 PushMe 柱状图数据消息展示今日总量；普通通知会触发手机通知。',
              onChange: checked => edit(previous => ({ ...previous, data: { ...previous.data, summary: { ...previous.data.summary, enabled: checked } } })),
            }),
            h('label', { style: S.field },
              h('span', { style: S.fieldLabel }, '自动汇总检查间隔（秒，60–86400）'),
              h('input', {
                type: 'number', min: 60, max: 86400, step: 1, value: draft.data.summary.intervalSec, disabled: locked,
                style: { ...S.input, ...(locked ? S.dim : {}) },
                onChange: event => edit(previous => ({ ...previous, data: { ...previous.data, summary: { ...previous.data.summary, intervalSec: event.target.value } } })),
              }),
            ),
            h('p', { style: S.helper }, '每次检查都重新统计今日；昨日、前日、本周、上周和本月在当天首次完整扫描后按日缓存，跨天或跨周/月时重新汇总。普通汇总只在六项数据或通知格式变化时发送；今日总量另发一条柱状图，以两位日期 DD 为标签，同日更新数值、跨日自动追加。两者分别去重，失败时只重试未成功的一路；读取不完整时至少等待一个间隔再重试。'),
          ),
          h(UsageSummary, { summary: usageSummary }),
          h('div', { style: S.helper }, '自动汇总：' + (summaryStatus.active ? '运行中' : '未运行（需启用插件、保存 Push Key 并勾选自动汇总）')
            + ' · 上次检查：' + timeText(summaryStatus.lastCheckedAt) + ' · 上次自动发送：' + timeText(summaryStatus.lastSentAt)),
          summaryStatus.lastError ? h('div', { style: S.errorText }, '自动汇总最近异常：' + summaryStatus.lastError) : null,
          h('p', { style: S.helper }, '「推送汇总」会重新读取最新数据，并立即手动发送普通汇总通知和今日柱状图，不受自动汇总间隔或各通知节点勾选限制；仍需已启用、已保存 Push Key。手动发送成功也会更新对应消息的自动去重基准。'),
        ),

        h('section', { style: S.card },
          h('div', { style: S.cardHead },
            h('div', { style: S.cardHeadText },
              h('div', { style: S.cardTitle }, '运行状态'),
              h('div', { style: S.cardDesc }, '状态每 8 秒自动刷新；这里只显示计数、余额摘要和最近发送结果，不显示 Push Key。'),
            ),
          ),
          h('div', { style: S.statusGrid },
            h(TokenStatus, { status: status.tokens }),
            h(BalanceStatus, { status: status.balance }),
          ),
          h('div', null,
            h('div', { style: { ...S.fieldLabel, marginBottom: 6 } }, '最近发送记录'),
            recent.length
              ? h('div', { style: S.sendList },
                  recent.map((entry, index) => h('div', { key: String(entry.at) + ':' + String(entry.kind) + ':' + index, style: { ...S.sendRow, borderTop: index ? `1px solid ${C.border}` : 'none' } },
                    h('span', { style: { ...S.dot, background: entry.ok ? C.ok : C.error }, 'aria-label': entry.ok ? '成功' : '失败' }),
                    h('div', { style: S.sendBody },
                      h('div', { style: S.sendTitle }, sendKindLabel(entry.kind) + (entry.title ? ' · ' + entry.title : '')),
                      h('div', { style: S.sendMeta }, timeText(entry.at) + ' · ' + (entry.ok ? '成功' : '失败')),
                      entry.error ? h('div', { style: S.errorText }, entry.error) : null,
                    ),
                  )),
                )
              : h('div', { style: S.helper }, '尚无发送记录。保存配置后发送一条测试通知，或在会话中触发已开启的通知节点。'),
          ),
        ),

        h('div', { style: S.footerNote }, 'DeepSeek Harness · PushMe 通知与数据推送插件。测试通知仅发送普通通知，不会修改 Token 或余额历史。'),
        h('div', { style: S.saveBar },
          h('button', { type: 'button', style: { ...S.btnPrimary, ...(locked ? { opacity: 0.6, cursor: 'not-allowed' } : {}) }, disabled: locked, onClick: onSave }, busy === 'save' ? '保存中…' : '保存设置'),
          h('button', { type: 'button', style: { ...S.btn, ...(locked ? { opacity: 0.55, cursor: 'not-allowed' } : {}) }, disabled: locked, onClick: onTest }, busy === 'test' ? '发送中…' : '发送测试通知'),
          dirty ? h('span', { style: S.dirty }, '● 有未保存的更改') : h('span', { style: { ...S.helper, fontSize: 11.5 } }, '设置已同步'),
        ),
      )
    }

    function apply(ctx) {
      const slots = ctx.get('slots')
      if (!slots) return
      slots.inject('settings.section', () => slots.register({
        name: 'settings.section',
        id: 'pushme',
        order: 40,
        label: () => 'PushMe 推送',
      }, PushmeSettingsView))
    }

    return { apply }
  },
})
