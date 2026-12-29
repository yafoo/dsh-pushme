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
      card: 'var(--dsw-alias-settings-card-fill, rgba(127,127,127,.05))',
      stroke: 'var(--dsw-alias-settings-card-stroke, rgba(127,127,127,.18))',
      input: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08))',
      error: 'var(--dsw-alias-state-error-primary, #d92d20)',
      ok: 'var(--dsw-alias-state-success-primary, #079455)',
      accent: '#4d6bfe',
      accentSoft: 'rgba(77,107,254,.08)',
      warn: '#d97706',
      brand: '#46BC99',
    }

    const S = {
      root: {
        width: '100%', maxWidth: 860, margin: '0 auto', paddingBottom: 24,
        display: 'flex', flexDirection: 'column', gap: 10, boxSizing: 'border-box',
        color: C.text, fontSize: 12.5, lineHeight: 1.45,
      },
      header: { display: 'flex', alignItems: 'center', gap: 9, padding: '2px 2px 0', minHeight: 30 },
      brand: { flex: '0 0 auto', display: 'block' },
      title: { margin: 0, fontSize: 18, lineHeight: 1.3, fontWeight: 680, color: C.text },
      headerGap: { flex: 1 },
      card: {
        display: 'flex', flexDirection: 'column', gap: 10, padding: '13px 14px',
        border: `1px solid ${C.stroke}`, borderRadius: 12, background: C.card,
        boxSizing: 'border-box', minWidth: 0,
      },
      dashboard: {
        display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
        gap: 10, alignItems: 'stretch',
      },
      cardHead: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minHeight: 24 },
      cardTitle: { fontSize: 13.5, lineHeight: 1.3, fontWeight: 680, color: C.text },
      headText: { flex: '1 1 auto', minWidth: 0 },
      spacer: { flex: 1 },
      badge: {
        display: 'inline-flex', alignItems: 'center', gap: 4, padding: '1px 7px',
        borderRadius: 999, border: '1px solid currentColor', fontSize: 10.5, fontWeight: 600,
        lineHeight: 1.55, whiteSpace: 'nowrap',
      },
      toneOk: { color: C.ok },
      toneWarn: { color: C.warn },
      toneMuted: { color: C.muted },
      toneError: { color: C.error },
      notice: {
        display: 'flex', padding: '7px 10px', borderRadius: 8,
        border: '1px solid currentColor', fontSize: 11.5, lineHeight: 1.45,
        overflowWrap: 'anywhere',
      },
      noticeOk: { color: C.ok, background: 'rgba(7,148,85,.06)' },
      noticeError: { color: C.error, background: 'rgba(217,45,32,.06)' },
      noticeInfo: { color: C.accent, background: C.accentSoft },
      noticeWarn: { color: C.warn, background: 'rgba(217,119,6,.06)' },
      formGrid: {
        display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(165px, 1fr))',
        gap: 8, alignItems: 'end',
      },
      field: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 },
      labelRow: { display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', minHeight: 19 },
      fieldLabel: { fontSize: 11, lineHeight: 1.35, fontWeight: 600, color: C.muted },
      fieldHint: { fontSize: 10.5, lineHeight: 1.35, color: C.faint },
      input: {
        width: '100%', minWidth: 0, height: 30, padding: '4px 8px', boxSizing: 'border-box',
        border: `1px solid ${C.border}`, borderRadius: 7, background: C.input,
        color: C.text, fontSize: 12, fontFamily: 'inherit', outline: 'none',
      },
      select: {
        width: '100%', minWidth: 0, height: 30, padding: '3px 6px', boxSizing: 'border-box',
        border: `1px solid ${C.border}`, borderRadius: 7, background: C.input,
        color: C.text, fontSize: 12, fontFamily: 'inherit', outline: 'none',
      },
      btn: {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
        minHeight: 28, padding: '4px 10px', border: `1px solid ${C.border}`, borderRadius: 7,
        background: 'transparent', color: C.text, fontSize: 11.5, fontWeight: 550,
        fontFamily: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap',
      },
      btnAccent: {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
        minHeight: 28, padding: '4px 10px', border: `1px solid ${C.accent}`, borderRadius: 7,
        background: 'transparent', color: C.accent, fontSize: 11.5, fontWeight: 600,
        fontFamily: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap',
      },
      btnPrimary: {
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5,
        minHeight: 30, padding: '4px 13px', border: `1px solid ${C.accent}`, borderRadius: 7,
        background: C.accent, color: '#fff', fontSize: 12, fontWeight: 600,
        fontFamily: 'inherit', cursor: 'pointer', whiteSpace: 'nowrap',
      },
      btnText: {
        border: 'none', background: 'transparent', padding: '0 2px', color: C.muted,
        fontFamily: 'inherit', fontSize: 10.5, lineHeight: 1.6, cursor: 'pointer', whiteSpace: 'nowrap',
      },
      btnDangerText: { color: C.error },
      disabled: { opacity: 0.5, cursor: 'not-allowed' },
      metricRow: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minHeight: 35 },
      metric: { fontSize: 25, lineHeight: 1.15, fontWeight: 720, letterSpacing: '-.02em', overflowWrap: 'anywhere' },
      metricUnit: { fontSize: 11, color: C.muted, fontWeight: 500 },
      actions: { display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginLeft: 'auto' },
      breakdown: {
        display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(66px, 1fr))', gap: '5px 8px',
        paddingTop: 8, borderTop: `1px solid ${C.border}`,
      },
      miniLabel: { fontSize: 10.5, lineHeight: 1.35, color: C.muted, whiteSpace: 'nowrap' },
      miniValue: { fontSize: 11.5, lineHeight: 1.4, fontWeight: 600, overflowWrap: 'anywhere' },
      empty: { fontSize: 11.5, color: C.muted, paddingTop: 7, borderTop: `1px solid ${C.border}` },
      chipGrid: { display: 'flex', flexWrap: 'wrap', gap: 6 },
      chip: {
        display: 'inline-flex', alignItems: 'center', gap: 5, padding: '4px 8px',
        border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 11.5,
        lineHeight: 1.45, cursor: 'pointer', userSelect: 'none', whiteSpace: 'nowrap',
      },
      checkbox: { width: 14, height: 14, margin: 0, flex: '0 0 auto', accentColor: C.accent, cursor: 'pointer' },
      toggle: {
        display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5,
        color: C.text, cursor: 'pointer', whiteSpace: 'nowrap',
      },
      controlStack: { display: 'flex', flexDirection: 'column', gap: 8 },
      controls: { display: 'flex', alignItems: 'flex-end', flexWrap: 'wrap', gap: 8 },
      compactField: { display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0, width: 86 },
      meta: { fontSize: 10.5, lineHeight: 1.45, color: C.muted, overflowWrap: 'anywhere' },
      errorText: { fontSize: 10.5, lineHeight: 1.45, color: C.error, overflowWrap: 'anywhere' },
      count: { fontSize: 10.5, color: C.muted, whiteSpace: 'nowrap' },
      link: { color: C.accent, fontSize: 10.5, textDecoration: 'none', whiteSpace: 'nowrap' },
      saveBar: {
        position: 'sticky', bottom: 0, zIndex: 20, boxSizing: 'border-box',
        display: 'flex', alignItems: 'center', gap: 7, flexWrap: 'wrap',
        padding: '8px 10px', border: `1px solid ${C.stroke}`, borderRadius: 11,
        background: 'var(--dsw-alias-bg-layer-1, Canvas)',
        boxShadow: '0 -3px 12px rgba(0, 0, 0, .07)',
      },
      saveState: { fontSize: 11, color: C.muted },
      dirty: { fontSize: 11, color: C.warn, fontWeight: 600 },
    }

    const NOTIFY_OPTIONS = [
      { key: 'approval', label: '需要确认', desc: '工具或插件（包括电脑操作）需要确认、授权时。' },
      { key: 'question', label: '需要回答', desc: '代理通过提问工具向你询问时。' },
      { key: 'started', label: '开始处理', desc: '新一轮代理处理开始时。' },
      { key: 'completed', label: '任务完成', desc: '一轮处理正常结束时。' },
      { key: 'failed', label: '任务失败', desc: '一轮处理因错误结束时。' },
      { key: 'aborted', label: '任务中止', desc: '一轮处理被中止时。' },
      { key: 'blocked', label: '任务受阻', desc: '一轮处理被阻塞、需要处理阻碍时。' },
      { key: 'maxTokens', label: '输出上限', desc: '一轮回复因达到 max tokens 上限而结束。' },
      { key: 'toolFailed', label: '工具失败', desc: '某个工具返回错误时；可能比较频繁。' },
    ]

    const DATA_FORMATS = [
      { value: 'data', label: '纯数值' },
      { value: 'markdata', label: '文字摘要' },
      { value: 'chart', label: '图表' },
      { value: 'svg', label: 'SVG 卡片' },
    ]

    const CHART_TYPES = [
      { value: 'line', label: '折线图' },
      { value: 'bar', label: '柱状图' },
      { value: 'pie', label: '饼图' },
    ]
    const SEND_LABELS = {
      test: '测试通知', tokens: '当前会话 Token', balance: '官方额度',
      usageSummary: '手动今日 Token', usageChart: '手动今日 Token',
      usageSummaryAuto: '自动今日 Token', usageChartAuto: '自动今日 Token',
      custom: '自定义消息',
    }
    const BALANCE_STATUS = {
      idle: { label: '未查询', tone: 'muted' },
      ok: { label: '可用', tone: 'ok' },
      signedOut: { label: '未登录', tone: 'warn' },
      unavailable: { label: '不可用', tone: 'warn' },
      failed: { label: '查询失败', tone: 'error' },
      empty: { label: '无钱包', tone: 'warn' },
    }
    const BREAKDOWN = [
      ['uncachedInput', '未缓存输入'],
      ['output', '输出'],
      ['cacheRead', '缓存读'],
      ['cacheWrite', '缓存写'],
    ]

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
      for (const [source, label, minInterval] of [['tokens', '当前会话 Token', 10], ['balance', '官方额度', 30]]) {
        const item = draft.data[source]
        data[source] = {
          enabled: Boolean(item.enabled),
          format: item.format,
          chartType: item.chartType,
          intervalSec: readInteger(item.intervalSec, label + '间隔（秒）', minInterval, 3600),
          points: readInteger(item.points, label + '趋势点数', 2, 60),
        }
      }
      data.summary = {
        enabled: Boolean(draft.data.summary.enabled),
        format: draft.data.summary.format,
        chartType: draft.data.summary.chartType,
        intervalSec: readInteger(draft.data.summary.intervalSec, '今日 Token 检查间隔（秒）', 60, 86400),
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

    function Notice(props) {
      return h('div', { style: { ...S.notice, ...S['notice' + (props.kind || 'Info')] }, role: props.kind === 'Error' ? 'alert' : 'status', 'aria-live': 'polite' },
        props.children,
      )
    }

    function Badge(props) {
      return h('span', { style: { ...S.badge, ...toneStyle(props.tone) } }, props.children)
    }

    function toneStyle(tone) {
      return tone === 'ok' ? S.toneOk : tone === 'error' ? S.toneError : tone === 'warn' ? S.toneWarn : S.toneMuted
    }

    function sendKindLabel(kind) {
      if (SEND_LABELS[kind]) return SEND_LABELS[kind]
      if (typeof kind === 'string' && kind.startsWith('notify:')) {
        const option = NOTIFY_OPTIONS.find(item => item.key === kind.slice(7))
        return option ? option.label : kind.slice(7)
      }
      return kind || '发送'
    }

    function displayFormat(value) {
      // ECharts stays supported for existing settings and the API, but the UI
      // presents it as the same simple "图表" presentation choice.
      return value === 'echarts' ? 'chart' : value
    }

    function formatName(value, chartType) {
      const shown = displayFormat(value)
      const format = DATA_FORMATS.find(item => item.value === shown)
      const label = format ? format.label : value
      if (shown === 'chart') {
        const type = CHART_TYPES.find(item => item.value === chartType)
        if (type) return label + '（' + type.label + '）'
      }
      return label
    }

    function BrandMark() {
      return h('svg', { viewBox: '0 0 128 128', width: 29, height: 29, style: S.brand, 'aria-hidden': true },
        h('rect', { width: 128, height: 128, rx: 16, fill: C.brand }),
        h('g', { fill: '#fff' },
          h('rect', { x: 34, y: 32, width: 27, height: 18 }),
          h('rect', { x: 67, y: 32, width: 27, height: 18 }),
          h('rect', { x: 34, y: 55, width: 27, height: 18 }),
          h('rect', { x: 67, y: 55, width: 27, height: 18 }),
          h('rect', { x: 34, y: 78, width: 27, height: 18 }),
        ),
      )
    }

    function Breakdown(props) {
      return h('div', { style: S.breakdown },
        BREAKDOWN.map(([key, label]) => h('div', { key },
          h('div', { style: S.miniLabel }, label),
          h('div', { style: S.miniValue }, formatTokens(props.tokens?.[key])),
        )),
      )
    }

    function DataControls(props) {
      const { source, item, disabled, onToggle, onUpdate } = props
      const spec = source === 'tokens'
        ? { label: '当前会话 Token', intervalMin: 10, intervalMax: 3600, auto: '自动发送', tip: '作为 PushMe 数据消息发送；仅数值变化时推送。' }
        : source === 'balance'
          ? { label: '官方额度', intervalMin: 30, intervalMax: 3600, auto: '自动发送', tip: '作为 PushMe 数据消息发送；仅数值变化时推送。' }
          : { label: '今日 Token', intervalMin: 60, intervalMax: 86400, auto: '自动检查', tip: '定时扫描全部会话；数据变化时按所选类型推送。' }
      const { label, intervalMin, intervalMax, auto, tip } = spec
      const chart = item.format === 'chart' || item.format === 'echarts'
      const pointsUsed = item.format === 'svg' || (chart && item.chartType !== 'pie')
      return h('div', { style: S.controlStack },
        h('div', { style: S.controls },
          h('label', { style: { ...S.compactField, width: 106 } },
            h('span', { style: S.fieldLabel }, '展示方式'),
            h('select', {
              value: displayFormat(item.format), disabled, 'aria-label': label + '展示方式',
              style: { ...S.select, ...(disabled ? S.disabled : {}) },
              onChange: event => onUpdate({ format: event.target.value }),
            }, DATA_FORMATS.map(format => h('option', { key: format.value, value: format.value }, format.label))),
          ),
          chart
            ? h('label', { style: { ...S.compactField, width: 92 } },
                h('span', { style: S.fieldLabel }, '图表类型'),
                h('select', {
                  value: item.chartType || 'line', disabled, 'aria-label': label + '图表类型',
                  style: { ...S.select, ...(disabled ? S.disabled : {}) },
                  onChange: event => onUpdate({ chartType: event.target.value }),
                }, CHART_TYPES.map(type => h('option', { key: type.value, value: type.value }, type.label))),
              )
            : null,
          h('label', { style: { ...S.compactField, width: 78 } },
            h('span', { style: S.fieldLabel }, '间隔（秒）'),
            h('input', {
              type: 'number', min: intervalMin, max: intervalMax, step: 1, value: item.intervalSec, disabled,
              'aria-label': label + '间隔（秒）',
              style: { ...S.input, ...(disabled ? S.disabled : {}) },
              onChange: event => onUpdate({ intervalSec: event.target.value }),
            }),
          ),
          pointsUsed
            ? h('label', { style: { ...S.compactField, width: 60 } },
                h('span', { style: S.fieldLabel }, '点数'),
                h('input', {
                  type: 'number', min: 2, max: 60, step: 1, value: item.points, disabled,
                  'aria-label': label + '趋势点数',
                  style: { ...S.input, ...(disabled ? S.disabled : {}) },
                  onChange: event => onUpdate({ points: event.target.value }),
                }),
              )
            : null,
        ),
        h('label', { style: { ...S.toggle, minHeight: 22 }, title: tip },
          h('input', {
            type: 'checkbox', checked: Boolean(item.enabled), disabled,
            style: { ...S.checkbox, ...(disabled ? S.disabled : {}) },
            onChange: event => onToggle(event.target.checked),
          }),
          auto,
        ),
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
            // A transient refresh failure must not discard an in-progress form.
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

      function editData(source, patch) {
        edit(previous => ({ ...previous, data: { ...previous.data, [source]: { ...previous.data[source], ...patch } } }))
      }

      async function saveDraft(successText) {
        const data = await api('/save', { config: buildPatch(draft) })
        setSnapshot(data)
        setDraft(toDraft(data.config))
        setDirty(false)
        if (successText) setMessage({ kind: 'Success', text: successText })
        return data
      }

      function manualSendBlocked() {
        if ((!draft.keySet && !draft.pushKey.trim()) || draft.clearKey) {
          setMessage({ kind: 'Error', text: '请先填写 Push Key 并保存。' })
          return true
        }
        if (!draft.enabled) {
          setMessage({ kind: 'Error', text: '请先启用自动推送并保存。' })
          return true
        }
        return false
      }

      async function onSave() {
        if (locked || !draft) return
        setBusy('save')
        setMessage(null)
        try {
          await saveDraft('设置已保存并生效。')
        } catch (error) {
          setMessage({ kind: 'Error', text: '保存失败：' + errorText(error) })
        } finally {
          setBusy(null)
        }
      }

      async function onTest() {
        if (locked || !draft) return
        if (manualSendBlocked()) return
        setBusy('test')
        setMessage(null)
        try {
          await saveDraft(null)
          const data = await api('/test', {})
          setSnapshot(data)
          if (data.result && data.result.ok) {
            setMessage({ kind: 'Success', text: '测试通知已发送，请在 PushMe 查看。' })
          } else {
            setMessage({ kind: 'Error', text: '测试通知发送失败：' + errorText(data.result && data.result.error) })
          }
        } catch (error) {
          setMessage({ kind: 'Error', text: '测试通知发送失败：' + errorText(error) })
        } finally {
          setBusy(null)
        }
      }

      async function onRefreshTokens() {
        if (locked) return
        setBusy('tokenRefresh')
        setMessage(null)
        try {
          const data = await api('/status')
          setSnapshot(data)
          if (data.status.tokens.snapshot) {
            setMessage({ kind: 'Success', text: '当前会话 Token 已刷新。' })
          } else {
            setMessage({ kind: 'Warn', text: '尚未收到当前会话 Token 用量。' })
          }
        } catch (error) {
          setMessage({ kind: 'Error', text: '刷新当前会话 Token 失败：' + errorText(error) })
        } finally {
          setBusy(null)
        }
      }

      async function onSendTokens() {
        if (locked || !draft) return
        if (manualSendBlocked()) return
        setBusy('tokenPush')
        setMessage(null)
        try {
          const saved = await saveDraft(null)
          const data = await api('/send-token', {})
          setSnapshot(data)
          if (data.result && data.result.ok) {
            setMessage({ kind: 'Success', text: '当前会话 Token 已发送（' + formatName(saved.config.data.tokens.format, saved.config.data.tokens.chartType) + '），请在 PushMe 查看。' })
          } else {
            setMessage({ kind: 'Error', text: '当前会话 Token 发送失败：' + errorText(data.result && data.result.error) })
          }
        } catch (error) {
          setMessage({ kind: 'Error', text: '当前会话 Token 发送失败：' + errorText(error) })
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
            setMessage({ kind: 'Success', text: '官方额度已刷新。' })
          } else if (balance.status === 'signedOut') {
            setMessage({ kind: 'Warn', text: '尚未登录 DeepSeek 官方账户。' })
          } else {
            setMessage({ kind: 'Warn', text: '官方额度暂不可用：' + errorText(balance.lastQueryError || '服务未返回余额。') })
          }
        } catch (error) {
          setMessage({ kind: 'Error', text: '刷新官方额度失败：' + errorText(error) })
        } finally {
          setBusy(null)
        }
      }

      async function onSendBalance() {
        if (locked || !draft) return
        if (manualSendBlocked()) return
        setBusy('balancePush')
        setMessage(null)
        try {
          const saved = await saveDraft(null)
          const data = await api('/send-balance', {})
          setSnapshot(data)
          if (data.result && data.result.ok) {
            setMessage({ kind: 'Success', text: '官方额度已发送（' + formatName(saved.config.data.balance.format, saved.config.data.balance.chartType) + '），请在 PushMe 查看。' })
          } else {
            setMessage({ kind: 'Error', text: '官方额度发送失败：' + errorText(data.result && data.result.error) })
          }
        } catch (error) {
          setMessage({ kind: 'Error', text: '官方额度发送失败：' + errorText(error) })
        } finally {
          setBusy(null)
        }
      }

      async function onUsageSummary(send) {
        if (locked || (send && !draft)) return
        if (send && manualSendBlocked()) return
        setBusy(send ? 'usagePush' : 'usage')
        setMessage(null)
        try {
          let sentFormat = ''
          if (send) {
            const saved = await saveDraft(null)
            sentFormat = formatName(saved.config.data.summary.format, saved.config.data.summary.chartType)
          }
          const data = await api('/usage-summary', { send })
          setUsageSummary(data.summary)
          if (send) {
            setSnapshot(data)
            if (data.result && data.result.ok) {
              setMessage({ kind: 'Success', text: '今日 Token 已发送（' + sentFormat + '），请在 PushMe 查看。' })
            } else {
              setMessage({ kind: 'Error', text: '今日 Token 发送失败：' + errorText(data.result && data.result.error) })
            }
          } else if (data.summary.coverage && data.summary.coverage.partial) {
            setMessage({ kind: 'Warn', text: '今日用量已读取；' + formatInt(data.summary.coverage.failed) + ' 个会话读取失败，结果不完整。' })
          } else {
            setMessage({ kind: 'Success', text: '已读取今日全部会话的 Token 用量。' })
          }
        } catch (error) {
          setMessage({ kind: 'Error', text: (send ? '今日 Token 发送失败：' : '读取今日 Token 用量失败：') + errorText(error) })
        } finally {
          setBusy(null)
        }
      }

      if (loading) return h('div', { style: S.root }, h('div', { style: S.meta }, '正在加载 PushMe 设置…'))
      if (!draft || !snapshot) {
        return h('div', { style: S.root },
          h('div', { style: S.header }, h(BrandMark), h('h2', { style: S.title }, 'PushMe 推送')),
          message ? h(Notice, { kind: message.kind }, message.text) : null,
          h('div', null, h('button', { type: 'button', style: S.btn, onClick: () => load(true) }, '重试')),
        )
      }

      const savedConfig = snapshot.config
      const status = snapshot.status
      const recent = Array.isArray(status.recentSends) ? status.recentSends : []
      const summaryStatus = status.usageSummary || {}
      const recentNotify = recent.find(entry => typeof entry.kind === 'string' && entry.kind.startsWith('notify:'))
      const today = Array.isArray(usageSummary?.periods)
        ? usageSummary.periods.find(period => period.key === 'today') || usageSummary.periods[0]
        : null
      const coverage = usageSummary?.coverage || {}
      const enabledEvents = NOTIFY_OPTIONS.filter(option => draft.notifications[option.key]).length
      const gate = !savedConfig.pushKeySet
        ? { label: '未配置 Key', tone: 'warn' }
        : !savedConfig.enabled
          ? { label: '已暂停', tone: 'warn' }
          : { label: '自动推送中', tone: 'ok' }

      function handleToggle(source, checked) {
        editData(source, { enabled: checked })
      }

      function handleUpdate(source, patch) {
        editData(source, patch)
      }

      const tokensStatus = status.tokens || {}
      const balanceStatus = status.balance || {}
      const balanceMeta = BALANCE_STATUS[balanceStatus.status] || { label: balanceStatus.status || '未知', tone: 'muted' }
      const recentNotification = recentNotify
        ? sendKindLabel(recentNotify.kind) + ' · ' + timeText(recentNotify.at) + (recentNotify.ok ? '' : ' · 失败')
        : '暂无会话事件'

      return h('div', { style: S.root },
        h('div', { style: S.header },
          h(BrandMark),
          h('h2', { style: S.title }, 'PushMe 推送'),
          h('span', { style: S.headerGap }),
          h(Badge, { tone: gate.tone }, gate.label),
        ),

        message ? h(Notice, { kind: message.kind }, message.text) : null,
        snapshot.loadWarning ? h(Notice, { kind: 'Warn' }, snapshot.loadWarning + ' 保存一次设置即可修复。') : null,
        draft.clearKey
          ? h(Notice, { kind: 'Warn' }, '保存后将清除 Push Key，并停止全部推送。')
          : (!draft.keySet && !draft.pushKey.trim())
            ? h(Notice, { kind: 'Warn' }, '填写 Push Key 后才能推送。')
            : null,

        h('section', { style: S.card, 'aria-label': '连接设置' },
          h('div', { style: S.cardHead },
            h('span', { style: S.cardTitle }, '连接'),
            h('span', { style: S.spacer }),
            h('label', { style: S.toggle },
              h('input', {
                type: 'checkbox', checked: Boolean(draft.enabled), disabled: locked,
                style: { ...S.checkbox, ...(locked ? S.disabled : {}) },
                onChange: event => edit(previous => ({ ...previous, enabled: event.target.checked })),
              }),
              '启用自动推送',
            ),
          ),
          h('div', { style: S.formGrid },
            h('div', { style: S.field },
              h('div', { style: S.labelRow },
                h('label', { htmlFor: 'pushme-key', style: S.fieldLabel }, 'Push Key'),
                h('span', { style: S.fieldHint }, draft.keySet ? '已保存' : '未保存'),
                draft.keySet && !draft.clearKey
                  ? h('button', { type: 'button', style: { ...S.btnText, ...S.btnDangerText, ...(locked ? S.disabled : {}) }, disabled: locked, onClick: () => edit(previous => ({ ...previous, pushKey: '', clearKey: true })) }, '清除')
                  : null,
                draft.clearKey
                  ? h('button', { type: 'button', style: { ...S.btnText, ...(locked ? S.disabled : {}) }, disabled: locked, onClick: () => edit(previous => ({ ...previous, clearKey: false })) }, '撤销')
                  : null,
              ),
              h('input', {
                id: 'pushme-key', type: 'password', name: 'pushme-push-key', autoComplete: 'off', spellCheck: false,
                value: draft.pushKey, disabled: locked,
                placeholder: draft.keySet ? '留空保持不变' : '输入 Push Key',
                style: { ...S.input, ...(locked ? S.disabled : {}) },
                onChange: event => edit(previous => ({ ...previous, pushKey: event.target.value, clearKey: false })),
              }),
            ),
            h('label', { style: S.field },
              h('span', { style: S.fieldLabel }, '服务地址'),
              h('input', {
                type: 'text', name: 'pushme-endpoint', inputMode: 'url', autoComplete: 'off', spellCheck: false,
                value: draft.endpoint, disabled: locked, placeholder: '留空使用官方地址',
                title: '官方地址：https://push.i-i.me。自建服务填写 HTTP(S) 根地址。',
                style: { ...S.input, ...(locked ? S.disabled : {}) },
                onChange: event => edit(previous => ({ ...previous, endpoint: event.target.value })),
              }),
            ),
            h('label', { style: S.field },
              h('span', { style: S.fieldLabel }, '分组'),
              h('input', {
                type: 'text', name: 'pushme-group', maxLength: 64, autoComplete: 'off', spellCheck: false,
                value: draft.group, disabled: locked, placeholder: '留空不分组',
                title: 'PushMe 客户端按分组归类消息；最多 64 个字符，不能包含 [、]、! 或控制字符。',
                style: { ...S.input, ...(locked ? S.disabled : {}) },
                onChange: event => edit(previous => ({ ...previous, group: event.target.value })),
              }),
            ),
          ),
          h('div', { style: S.meta }, '生效地址：' + savedConfig.effectiveEndpoint),
        ),

        h('div', { style: S.dashboard },
          h('section', { style: S.card, 'aria-label': '会话事件' },
            h('div', { style: S.cardHead },
              h('span', { style: S.cardTitle }, '会话事件'),
              enabledEvents ? null : h(Badge, { tone: 'muted' }, '全部关闭'),
              h('span', { style: S.spacer }),
              h('span', { style: S.count }, enabledEvents + ' / ' + NOTIFY_OPTIONS.length + ' 已开启'),
            ),
            h('div', { style: S.chipGrid },
              NOTIFY_OPTIONS.map(option => {
                const checked = Boolean(draft.notifications[option.key])
                return h('label', {
                  key: option.key, title: option.desc,
                  style: {
                    ...S.chip, ...(checked ? { borderColor: C.accent, background: C.accentSoft, color: C.accent } : {}),
                    ...(locked ? S.disabled : {}),
                  },
                },
                  h('input', {
                    type: 'checkbox', checked, disabled: locked, style: S.checkbox,
                    onChange: event => edit(previous => ({ ...previous, notifications: { ...previous.notifications, [option.key]: event.target.checked } })),
                  }),
                  option.label,
                )
              }),
            ),
            h('div', { style: S.controls },
              h('label', { style: { ...S.compactField, width: 106 } },
                h('span', { style: S.fieldLabel }, '展示方式'),
                h('select', {
                  value: draft.notificationType, disabled: locked, 'aria-label': '会话事件展示方式',
                  style: { ...S.select, ...(locked ? S.disabled : {}) },
                  onChange: event => edit(previous => ({ ...previous, notificationType: event.target.value })),
                },
                  h('option', { value: 'text' }, '纯文本（text）'),
                  h('option', { value: 'markdown' }, 'Markdown'),
                ),
              ),
            ),
            h('div', { style: S.meta }, '最近：' + recentNotification),
          ),

          h('section', { style: S.card, 'aria-label': '当前会话 Token' },
            h('div', { style: S.cardHead },
              h('span', { style: S.cardTitle }, '当前会话 Token'),
              h(Badge, { tone: tokensStatus.enabled ? 'ok' : 'muted' }, tokensStatus.enabled ? '已开启' : '未开启'),
              tokensStatus.pending ? h(Badge, { tone: 'warn' }, '待发送') : null,
            ),
            h('div', { style: S.metricRow },
              h('span', { style: S.metric }, tokensStatus.snapshot ? formatTokens(tokensStatus.snapshot.total) : '—'),
              h('span', { style: S.metricUnit }, '累计'),
              h('span', { style: S.actions },
                h('button', {
                  type: 'button', disabled: locked, style: { ...S.btn, ...(locked ? S.disabled : {}) }, onClick: onRefreshTokens,
                }, busy === 'tokenRefresh' ? '刷新中…' : '刷新'),
                h('button', {
                  type: 'button', disabled: locked, style: { ...S.btnAccent, ...(locked ? S.disabled : {}) }, onClick: onSendTokens,
                }, busy === 'tokenPush' ? '发送中…' : '立即发送'),
              ),
            ),
            tokensStatus.snapshot
              ? h(Breakdown, { tokens: tokensStatus.snapshot })
              : h('div', { style: S.empty }, '等待会话用量'),
            h(DataControls, {
              source: 'tokens', item: draft.data.tokens, disabled: locked,
              onToggle: checked => handleToggle('tokens', checked),
              onUpdate: patch => handleUpdate('tokens', patch),
            }),
            h('div', { style: S.meta }, '上次发送：' + timeText(tokensStatus.lastSentAt)),
            tokensStatus.lastError ? h('div', { style: S.errorText }, tokensStatus.lastError) : null,
          ),

          h('section', { style: S.card, 'aria-label': '今日 Token 数据' },
            h('div', { style: S.cardHead },
              h('span', { style: S.cardTitle }, '今日 Token 数据'),
              h(Badge, { tone: summaryStatus.active ? 'ok' : 'muted' }, summaryStatus.active ? '自动运行' : '未运行'),
              h('span', { style: S.spacer }),
              h('span', { style: S.count }, '全部会话 · 本地自然日'),
            ),
            h('div', { style: S.metricRow },
              h('span', { style: S.metric }, today ? formatTokens(today.tokens?.total) : '—'),
              h('span', { style: S.actions },
                h('button', {
                  type: 'button', disabled: locked, style: { ...S.btn, ...(locked ? S.disabled : {}) },
                  onClick: () => onUsageSummary(false),
                }, busy === 'usage' ? '读取中…' : '读取'),
                h('button', {
                  type: 'button', disabled: locked, style: { ...S.btnAccent, ...(locked ? S.disabled : {}) },
                  onClick: () => onUsageSummary(true),
                }, busy === 'usagePush' ? '发送中…' : '立即发送'),
              ),
            ),
            today ? h(Breakdown, { tokens: today.tokens }) : h('div', { style: S.empty }, '尚无今日数据'),
            h(DataControls, {
              source: 'summary', item: draft.data.summary, disabled: locked,
              onToggle: checked => handleToggle('summary', checked),
              onUpdate: patch => handleUpdate('summary', patch),
            }),
            h('div', { style: S.meta },
              (usageSummary ? '更新 ' + timeText(usageSummary.computedAt) : '尚未读取')
              + (usageSummary ? ' · 扫描 ' + formatInt(coverage.scanned) + ' / ' + formatInt(coverage.total) + ' 个会话' : ''),
            ),
            coverage.partial
              ? h('div', { style: S.errorText }, formatInt(coverage.failed) + ' 个会话读取失败，结果不完整；不会自动推送。')
              : null,
            summaryStatus.lastError ? h('div', { style: S.errorText }, '自动检查：' + summaryStatus.lastError) : null,
          ),

          h('section', { style: S.card, 'aria-label': '官方额度' },
            h('div', { style: S.cardHead },
              h('span', { style: S.cardTitle }, '官方额度'),
              h(Badge, { tone: balanceMeta.tone }, balanceMeta.label),
              balanceStatus.querying ? h(Badge, { tone: 'muted' }, '查询中') : null,
            ),
            h('div', { style: S.metricRow },
              h('span', { style: S.metric }, balanceStatus.snapshot ? formatMoney(balanceStatus.snapshot.currency, balanceStatus.snapshot.total) : '—'),
              h('span', { style: S.metricUnit }, balanceStatus.snapshot ? '可用余额' : ''),
              h('span', { style: S.actions },
                h('button', {
                  type: 'button', disabled: locked, style: { ...S.btn, ...(locked ? S.disabled : {}) }, onClick: onRefreshBalance,
                }, busy === 'balance' ? '刷新中…' : '刷新'),
                h('button', {
                  type: 'button', disabled: locked, style: { ...S.btnAccent, ...(locked ? S.disabled : {}) }, onClick: onSendBalance,
                }, busy === 'balancePush' ? '发送中…' : '立即发送'),
              ),
            ),
            balanceStatus.snapshot
              ? h('div', { style: S.breakdown },
                  h('div', null, h('div', { style: S.miniLabel }, '充值余额'), h('div', { style: S.miniValue }, formatMoney(balanceStatus.snapshot.currency, balanceStatus.snapshot.toppedUp))),
                  h('div', null, h('div', { style: S.miniLabel }, '赠金余额'), h('div', { style: S.miniValue }, formatMoney(balanceStatus.snapshot.currency, balanceStatus.snapshot.bonus))),
                )
              : h('div', { style: S.empty },
                  balanceStatus.status === 'signedOut' ? '登录 DeepSeek 官方账户后可查看。'
                    : balanceStatus.status === 'unavailable' ? '当前 DSH 未提供官方账户服务。'
                      : '尚无官方额度数据。',
                ),
            h(DataControls, {
              source: 'balance', item: draft.data.balance, disabled: locked,
              onToggle: checked => handleToggle('balance', checked),
              onUpdate: patch => handleUpdate('balance', patch),
            }),
            h('div', { style: S.meta },
              '查询：' + timeText(balanceStatus.lastQueryAt) + ' · 发送：' + timeText(balanceStatus.lastSentAt),
              balanceStatus.usageUrl && /^https?:\/\//i.test(balanceStatus.usageUrl)
                ? h('a', { href: balanceStatus.usageUrl, target: '_blank', rel: 'noopener noreferrer', style: { ...S.link, marginLeft: 6 } }, '官方用量页 ↗')
                : null,
            ),
            balanceStatus.lastQueryError ? h('div', { style: S.errorText }, '查询：' + balanceStatus.lastQueryError) : null,
            balanceStatus.lastError ? h('div', { style: S.errorText }, balanceStatus.lastError) : null,
          ),
        ),

        h('div', { style: S.saveBar },
          h('button', { type: 'button', style: { ...S.btnPrimary, ...(locked ? S.disabled : {}) }, disabled: locked, onClick: onSave }, busy === 'save' ? '保存中…' : '保存设置'),
          h('button', { type: 'button', style: { ...S.btn, ...(locked ? S.disabled : {}) }, disabled: locked, onClick: onTest }, busy === 'test' ? '发送中…' : '发送测试通知'),
          h('span', { style: S.spacer }),
          dirty ? h('span', { style: S.dirty }, '有未保存的更改') : h('span', { style: S.saveState }, '已保存'),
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
