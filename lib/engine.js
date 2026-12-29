import { createHash } from 'node:crypto'
import {
  buildBalanceMessage,
  buildNotification,
  buildTokenMessage,
  addDecimals,
  cleanDetail,
  shortSession,
} from './format.js'
import { redact, sendPushme } from './pushme.js'
import { buildTodayUsageMessage } from './usage-summary.js'

const TURN_OUTCOMES = {
  completed: 'completed',
  error: 'failed',
  aborted: 'aborted',
  blocked: 'blocked',
  'max-tokens': 'maxTokens',
}

const MAX_HISTORY = 60
const MAX_RECENT_SENDS = 30
const MAX_TOOL_CALLS = 500
const MAX_TRACKED_SESSIONS = 200
const MAX_APPROVAL_CALLS = 500
const CUSTOM_MESSAGE_TYPES = ['text', 'markdown', 'html', 'url', 'data', 'markdata', 'chart', 'echarts', 'svg', 'note']
const MAX_CUSTOM_TITLE = 256
const MAX_CUSTOM_CONTENT = 200_000

function nonNegativeInt(value) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.floor(number) : 0
}

function normalizeWallets(wallets) {
  return wallets
    .filter(wallet => wallet && typeof wallet.currency === 'string' && typeof wallet.balance === 'string'
      && /^-?\d+(?:\.\d+)?$/.test(wallet.balance.trim()))
    .map(wallet => ({ currency: wallet.currency.trim().toUpperCase().slice(0, 12), balance: wallet.balance.trim() }))
}

/**
 * Combine the official top-up and bonus wallets per currency. The account
 * service may return several currencies; CNY is preferred for the single
 * numeric value a PushMe chart can carry, then USD, then the first currency.
 */
export function normalizeBalance(value, bonusWallets, now) {
  const toppedUp = normalizeWallets(Array.isArray(value) ? value : [])
  const bonus = normalizeWallets(Array.isArray(bonusWallets) ? bonusWallets : [])
  const currencies = [...new Set([...toppedUp, ...bonus].map(wallet => wallet.currency))]
  if (!currencies.length) return null
  const currency = currencies.includes('CNY') ? 'CNY' : currencies.includes('USD') ? 'USD' : currencies[0]
  const topUpAmounts = toppedUp.filter(wallet => wallet.currency === currency).map(wallet => wallet.balance)
  const bonusAmounts = bonus.filter(wallet => wallet.currency === currency).map(wallet => wallet.balance)
  const toppedUpTotal = addDecimals(topUpAmounts)
  const bonusTotal = addDecimals(bonusAmounts)
  const total = addDecimals([...topUpAmounts, ...bonusAmounts])
  if (!Number.isFinite(Number(total))) return null
  return { currency, total, toppedUp: toppedUpTotal, bonus: bonusTotal, updatedAt: now }
}

function errorText(error) {
  if (!error) return ''
  if (typeof error === 'string') return cleanDetail(error, 300)
  return cleanDetail(error.reason || error.message || error.code || error.name || String(error), 300)
}

function snapshotChanged(a, b) {
  return !a || !b || a.currency !== b.currency || a.total !== b.total || a.toppedUp !== b.toppedUp || a.bonus !== b.bonus
}

/**
 * Host-side push scheduler. It has no timers of its own except those returned
 * by `setTimer`, performs no work when disabled or without a key, and stores
 * only derived counters and wallet totals (never prompts, messages or keys).
 */
export class PushmeEngine {
  constructor(options = {}) {
    if (!options.store) throw new TypeError('PushmeEngine requires a config store')
    this.store = options.store
    this.send = options.send || sendPushme
    this.getAccount = options.getAccount || (() => null)
    this.getVersion = options.getVersion || (() => '0.0.0')
    this.getSessionTitle = options.getSessionTitle || (() => '')
    this.now = options.now || (() => Date.now())
    this.setTimer = options.setTimer || ((callback, ms) => setTimeout(callback, ms))
    this.clearTimer = options.clearTimer || (handle => clearTimeout(handle))
    this.logger = options.logger || null
    this.collectUsageSummary = options.collectUsageSummary || null
    this.saveSummaryState = options.saveSummaryState || null
    this.config = this.store.get()
    this.started = false
    this.disposed = false
    this.deliveryEpoch = 0
    this.accountEpoch = 0
    this.recentSends = []
    this.lastSeq = new Map()
    this.toolCalls = new Map()
    this.approvalCalls = new Set()
    this.token = {
      snapshot: null,
      history: [],
      lastSentAt: 0,
      lastAttemptAt: 0,
      lastDeliveredSignature: null,
      lastError: null,
      timer: null,
      inFlight: false,
      consecutiveFailures: 0,
    }
    this.balance = {
      snapshot: null,
      history: [],
      lastSentAt: 0,
      lastAttemptAt: 0,
      lastDeliveredSignature: null,
      lastError: null,
      sendTimer: null,
      pollTimer: null,
      inFlight: false,
      queryInFlight: null,
      lastQueryAt: 0,
      lastQueryError: null,
      status: 'idle',
      usageUrl: null,
      consecutiveFailures: 0,
    }
    this.summary = {
      lastSummary: null,
      lastCheckedAt: 0,
      lastSentAt: 0,
      lastAttemptAt: 0,
      lastDeliveredSignature: null,
      lastError: null,
      timer: null,
      inFlight: false,
      consecutiveFailures: 0,
    }
  }

  _hasKey() {
    return Boolean(this.config.pushKey.trim())
  }

