import { randomBytes } from 'node:crypto'
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export const DEFAULT_ENDPOINT = 'https://push.i-i.me'
export const DEFAULT_GROUP = 'DSH'
export const MAX_GROUP_LENGTH = 64
export const NOTIFICATION_TYPES = ['text', 'markdown']
export const DATA_FORMATS = ['data', 'markdata', 'chart', 'echarts', 'svg']
export const CHART_TYPES = ['line', 'bar', 'pie']
export const DATA_CHART_TYPES = Object.freeze({
  tokens: [...CHART_TYPES],
  balance: [...CHART_TYPES],
  summary: [...CHART_TYPES],
})

const NOTIFICATION_DEFAULTS = Object.freeze({
  approval: true,
  question: true,
  started: false,
  completed: true,
  failed: true,
  aborted: false,
  blocked: true,
  maxTokens: true,
  toolFailed: false,
})

const LIMITS = Object.freeze({
  tokens: { intervalSec: [10, 3600], points: [2, 60] },
  balance: { intervalSec: [30, 3600], points: [2, 60] },
  summary: { intervalSec: [60, 86400] },
})

export class ConfigError extends Error {
  constructor(message) {
    super(message)
    this.name = 'ConfigError'
  }
}

export function defaultConfig() {
  return {
    configVersion: 2,
    enabled: true,
    pushKey: '',
    endpoint: '',
    group: DEFAULT_GROUP,
    notificationType: 'text',
    notifications: { ...NOTIFICATION_DEFAULTS },
    data: {
      tokens: { enabled: true, intervalSec: 60, points: 10, format: 'markdata', chartType: 'line' },
      balance: { enabled: true, intervalSec: 300, points: 10, format: 'markdata', chartType: 'line' },
      summary: { enabled: true, intervalSec: 60, format: 'chart', chartType: 'bar' },
    },
  }
}

export function configPath(env = process.env, home = homedir()) {
  const root = env.DSH_HOME?.trim() || join(home, '.dsh')
  return join(root, 'pushme', 'config.json')
}

/** Read-only source used once to carry settings over from the old package name. */
export function legacyConfigPath(env = process.env, home = homedir()) {
  const root = env.DSH_HOME?.trim() || join(home, '.dsh')
  return join(root, 'pushme-notify', 'config.json')
}

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value)

function bool(value, name) {
  if (typeof value !== 'boolean') throw new ConfigError(`${name} must be a boolean`)
  return value
}

function integer(value, [min, max], name) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new ConfigError(`${name} must be an integer from ${min} to ${max}`)
  }
  return value
}

/**
 * Empty means "use the official service". A missing scheme is accepted for a
 * self-hosted LAN address and uses HTTP. Credentials, query strings and
 * fragments are rejected so that a base URL cannot carry a secret.
 */