  _manualSendGate(label) {
    if (this.disposed || !this.config.enabled) {
      return { ok: false, error: `自动推送已关闭，未发送${label}。`, code: 'DISABLED' }
    }
    if (!this.config.pushKey.trim()) {
      return { ok: false, error: '请先填写并保存 PushMe Push Key；未配置时不会发送。', code: 'NO_KEY' }
    }
    return null
  }

  _tokenActive() {
    return !this.disposed && this.config.enabled && this._hasKey() && this.config.data.tokens.enabled
  }

  _balanceActive() {
    return !this.disposed && this.config.enabled && this._hasKey() && this.config.data.balance.enabled
  }

  _summaryActive() {
    return !this.disposed && this.config.enabled && this._hasKey()
      && this.config.data.summary.enabled && typeof this.collectUsageSummary === 'function'
  }

  _summaryFingerprint() {
    return createHash('sha256')
      .update(JSON.stringify(['usage-chart-v1', this.config.endpoint || '', this.config.pushKey, this.config.group || '']))
      .digest('hex')
  }

  _summaryMessageSignature(message) {
    return createHash('sha256')
      .update(JSON.stringify([message.type, message.title, message.content, this.config.group || '']))
      .digest('hex')
  }

  _summaryStateSnapshot() {
    const state = this.summary
    return {
      fingerprint: this._summaryFingerprint(),
      lastCheckedAt: state.lastCheckedAt,
      lastSentAt: state.lastSentAt,
      lastAttemptAt: state.lastAttemptAt,
      lastDeliveredSignature: state.lastDeliveredSignature,
    }
  }

  /** Restore only delivery metadata for the same destination and key. */
  restoreSummaryState(value) {
    if (!value || value.fingerprint !== this._summaryFingerprint()) return false
    const stamp = input => Number.isSafeInteger(input) && input >= 0 ? input : 0
    this.summary.lastCheckedAt = stamp(value.lastCheckedAt)
    this.summary.lastSentAt = stamp(value.lastSentAt)
    this.summary.lastAttemptAt = stamp(value.lastAttemptAt)
    this.summary.lastDeliveredSignature = typeof value.lastDeliveredSignature === 'string'
      ? value.lastDeliveredSignature
      : null
    return true
  }

  _persistSummaryState() {
    if (!this.saveSummaryState) return
    try {
      const pending = this.saveSummaryState(this._summaryStateSnapshot())
      Promise.resolve(pending).catch(error => {
        this.logger?.warn?.('[dsh-pushme] could not persist summary delivery state:', error?.message || error)
      })
    } catch (error) {
      this.logger?.warn?.('[dsh-pushme] could not persist summary delivery state:', error?.message || error)
    }
  }

  _tokenDesiredSignature() {
    const snap = this.token.snapshot
    if (!snap) return null
    const cfg = this.config.data.tokens
    return `${this.config.group || ''}|${cfg.format}|${cfg.points}|${snap.sessionId}|${snap.total}|${snap.uncachedInput}|${snap.output}|${snap.cacheRead}|${snap.cacheWrite}`
  }

  _tokenNeeded() {
    const signature = this._tokenDesiredSignature()
    return Boolean(signature && signature !== this.token.lastDeliveredSignature)
  }

  _balanceDesiredSignature() {
    const snap = this.balance.snapshot
    if (!snap) return null
    const cfg = this.config.data.balance
    return `${this.config.group || ''}|${cfg.format}|${cfg.points}|${snap.currency}|${snap.total}|${snap.toppedUp}|${snap.bonus}`
  }

  _balanceNeeded() {
    const signature = this._balanceDesiredSignature()
    return Boolean(signature && signature !== this.balance.lastDeliveredSignature)
  }

  _clearTokenTimer() {
    if (this.token.timer !== null) {
      this.clearTimer(this.token.timer)
      this.token.timer = null
    }
  }

  _clearBalanceSendTimer() {
    if (this.balance.sendTimer !== null) {
      this.clearTimer(this.balance.sendTimer)
      this.balance.sendTimer = null
    }
  }

  _clearBalancePollTimer() {
    if (this.balance.pollTimer !== null) {
      this.clearTimer(this.balance.pollTimer)
      this.balance.pollTimer = null
    }
  }

  _clearSummaryTimer() {
    if (this.summary.timer !== null) {
      this.clearTimer(this.summary.timer)
      this.summary.timer = null
    }
  }

  _scheduleSummary() {
    this._clearSummaryTimer()
    if (!this._summaryActive() || this.summary.inFlight) return
    const interval = this.config.data.summary.intervalSec * 1000
    const last = Math.max(this.summary.lastCheckedAt, this.summary.lastSentAt, this.summary.lastAttemptAt)
    const delay = Math.max(0, last + interval - this.now())
    this.summary.timer = this.setTimer(() => {
      this.summary.timer = null
      void this._refreshSummary()
    }, delay)
  }

  _scheduleToken() {
    this._clearTokenTimer()
    if (!this._tokenActive() || !this._tokenNeeded()) return
    const interval = this.config.data.tokens.intervalSec * 1000
    // Both success and failure start a new cooldown: a failed send is retried
    // no sooner than one configured interval, and bursts collapse to latest.
    const delay = Math.max(0, Math.max(this.token.lastSentAt, this.token.lastAttemptAt) + interval - this.now())
    this.token.timer = this.setTimer(() => {
      this.token.timer = null
      void this._flushTokens()
    }, delay)
  }

  _scheduleBalancePoll() {
    this._clearBalancePollTimer()
    if (!this._balanceActive()) return
    const interval = this.config.data.balance.intervalSec * 1000
    const delay = this.balance.lastQueryAt ? Math.max(0, this.balance.lastQueryAt + interval - this.now()) : 0
    this.balance.pollTimer = this.setTimer(() => {
      this.balance.pollTimer = null
      void this._pollBalance()
    }, delay)
  }

  _scheduleBalanceSend() {
    this._clearBalanceSendTimer()
    if (!this._balanceActive() || !this._balanceNeeded()) return
    const interval = this.config.data.balance.intervalSec * 1000
    const delay = Math.max(0, Math.max(this.balance.lastSentAt, this.balance.lastAttemptAt) + interval - this.now())
    this.balance.sendTimer = this.setTimer(() => {
      this.balance.sendTimer = null
      void this._flushBalance()
    }, delay)
  }

  start() {
    if (this.started || this.disposed) return
    this.started = true
    this.config = this.store.get()
    this._scheduleToken()
    this._scheduleBalancePoll()
    this._scheduleBalanceSend()
    this._scheduleSummary()
  }

  dispose() {
    this.disposed = true
    this._clearTokenTimer()
    this._clearBalanceSendTimer()
    this._clearBalancePollTimer()
    this._clearSummaryTimer()
    this.lastSeq.clear()
    this.toolCalls.clear()
    this.approvalCalls.clear()
  }

  _errorText(error) {
    const key = this.config.pushKey
    const raw = error?.message || error?.code || String(error || '未知错误')
    return redact(String(raw), key) || '未知错误'
  }

  _recordSend(kind, title, ok, error) {
    const entry = { at: this.now(), kind, title: cleanDetail(title, 100), ok }
    if (!ok) {
      entry.error = this._errorText(error)
      if (error?.code) entry.code = cleanDetail(error.code, 40)
    }
    this.recentSends.unshift(entry)
    if (this.recentSends.length > MAX_RECENT_SENDS) this.recentSends.length = MAX_RECENT_SENDS
  }

  /**
   * A tokenUsage projection changed. Only cumulative counters are accepted;
   * rapid changes overwrite one pending snapshot and never queue sends.
   */
  updateTokenUsage(sessionId, totals) {
    if (this.disposed || !totals) return
    const snapshot = {
      sessionId: typeof sessionId === 'string' ? sessionId : String(sessionId ?? ''),
      uncachedInput: nonNegativeInt(totals.uncachedInputTokens),
      output: nonNegativeInt(totals.outputTokens),
      cacheRead: nonNegativeInt(totals.cacheReadTokens),
      cacheWrite: nonNegativeInt(totals.cacheWriteTokens),
    }
    snapshot.total = snapshot.uncachedInput + snapshot.output + snapshot.cacheRead + snapshot.cacheWrite
    if (snapshot.total <= 0) return
    const previous = this.token.snapshot
    if (previous && previous.sessionId === snapshot.sessionId && previous.total === snapshot.total
      && previous.uncachedInput === snapshot.uncachedInput && previous.output === snapshot.output
      && previous.cacheRead === snapshot.cacheRead && previous.cacheWrite === snapshot.cacheWrite) return
    if (previous && previous.sessionId !== snapshot.sessionId) {
      // Trend points belong to one session. Keep the send cooldown, but do not
      // mix another session's totals into this session's chart.
      this.token.history = []
      this.token.lastDeliveredSignature = null
    }
    snapshot.updatedAt = this.now()
    this.token.snapshot = snapshot
    this._scheduleToken()
  }

  async _flushTokens({ force = false } = {}) {
    const state = this.token
    if (this.disposed || state.inFlight) {
      return { ok: false, error: '当前会话 Token 正在发送，请稍后重试。', code: 'BUSY' }
    }
    if (!force && (!this._tokenActive() || !this._tokenNeeded())) return
    const blocked = force ? this._manualSendGate('当前会话 Token') : null
    if (blocked) return blocked
    if (!state.snapshot) {
      return { ok: false, error: '尚未收到当前会话 Token 用量，请先开始或刷新一个会话。', code: 'NO_DATA' }
    }
    const cfg = this.config.data.tokens
    const snapshot = { ...state.snapshot }
    const signature = this._tokenDesiredSignature()
    const epoch = this.deliveryEpoch
    let message
    try {
      message = buildTokenMessage(cfg.format, snapshot, state.history, cfg.points, cfg.chartType)
    } catch (error) {
      state.lastAttemptAt = this.now()
      state.lastError = this._errorText(error)
      this._recordSend('tokens', 'DSH Token 消耗', false, error)
      this._scheduleToken()
      return { ok: false, error: state.lastError, code: error?.code || 'BUILD_FAILED' }
    }
    state.inFlight = true
    try {
      await this.send(this.config, message)
      this._recordSend('tokens', message.title, true)
      if (epoch !== this.deliveryEpoch || this.disposed) return { ok: true }
      const at = this.now()
      state.lastSentAt = at
      state.lastAttemptAt = at
      state.lastDeliveredSignature = signature
      state.lastError = null
      state.consecutiveFailures = 0
      const last = state.history[state.history.length - 1]
      // A send that completes after a session switch must not add the old
      // session's total to the new session's trend.
      if (state.snapshot?.sessionId === snapshot.sessionId
        && (!last || last.at !== snapshot.updatedAt)) state.history.push({ value: snapshot.total, at: snapshot.updatedAt })
      if (state.history.length > MAX_HISTORY) state.history.splice(0, state.history.length - MAX_HISTORY)
      return { ok: true }
    } catch (error) {
      this._recordSend('tokens', message.title, false, error)
      if (epoch !== this.deliveryEpoch || this.disposed) {
        return { ok: false, error: this._errorText(error), code: error?.code || 'SEND_FAILED' }
      }
      state.lastAttemptAt = this.now()
      state.lastError = this._errorText(error)
      state.consecutiveFailures += 1
      this.logger?.warn?.('[dsh-pushme] token push failed:', state.lastError)
      return { ok: false, error: state.lastError, code: error?.code || 'SEND_FAILED' }
    } finally {
      state.inFlight = false
      if (!this.disposed) this._scheduleToken()
    }
  }