export function normalizeEndpoint(value) {
  if (typeof value !== 'string') throw new ConfigError('endpoint must be a string')
  const raw = value.trim()
  if (!raw) return ''
  if (raw.length > 2048 || /[\u0000-\u001f\u007f\s]/.test(raw)) {
    throw new ConfigError('endpoint is too long or contains whitespace/control characters')
  }
  const candidate = /^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`
  let url
  try {
    url = new URL(candidate)
  } catch {
    throw new ConfigError('endpoint is not a valid HTTP(S) address')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new ConfigError('endpoint must use HTTP or HTTPS')
  }
  if (!url.hostname) throw new ConfigError('endpoint must include a hostname')
  if (url.username || url.password) throw new ConfigError('endpoint must not contain credentials')
  if (url.search || url.hash) throw new ConfigError('endpoint must not contain a query string or fragment')
  return url.href.replace(/\/+$/, '')
}

/**
 * PushMe carries the group in its title syntax: [#name] or [#name!avatar].
 * Keep this setting a plain group name; avatars are intentionally not part of
 * it. An empty value turns off the plugin's default grouping.
 */
export function normalizeGroup(value) {
  if (typeof value !== 'string') throw new ConfigError('group must be a string')
  const group = value.trim()
  if (group.length > MAX_GROUP_LENGTH) {
    throw new ConfigError(`group must be at most ${MAX_GROUP_LENGTH} characters`)
  }
  if (/[\u0000-\u001f\u007f-\u009f\[\]!]/.test(group)) {
    throw new ConfigError('group must not contain [, ], ! or control characters')
  }
  return group
}

/**
 * PushMe accepts a form POST directly at the configured service address.
 * Both the official service and a self-hosted API listen at that root.
 */
export function pushUrl(endpoint) {
  return normalizeEndpoint(endpoint) || DEFAULT_ENDPOINT
}

function mergeSection(current, patch, name) {
  if (patch === undefined) return { ...current }
  if (!isRecord(patch)) throw new ConfigError(`${name} must be an object`)
  return { ...current, ...patch }
}

/**
 * Apply a partial settings patch without ever revealing or replacing the key
 * with a masked value from the browser. An absent or empty `pushKey` keeps
 * the current key; `clearKey: true` removes it explicitly.
 */
export function applyConfigPatch(current, patch) {
  if (!isRecord(patch)) throw new ConfigError('settings must be an object')
  const next = structuredClone(current)
  next.configVersion = 2
  if (next.group === undefined) next.group = DEFAULT_GROUP

  if (patch.enabled !== undefined) next.enabled = bool(patch.enabled, 'enabled')

  const wantsClear = patch.clearKey === true
  if (patch.clearKey !== undefined) bool(patch.clearKey, 'clearKey')
  if (patch.pushKey !== undefined && typeof patch.pushKey !== 'string') {
    throw new ConfigError('pushKey must be a string')
  }
  const suppliedKey = (patch.pushKey ?? '').trim()
  if (wantsClear && suppliedKey) throw new ConfigError('cannot set and clear pushKey at the same time')
  if (suppliedKey.length > 512 || /[\u0000-\u001f\u007f]/.test(suppliedKey)) {
    throw new ConfigError('pushKey is too long or contains control characters')
  }
  if (wantsClear) next.pushKey = ''
  else if (suppliedKey) next.pushKey = suppliedKey

  if (patch.endpoint !== undefined) next.endpoint = normalizeEndpoint(patch.endpoint)
  if (patch.group !== undefined) next.group = normalizeGroup(patch.group)
  if (patch.notificationType !== undefined) {
    if (!NOTIFICATION_TYPES.includes(patch.notificationType)) {
      throw new ConfigError('notificationType must be text or markdown')
    }
    next.notificationType = patch.notificationType
  }

  const notifications = mergeSection(next.notifications, patch.notifications, 'notifications')
  for (const key of Object.keys(NOTIFICATION_DEFAULTS)) {
    notifications[key] = bool(notifications[key], `notifications.${key}`)
  }
  for (const key of Object.keys(notifications)) {
    if (!(key in NOTIFICATION_DEFAULTS)) delete notifications[key]
  }
  next.notifications = notifications

  if (patch.data !== undefined) {
    if (!isRecord(patch.data)) throw new ConfigError('data must be an object')
    for (const source of ['tokens', 'balance']) {
      if (patch.data[source] === undefined) continue
      const merged = mergeSection(next.data[source], patch.data[source], `data.${source}`)
      merged.enabled = bool(merged.enabled, `data.${source}.enabled`)
      merged.intervalSec = integer(merged.intervalSec, LIMITS[source].intervalSec, `data.${source}.intervalSec`)
      merged.points = integer(merged.points, LIMITS[source].points, `data.${source}.points`)
      if (!DATA_FORMATS.includes(merged.format)) {
        throw new ConfigError(`data.${source}.format must be one of ${DATA_FORMATS.join(', ')}`)
      }
      if (merged.chartType === undefined) merged.chartType = 'line'
      if (!DATA_CHART_TYPES[source].includes(merged.chartType)) {
        throw new ConfigError(`data.${source}.chartType must be one of ${DATA_CHART_TYPES[source].join(', ')}`)
      }
      next.data[source] = {
        enabled: merged.enabled,
        intervalSec: merged.intervalSec,
        points: merged.points,
        format: merged.format,
        chartType: merged.chartType,
      }
    }
    if (patch.data.summary !== undefined) {
      const merged = mergeSection(next.data.summary, patch.data.summary, 'data.summary')
      if (!DATA_FORMATS.includes(merged.format)) {
        throw new ConfigError(`data.summary.format must be one of ${DATA_FORMATS.join(', ')}`)
      }
      if (merged.chartType === undefined) merged.chartType = 'bar'
      if (!DATA_CHART_TYPES.summary.includes(merged.chartType)) {
        throw new ConfigError(`data.summary.chartType must be one of ${DATA_CHART_TYPES.summary.join(', ')}`)
      }
      next.data.summary = {
        enabled: bool(merged.enabled, 'data.summary.enabled'),
        intervalSec: integer(merged.intervalSec, LIMITS.summary.intervalSec, 'data.summary.intervalSec'),
        format: merged.format,
        chartType: merged.chartType,
      }
    }
  }
  return next
}

/** Return a copy that is safe to send to the settings page. */
export function publicConfig(config) {
  const key = config.pushKey
  return {
    enabled: config.enabled,
    pushKeySet: Boolean(key),
    endpoint: config.endpoint,
    effectiveEndpoint: config.endpoint || DEFAULT_ENDPOINT,
    group: config.group ?? DEFAULT_GROUP,
    notificationType: config.notificationType,
    notifications: { ...config.notifications },
    data: structuredClone(config.data),
  }
}

/**
 * Small single-file JSON store. Writes are serialized, happen in the same
 * directory and are swapped in atomically. A missing or corrupt file falls
 * back to defaults instead of preventing DSH from starting.
 */
const DEFAULT_PATHS = Symbol('default config paths')

export class ConfigStore {
  constructor(file = DEFAULT_PATHS, legacyFile = DEFAULT_PATHS) {
    if (file === DEFAULT_PATHS) {
      this.file = configPath()
      this.legacyFile = legacyConfigPath()
    } else {
      this.file = file
      this.legacyFile = legacyFile === DEFAULT_PATHS ? null : legacyFile
    }
    this.config = defaultConfig()
    this.loadWarning = null
    this.migratedFrom = null
    this.queue = Promise.resolve()
  }

  async load() {
    let source = this.file
    let upgraded = false
    try {
      let raw
      try {
        raw = await readFile(this.file, 'utf8')
      } catch (error) {
        if (error?.code !== 'ENOENT' || !this.legacyFile) throw error
        try {
          raw = await readFile(this.legacyFile, 'utf8')
          source = this.legacyFile
        } catch (legacyError) {
          if (legacyError?.code === 'ENOENT') {
            this.config = defaultConfig()
            return this.get()
          }
          throw legacyError
        }
      }
      const parsed = JSON.parse(raw)
      // 0.1.6 changes the all-sessions default from hourly to every minute.
      // Upgrade only the old, unversioned default; a later explicit 3600 is kept.
      if (parsed?.configVersion !== 2) {
        if (parsed?.data?.summary?.intervalSec === 3600) parsed.data.summary.intervalSec = 60
        parsed.configVersion = 2
        upgraded = true
      }
      // Reapply defaults for fields introduced by a future version.
      this.config = applyConfigPatch(defaultConfig(), parsed)
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        this.loadWarning = error instanceof ConfigError
          ? 'Stored settings are invalid; using defaults until you save again.'
          : `Could not read stored settings (${error?.code || error?.name || 'unknown error'}); using defaults.`
      }
      this.config = defaultConfig()
      return this.get()
    }

    if (source !== this.file) {
      try {
        await this._persist(this.config)
        this.migratedFrom = source
        try {
          await rm(source, { force: true })
        } catch (error) {
          this.loadWarning = `Settings were migrated, but the old file could not be removed (${error?.code || error?.name || 'unknown error'}).`
        }
      } catch (error) {
        this.loadWarning = `Could not migrate settings from the old package name (${error?.code || error?.name || 'unknown error'}); using the old file.`
      }
    } else if (upgraded) {
      try {
        await this._persist(this.config)
      } catch (error) {
        this.loadWarning = `Settings were upgraded, but could not be saved (${error?.code || error?.name || 'unknown error'}).`
      }
    }
    return this.get()
  }

  get() {
    return structuredClone(this.config)
  }

  async _persist(config) {
    await mkdir(dirname(this.file), { recursive: true })
    const temporary = `${this.file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
    await writeFile(temporary, `${JSON.stringify(config, null, 2)}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
    try {
      await chmod(temporary, 0o600)
      await rename(temporary, this.file)
    } catch (error) {
      await rm(temporary, { force: true }).catch(() => {})
      throw error
    }
  }

  async save(next) {
    const validated = applyConfigPatch(defaultConfig(), next)
    const run = this.queue.then(async () => {
      await this._persist(validated)
    })
    this.queue = run.catch(() => {})
    await run
    this.config = validated
    this.loadWarning = null
    return this.get()
  }
}

export { NOTIFICATION_DEFAULTS, LIMITS }