  /** Send the latest session snapshot immediately, bypassing dedupe and interval. */
  async sendTokensNow() {
    const blocked = this._manualSendGate('当前会话 Token')
    if (blocked) return blocked
    if (this.token.inFlight) {
      return { ok: false, error: '当前会话 Token 正在发送，请稍后重试。', code: 'BUSY' }
    }
    if (!this.token.snapshot) {
      return { ok: false, error: '尚未收到当前会话 Token 用量，请先开始或刷新一个会话。', code: 'NO_DATA' }
    }
    return this._flushTokens({ force: true })
  }

  /**
   * Query the official wallet through DSH's account service. A failed query
   * never turns into a zero balance and never erases the last good snapshot.
   */
  async _queryBalance(epoch) {
    const state = this.balance
    const service = this.getAccount()
    if (!service || typeof service.getBalance !== 'function') {
      state.status = 'unavailable'
      state.lastQueryError = '当前 DSH 版本未提供官方账户余额服务。'
      return
    }
    let accountState = null
    if (typeof service.getState === 'function') {
      try {
        accountState = await service.getState()
        if (epoch !== this.accountEpoch || this.disposed) return
        if (accountState?.links?.usageUrl) state.usageUrl = String(accountState.links.usageUrl)
      } catch {
        // getBalance below is authoritative; a state read failure is not a
        // zero balance and does not need to block the query.
      }
    }
    if (accountState?.status === 'signed-out') {
      state.status = 'signedOut'
      state.lastQueryError = null
      return
    }
    const metadata = {
      version: String(this.getVersion() || '0.0.0'),
      locale: 'zh-CN',
      timezoneOffsetSeconds: -new Date(this.now()).getTimezoneOffset() * 60,
    }
    let result
    try {
      result = await service.getBalance(metadata)
    } catch (error) {
      if (epoch !== this.accountEpoch || this.disposed) return
      state.status = 'failed'
      state.lastQueryError = this._errorText(error)
      return
    }
    if (epoch !== this.accountEpoch || this.disposed) return
    if (result === null) {
      state.status = 'signedOut'
      state.lastQueryError = null
      return
    }
    if (!result || result.status !== 'ready') {
      state.status = 'failed'
      state.lastQueryError = '官方账户暂时无法提供余额，请稍后再试。'
      return
    }
    const fresh = normalizeBalance(result.value, result.bonusWallets, this.now())
    if (!fresh) {
      state.status = 'empty'
      state.lastQueryError = '官方账户未返回可显示的钱包余额。'
      return
    }
    const changed = snapshotChanged(state.snapshot, fresh)
    state.snapshot = changed ? fresh : { ...state.snapshot }
    state.status = 'ok'
    state.lastQueryError = null
  }

  async _pollBalance() {
    if (this.disposed) return
    if (this.balance.queryInFlight) return this.balance.queryInFlight
    const epoch = this.accountEpoch
    const run = this._queryBalance(epoch)
    this.balance.queryInFlight = run
    try {
      await run
    } finally {
      if (this.balance.queryInFlight === run) this.balance.queryInFlight = null
      if (!this.disposed) {
        if (epoch === this.accountEpoch) this.balance.lastQueryAt = this.now()
        this._scheduleBalancePoll()
        this._scheduleBalanceSend()
      }
    }
  }

  /** Manual UI refresh: query now, but still honor the send interval. */
  async refreshBalance() {
    await this._pollBalance()
  }

  async _flushBalance({ force = false, locked = false } = {}) {
    const state = this.balance
    if (this.disposed) return { ok: false, error: '插件已停止，未发送官方额度。', code: 'DISPOSED' }
    if (!locked && state.inFlight) {
      return { ok: false, error: '官方额度正在发送，请稍后重试。', code: 'BUSY' }
    }
    if (!force && (!this._balanceActive() || !this._balanceNeeded())) return
    const blocked = force ? this._manualSendGate('官方额度') : null
    if (blocked) return blocked
    if (!state.snapshot) {
      return { ok: false, error: '尚无官方额度数据，请先刷新余额。', code: 'NO_DATA' }
    }
    const cfg = this.config.data.balance
    const snapshot = { ...state.snapshot }
    const signature = this._balanceDesiredSignature()
    const epoch = this.deliveryEpoch
    let message
    try {
      message = buildBalanceMessage(cfg.format, snapshot, state.history, cfg.points, cfg.chartType)
    } catch (error) {
      state.lastAttemptAt = this.now()
      state.lastError = this._errorText(error)
      this._recordSend('balance', 'DSH 官方余额', false, error)
      if (!locked) this._scheduleBalanceSend()
      return { ok: false, error: state.lastError, code: error?.code || 'BUILD_FAILED' }
    }
    if (!locked) state.inFlight = true
    try {
      await this.send(this.config, message)
      this._recordSend('balance', message.title, true)
      if (epoch !== this.deliveryEpoch || this.disposed) return { ok: true }
      const at = this.now()
      state.lastSentAt = at
      state.lastAttemptAt = at
      state.lastDeliveredSignature = signature
      state.lastError = null
      state.consecutiveFailures = 0
      const last = state.history[state.history.length - 1]
      if (!last || last.at !== snapshot.updatedAt) state.history.push({ value: Number(snapshot.total), at: snapshot.updatedAt })
      if (state.history.length > MAX_HISTORY) state.history.splice(0, state.history.length - MAX_HISTORY)
      return { ok: true }
    } catch (error) {
      this._recordSend('balance', message.title, false, error)
      if (epoch !== this.deliveryEpoch || this.disposed) {
        return { ok: false, error: this._errorText(error), code: error?.code || 'SEND_FAILED' }
      }
      state.lastAttemptAt = this.now()
      state.lastError = this._errorText(error)
      state.consecutiveFailures += 1
      this.logger?.warn?.('[dsh-pushme] balance push failed:', state.lastError)
      return { ok: false, error: state.lastError, code: error?.code || 'SEND_FAILED' }
    } finally {
      if (!locked) {
        state.inFlight = false
        if (!this.disposed) this._scheduleBalanceSend()
      }
    }
  }

  /** Query the official wallet, then send it immediately without dedupe or interval checks. */
  async sendBalanceNow() {
    const state = this.balance
    const blocked = this._manualSendGate('官方额度')
    if (blocked) return blocked
    if (state.inFlight) {
      return { ok: false, error: '官方额度正在发送，请稍后重试。', code: 'BUSY' }
    }
    state.inFlight = true
    try {
      await this._pollBalance()
      if (this.disposed) {
        return { ok: false, error: '插件已停止，未发送官方额度。', code: 'DISPOSED' }
      }
      if (state.status !== 'ok' || !state.snapshot) {
        return {
          ok: false,
          error: state.lastQueryError || (state.status === 'signedOut'
            ? '尚未登录 DeepSeek 官方账户，未发送官方额度。'
            : '官方账户暂时无法提供余额，未发送官方额度。'),
          code: state.status === 'signedOut' ? 'SIGNED_OUT' : 'NO_DATA',
        }
      }
      return await this._flushBalance({ force: true, locked: true })
    } finally {
      state.inFlight = false
      if (!this.disposed) this._scheduleBalanceSend()
    }
  }

  async _sendNotification(kind, detail) {
    const cfg = this.config
    if (this.disposed || !cfg.enabled || !this._hasKey() || !cfg.notifications[kind]) return
    let message
    try {
      let sessionTitle = ''
      if (detail?.sessionId) {
        try {
          sessionTitle = cleanDetail(this.getSessionTitle(String(detail.sessionId), detail.session), 80)
        } catch {
          sessionTitle = ''
        }
      }
      message = buildNotification(kind, { ...detail, sessionTitle }, cfg.notificationType)
    } catch (error) {
      this._recordSend(`notify:${kind}`, '', false, error)
      return
    }
    try {
      await this.send(cfg, message)
      this._recordSend(`notify:${kind}`, message.title, true)
    } catch (error) {
      this._recordSend(`notify:${kind}`, message.title, false, error)
      this.logger?.warn?.(`[dsh-pushme] ${kind} notification failed:`, this._errorText(error))
    }
  }

  _notifyApproval(sessionId, callId, detail) {
    const cfg = this.config
    if (this.disposed || !cfg.enabled || !this._hasKey() || !cfg.notifications.approval) return false
    const key = callId === undefined || callId === null || callId === ''
      ? null
      : this._callKey(sessionId, String(callId))
    if (key !== null && this.approvalCalls.has(key)) return false
    if (key !== null) {
      if (this.approvalCalls.size >= MAX_APPROVAL_CALLS) {
        this.approvalCalls.delete(this.approvalCalls.values().next().value)
      }
      this.approvalCalls.add(key)
    }
    void this._sendNotification('approval', { ...detail, sessionId })
    return true
  }

  /**
   * DSH 0.4 permission plugins (including computer-use) present authorization
   * through the generic user-questions waterfall instead of approval/asked.
   * Observe the request without claiming it, so the normal DSH answerer still
   * handles the prompt. Only explicit approval intents are notifications here;
   * ordinary ask_user_question prompts keep their existing tool-call path.
   */
  notifyUserQuestionRequest(request) {
    if (this.disposed || !request || !Array.isArray(request.questions)) return false
    const question = request.questions.find(item => item?.intent?.kind === 'approval')
    if (!question) return false
    const sessionId = request.agent?.id === undefined ? '' : String(request.agent.id)
    const callId = request.wait?.callId ?? question.intent?.callId
    const tool = cleanDetail(question.intent?.subject?.name || question.header || '权限请求', 100)
    const reason = cleanDetail(question.question || question.intent?.display?.question?.en || '', 300)
    return this._notifyApproval(sessionId, callId, {
      tool,
      reason,
      session: request.agent?.session ?? request.agent,
    })
  }

  _rememberSeq(sessionId, seq) {
    if (!Number.isInteger(seq)) return true
    const last = this.lastSeq.get(sessionId)
    if (last !== undefined && seq <= last) return false
    if (!this.lastSeq.has(sessionId) && this.lastSeq.size >= MAX_TRACKED_SESSIONS) {
      this.lastSeq.delete(this.lastSeq.keys().next().value)
    }
    this.lastSeq.set(sessionId, seq)
    return true
  }

  _callKey(sessionId, callId) {
    return `${sessionId}\u0000${callId}`
  }

  _rememberToolCall(key, name) {
    if (!this.toolCalls.has(key) && this.toolCalls.size >= MAX_TOOL_CALLS) {
      this.toolCalls.delete(this.toolCalls.keys().next().value)
    }
    this.toolCalls.set(key, name)
  }

  /** Subscribe this to DSH's `session/event` hook in lib/index.js. */
  handleSessionEvent(session, event) {
    if (this.disposed || !session || !event || typeof event.type !== 'string') return
    const sessionId = String(session.id ?? '')
    if (!this._rememberSeq(sessionId, event.seq)) return
    const data = event.data && typeof event.data === 'object' ? event.data : {}
    const callKey = data.callId !== undefined ? this._callKey(sessionId, String(data.callId)) : null

    if (event.type === 'tool/call') {
      const name = typeof data.name === 'string' ? data.name : '未知工具'
      const known = callKey !== null && this.toolCalls.has(callKey)
      if (callKey !== null) this._rememberToolCall(callKey, name)
      if (name === 'ask_user_question' && !known) {
        void this._sendNotification('question', { sessionId, session })
      }
      return
    }

    if (event.type === 'approval/asked') {
      const tool = this.toolCalls.get(this._callKey(sessionId, String(data.callId)))
        || data.toolName || '未知工具'
      this._notifyApproval(sessionId, data.callId, { tool, reason: data.reason, session })
      return
    }

    if (event.type === 'tool/result') {
      const tool = (callKey !== null && this.toolCalls.get(callKey)) || '未知工具'
      if (callKey !== null) this.toolCalls.delete(callKey)
      const failed = Boolean(data.error) || data.message?.isError === true
      if (failed) {
        void this._sendNotification('toolFailed', { tool, error: errorText(data.error) || '工具返回错误', sessionId, session })
      }
      return
    }

    if (event.type === 'turn/start') {
      void this._sendNotification('started', { sessionId, session })
      return
    }

    if (event.type === 'turn/end') {
      const reason = data.reason
      const kind = reason && typeof reason === 'object' ? TURN_OUTCOMES[reason.kind] : undefined
      if (!kind) return
      if (kind === 'failed') {
        void this._sendNotification(kind, { error: errorText(reason.error), sessionId, session })
      } else if (kind === 'aborted') {
        void this._sendNotification(kind, { reason: reason.reason?.kind, sessionId, session })
      } else {
        void this._sendNotification(kind, { sessionId, session })
      }
    }
  }

  /**
   * Apply a validated settings object that has just been stored. Changing the
   * destination (key, endpoint, or PushMe group) resets delivery markers so
   * the new destination receives current data; bursts in between are still
   * coalesced and rate-limited.
   */
  updateConfig(previousOrNext, maybeNext) {
    const previous = maybeNext === undefined ? this.config : previousOrNext
    const next = maybeNext === undefined ? previousOrNext : maybeNext
    this.config = next
    const oldKey = previous?.pushKey?.trim() || ''
    const newKey = next.pushKey.trim()
    const keyChanged = oldKey !== newKey
    const endpointChanged = (previous?.endpoint || '') !== (next.endpoint || '')
    const groupChanged = (previous?.group || '') !== (next.group || '')
    if (keyChanged || endpointChanged || groupChanged) {
      this.deliveryEpoch += 1
      this.token.lastDeliveredSignature = null
      this.token.lastSentAt = 0
      this.token.lastAttemptAt = 0
      this.token.lastError = null
      this.token.consecutiveFailures = 0
      this.token.history = []
      this.balance.lastDeliveredSignature = null
      this.balance.lastSentAt = 0
      this.balance.lastAttemptAt = 0
      this.balance.lastError = null
      this.balance.consecutiveFailures = 0
      this.balance.history = []
      this._clearSummaryTimer()
      this.summary.lastDeliveredSignature = null
      this.summary.lastCheckedAt = 0
      this.summary.lastSentAt = 0
      this.summary.lastAttemptAt = 0
      this.summary.lastError = null
      this.summary.consecutiveFailures = 0
      this.summary.lastSummary = null
      this.toolCalls.clear()
      this.approvalCalls.clear()
      if (this.started) this._persistSummaryState()
    }
    if (keyChanged) {
      this.accountEpoch += 1
      this.balance.snapshot = null
      this.balance.status = 'idle'
      this.balance.usageUrl = null
      this.balance.lastQueryAt = 0
      this.balance.lastQueryError = null
    }
    this._scheduleToken()
    this._scheduleBalancePoll()
    this._scheduleBalanceSend()
    this._scheduleSummary()
  }

  /**
   * Automatic usage check. Today's numeric total is recalculated from the
   * session logs every interval; no derived usage cache is kept. The selected
   * PushMe data format is sent only after a successful delivery of a new
   * signature. Unchanged data on the same day is silent. Failures wait one full
   * interval and retry because the delivered signature is unchanged.
   */
  async _refreshSummary() {
    const state = this.summary
    if (!this._summaryActive() || state.inFlight) return
    state.inFlight = true
    const epoch = this.deliveryEpoch
    try {
      let summary
      try {
        summary = await this.collectUsageSummary()
      } catch (error) {
        if (this.disposed) return
        const at = this.now()
        state.lastCheckedAt = at
        state.lastAttemptAt = at
        state.lastError = this._errorText(error)
        state.consecutiveFailures += 1
        this.logger?.warn?.('[dsh-pushme] usage summary scan failed:', state.lastError)
        this._persistSummaryState()
        return
      }
      if (this.disposed || epoch !== this.deliveryEpoch) return
      state.lastSummary = summary
      if (summary?.coverage?.partial) {
        const at = this.now()
        state.lastCheckedAt = at
        state.lastAttemptAt = at
        state.lastError = '部分会话日志读取失败，本次未自动推送今日 Token 用量。'
        state.consecutiveFailures += 1
        this._persistSummaryState()
        return
      }
      const cfg = this.config
      let usageMessage
      try {
        usageMessage = buildTodayUsageMessage(summary, cfg.data.summary.format, cfg.data.summary.chartType)
      } catch (error) {
        const at = this.now()
        state.lastCheckedAt = at
        state.lastAttemptAt = at
        state.lastError = this._errorText(error)
        state.consecutiveFailures += 1
        this._recordSend('usageChartAuto', '', false, error)
        this._persistSummaryState()
        return
      }
      const signature = this._summaryMessageSignature(usageMessage)
      if (signature === state.lastDeliveredSignature) {
        state.lastCheckedAt = this.now()
        state.lastError = null
        state.consecutiveFailures = 0
        this._persistSummaryState()
        return
      }
      let delivered = false
      let failure = null
      try {
        await this.send(cfg, usageMessage)
        this._recordSend('usageChartAuto', usageMessage.title, true)
        if (epoch === this.deliveryEpoch && !this.disposed) {
          state.lastDeliveredSignature = signature
          delivered = true
        }
      } catch (error) {
        this._recordSend('usageChartAuto', usageMessage.title, false, error)
        if (epoch === this.deliveryEpoch && !this.disposed) failure = error
      }
      if (epoch !== this.deliveryEpoch || this.disposed) return
      const at = this.now()
      state.lastCheckedAt = at
      state.lastAttemptAt = at
      if (delivered) state.lastSentAt = at
      if (failure) {
        state.lastError = this._errorText(failure)
        state.consecutiveFailures += 1
        this.logger?.warn?.('[dsh-pushme] usage summary push failed:', state.lastError)
      } else {
        state.lastError = null
        state.consecutiveFailures = 0
      }
      this._persistSummaryState()
    } finally {
      state.inFlight = false
      if (!this.disposed) this._scheduleSummary()
    }
  }

  /**
   * Generic sender for other plugins and the optional model tool. All PushMe
   * message types are accepted here; model-facing validation is narrower.
   */
  async sendCustom(input) {
    const cfg = this.config
    if (this.disposed || !cfg.enabled) {
      return { ok: false, error: '自动推送已关闭，未发送消息。', code: 'DISABLED' }
    }
    if (!cfg.pushKey.trim()) {
      return { ok: false, error: '请先填写并保存 PushMe Push Key；未配置时不会发送。', code: 'NO_KEY' }
    }
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
      return { ok: false, error: '消息必须是 { title, content, type } 对象。', code: 'INVALID_MESSAGE' }
    }
    const type = input.type === undefined ? 'text' : input.type
    if (typeof type !== 'string' || !CUSTOM_MESSAGE_TYPES.includes(type)) {
      return { ok: false, error: `type 必须是 ${CUSTOM_MESSAGE_TYPES.join(', ')} 之一。`, code: 'INVALID_MESSAGE' }
    }
    if (input.title !== undefined && typeof input.title !== 'string') {
      return { ok: false, error: 'title 必须是字符串。', code: 'INVALID_MESSAGE' }
    }
    if (input.content !== undefined && typeof input.content !== 'string') {
      return { ok: false, error: 'content 必须是字符串。', code: 'INVALID_MESSAGE' }
    }
    const title = input.title ?? ''
    const content = input.content ?? ''
    if (!title.trim() && !content.trim()) {
      return { ok: false, error: 'title 和 content 不能同时为空。', code: 'INVALID_MESSAGE' }
    }
    if (title.length > MAX_CUSTOM_TITLE || content.length > MAX_CUSTOM_CONTENT) {
      return { ok: false, error: `title 最多 ${MAX_CUSTOM_TITLE} 字符，content 最多 ${MAX_CUSTOM_CONTENT} 字符。`, code: 'INVALID_MESSAGE' }
    }
    const message = { type, title, content }
    try {
      await this.send(cfg, message)
      this._recordSend('custom', title || 'PushMe 自定义消息', true)
      return { ok: true, type, title }
    } catch (error) {
      this._recordSend('custom', title || 'PushMe 自定义消息', false, error)
      return { ok: false, error: this._errorText(error), code: error?.code || 'SEND_FAILED' }
    }
  }

  async sendTest() {
    const cfg = this.config
    // `send` is replaceable for tests and embedding. Keep the same hard gate
    // here as in the production transport, before even calling a custom sender.
    if (this.disposed || !cfg.enabled) {
      return { ok: false, error: '自动推送已关闭，未发送测试通知。', code: 'DISABLED' }
    }
    if (!cfg.pushKey.trim()) {
      return { ok: false, error: '请先填写并保存 PushMe Push Key；未配置时不会发送。', code: 'NO_KEY' }
    }
    const markdown = cfg.notificationType === 'markdown'
    const message = {
      title: '[i] DSH PushMe 测试',
      content: markdown
        ? '**DeepSeek Harness**\n\nPushMe 测试通知。\n\n任务状态、Token 消耗与官方余额可在插件设置中分别开启。'
        : 'DeepSeek Harness\nPushMe 测试通知。\n任务状态、Token 消耗与官方余额可在插件设置中分别开启。',
      type: cfg.notificationType,
    }
    try {
      await this.send(cfg, message)
      this._recordSend('test', message.title, true)
      return { ok: true }
    } catch (error) {
      this._recordSend('test', message.title, false, error)
      return { ok: false, error: this._errorText(error), code: error?.code || 'SEND_FAILED' }
    }
  }

  /** Manually push today's usage; a successful manual send also becomes the automatic delivery baseline. */
  async sendUsageSummary(summary) {
    const cfg = this.config
    const state = this.summary
    if (this.disposed || !cfg.enabled) {
      return { ok: false, error: '自动推送已关闭，未发送今日 Token 用量。', code: 'DISABLED' }
    }
    if (!cfg.pushKey.trim()) {
      return { ok: false, error: '请先填写并保存 PushMe Push Key；未配置时不会发送。', code: 'NO_KEY' }
    }
    if (summary?.coverage?.partial) {
      return { ok: false, error: '部分会话日志读取失败，未推送不完整的今日 Token 用量。', code: 'INCOMPLETE' }
    }
    // Share the automatic scan's in-flight slot. Without this, a manual send
    // and an automatic send can overlap and leave the wrong signature as the
    // deduplication baseline for the next automatic check.
    if (state.inFlight) {
      return { ok: false, error: '今日用量正在检查或推送，请稍后重试。', code: 'BUSY' }
    }
    state.inFlight = true
    try {
      let usageMessage
      const epoch = this.deliveryEpoch
      try {
        usageMessage = buildTodayUsageMessage(summary, cfg.data.summary.format, cfg.data.summary.chartType)
      } catch (error) {
        this._recordSend('usageChart', '', false, error)
        return { ok: false, error: this._errorText(error), code: 'BUILD_FAILED' }
      }
      const signature = this._summaryMessageSignature(usageMessage)
      let delivered = false
      let failure = null
      try {
        await this.send(cfg, usageMessage)
        this._recordSend('usageChart', usageMessage.title, true)
        if (epoch === this.deliveryEpoch && !this.disposed) {
          state.lastDeliveredSignature = signature
          delivered = true
        }
      } catch (error) {
        this._recordSend('usageChart', usageMessage.title, false, error)
        if (epoch === this.deliveryEpoch && !this.disposed) failure = error
      }
      if (epoch === this.deliveryEpoch && !this.disposed) {
        const at = this.now()
        state.lastSummary = summary
        state.lastCheckedAt = at
        state.lastAttemptAt = at
        if (delivered) state.lastSentAt = at
        if (failure) {
          state.lastError = this._errorText(failure)
          state.consecutiveFailures += 1
        } else {
          state.lastError = null
          state.consecutiveFailures = 0
        }
        this._persistSummaryState()
      }
      if (failure) {
        return {
          ok: false,
          error: this._errorText(failure),
          code: failure?.code || 'SEND_FAILED',
        }
      }
      return { ok: true }
    } finally {
      state.inFlight = false
      this._scheduleSummary()
    }
  }

  getStatus() {
    const cfg = this.config
    return {
      gate: { enabled: cfg.enabled, keyConfigured: this._hasKey() },
      tokens: {
        enabled: cfg.data.tokens.enabled,
        format: cfg.data.tokens.format,
        chartType: cfg.data.tokens.chartType,
        intervalSec: cfg.data.tokens.intervalSec,
        points: cfg.data.tokens.points,
        snapshot: this.token.snapshot ? { ...this.token.snapshot } : null,
        historyPoints: this.token.history.length,
        lastSentAt: this.token.lastSentAt || null,
        lastAttemptAt: this.token.lastAttemptAt || null,
        lastError: this.token.lastError,
        pending: this._tokenActive() && this._tokenNeeded(),
        inFlight: this.token.inFlight,
      },
      balance: {
        enabled: cfg.data.balance.enabled,
        format: cfg.data.balance.format,
        chartType: cfg.data.balance.chartType,
        intervalSec: cfg.data.balance.intervalSec,
        points: cfg.data.balance.points,
        status: this.balance.status,
        usageUrl: this.balance.usageUrl,
        snapshot: this.balance.snapshot ? { ...this.balance.snapshot } : null,
        historyPoints: this.balance.history.length,
        lastQueryAt: this.balance.lastQueryAt || null,
        lastQueryError: this.balance.lastQueryError,
        lastSentAt: this.balance.lastSentAt || null,
        lastAttemptAt: this.balance.lastAttemptAt || null,
        lastError: this.balance.lastError,
        pending: this._balanceActive() && this._balanceNeeded(),
        inFlight: this.balance.inFlight,
        querying: Boolean(this.balance.queryInFlight),
      },
      recentSends: this.recentSends.map(entry => ({ ...entry })),
      usageSummary: {
        enabled: cfg.data.summary.enabled,
        format: cfg.data.summary.format,
        chartType: cfg.data.summary.chartType,
        intervalSec: cfg.data.summary.intervalSec,
        active: this._summaryActive(),
        lastCheckedAt: this.summary.lastCheckedAt || null,
        lastSentAt: this.summary.lastSentAt || null,
        lastAttemptAt: this.summary.lastAttemptAt || null,
        lastError: this.summary.lastError,
        inFlight: this.summary.inFlight,
        lastSummary: this.summary.lastSummary ? structuredClone(this.summary.lastSummary) : null,
      },
    }
  }
}

export { shortSession }
