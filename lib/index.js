import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ConfigError,
  ConfigStore,
  applyConfigPatch,
  publicConfig,
} from './config.js'
import { PushmeEngine } from './engine.js'
import { PUSHME_SERVICE, createPushmeSendTool, createPushmeService } from './service.js'
import { RuntimeStateStore } from './state.js'
import { collectUsageSummary } from './usage-summary.js'

export const name = 'dsh-pushme'
export const inject = ['webServer']

const API_PREFIX = '/pushme/api'
const MAX_BODY_BYTES = 64 * 1024

function runtimeVersion() {
  try {
    const root = process.env.DSH_INSTALL_DIR
    if (root) {
      const value = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))?.version
      if (typeof value === 'string' && /^\d+\.\d+\.\d+(?:[-+].+)?$/.test(value)) return value
    }
  } catch {
    // Version metadata is advisory for the official balance request.
  }
  return '0.0.0'
}

function pluginVersion() {
  try {
    const value = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))?.version
    if (typeof value === 'string' && /^\d+\.\d+\.\d+(?:[-+].+)?$/.test(value)) return value
  } catch {
    // The service version is informational only.
  }
  return '0.0.0'
}

class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

function sendJson(res, status, payload, extraHeaders = {}) {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  for (const [key, value] of Object.entries(extraHeaders)) res.setHeader(key, value)
  res.end(JSON.stringify(payload))
}

async function readJsonBody(req) {
  if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    throw new HttpError(415, 'Content-Type must be application/json')
  }
  const declared = Number(req.headers['content-length'])
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) throw new HttpError(413, 'Request body is too large')
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'Request body is too large')
    chunks.push(chunk)
  }
  if (!chunks.length) throw new HttpError(400, 'Request body is required')
  let parsed
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new HttpError(400, 'Request body is not valid JSON')
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new HttpError(400, 'Request body must be a JSON object')
  }
  return parsed
}

/**
 * Mutating routes are same-origin only. A custom header forces a CORS
 * preflight for any cross-origin browser request, which this server never
 * approves; Origin / Fetch-Metadata checks reject it as well. No credentials
 * or push key are ever returned by the read route.
 */
function isSameOriginMutation(req) {
  if (req.headers['x-pushme-api'] !== '1') return false
  const site = req.headers['sec-fetch-site']
  if (site !== undefined && site !== 'same-origin' && site !== 'none') return false
  const origin = req.headers.origin
  if (origin !== undefined) {
    try {
      const parsed = new URL(origin)
      if (parsed.host !== req.headers.host) return false
    } catch {
      return false
    }
  }
  return true
}

/**
 * Keep the Cordis service and model tool in sync with the plugin's enabled
 * switch. A disabled plugin must not leave a placeholder provider behind:
 * dependents have to see the service disappear and wake up again when it is
 * re-enabled.
 */
export function createExposureController(ctx, engine, service) {
  let serviceDisposer = null
  let toolFiber = null
  let queue = Promise.resolve()

  async function update() {
    const enabled = engine.config.enabled === true
    if (enabled) {
      if (!serviceDisposer && typeof ctx.provide === 'function') {
        const dispose = ctx.provide(PUSHME_SERVICE, service)
        serviceDisposer = typeof dispose === 'function' ? dispose : null
      }
      if (!toolFiber && typeof ctx.inject === 'function') {
        toolFiber = ctx.inject(['tools'], scope => {
          if (typeof scope.tools?.register === 'function') {
            scope.tools.register(createPushmeSendTool(service))
          }
        })
      }
      return
    }
    const fiber = toolFiber
    toolFiber = null
    if (fiber && typeof fiber.dispose === 'function') await fiber.dispose()
    const dispose = serviceDisposer
    serviceDisposer = null
    if (dispose) await dispose()
  }

  function sync() {
    const current = queue.then(update)
    // Keep later enable/disable saves moving even if one transition failed.
    queue = current.catch(() => {})
    return current
  }

  return { sync }
}

/**
 * Permission prompts for browser and computer use travel through the scoped
 * user-questions waterfall. The desktop answerer claims that waterfall without
 * calling the remaining listeners, so an ordinary observer never sees the
 * prompt. Observe first and globally, but always delegate to the real answerer.
 */
export function registerPermissionReminder(ctx, engine) {
  ctx.on('user-questions/request', (request, next) => {
    try {
      engine.notifyUserQuestionRequest(request)
    } catch (error) {
      console.warn('[dsh-pushme] permission reminder skipped:', error?.message || error)
    }
    return next()
  }, { prepend: true, global: true })
}

export function apply(ctx) {
  const store = new ConfigStore()
  const stateStore = new RuntimeStateStore()
  function sessionQuery() {
    try {
      return ctx.get('sessionQuery') || null
    } catch {
      return null
    }
  }
  const engine = new PushmeEngine({
    store,
    collectUsageSummary: () => collectUsageSummary(sessionQuery()),
    saveSummaryState: summary => stateStore.update({ summary }),
    getAccount: () => {
      try {
        return ctx.get('deepseekAccount') || null
      } catch {
        return null
      }
    },
    getVersion: runtimeVersion,
    getSessionTitle: (sessionId, session) => {
      try {
        const titles = ctx.get('sessionTitle')
        if (!titles || typeof titles.get !== 'function') return ''
        let target
        try {
          target = ctx.get('sessions')?.get?.(sessionId)
        } catch {
          target = null
        }
        if (!target) target = session
        if (!target) return ''
        const snapshot = titles.get(target)
        return typeof snapshot?.title === 'string' ? snapshot.title : ''
      } catch {
        return ''
      }
    },
    logger: console,
  })

  ctx.effect(() => () => engine.dispose(), 'pushme: engine timers')

  // Readiness is awaited by every API route, so the page can be opened while
  // the small settings file is still loading.
  const baseReady = Promise.resolve()
    .then(async () => {
      await store.load()
      const runtime = await stateStore.load()
      engine.updateConfig(engine.config, store.get())
      engine.restoreSummaryState(runtime.summary)
      engine.start()
    })
    .catch(error => {
      store.loadWarning = `Could not initialize settings (${error?.code || error?.name || 'unknown error'}).`
      engine.updateConfig(engine.config, store.get())
      engine.start()
    })

  const ready = baseReady.then(() => exposure.sync())
  const service = createPushmeService({ engine, ready, version: pluginVersion() })
  const exposure = createExposureController(ctx, engine, service)

  const projections = ctx.get('sessionProjections')
  if (projections && typeof projections.onChanged === 'function') {
    ctx.effect(() => projections.onChanged((session, key, value) => {
      if (key !== 'tokenUsage' || !value) return
      try {
        engine.updateTokenUsage(session?.id, value)
      } catch (error) {
        console.warn('[dsh-pushme] token usage update skipped:', error?.message || error)
      }
    }), 'pushme: token usage projection')
  }

  ctx.on('session/event', (session, event) => {
    try {
      engine.handleSessionEvent(session, event)
    } catch (error) {
        console.warn('[dsh-pushme] session event skipped:', error?.message || error)
    }
  })

  // Notification work is queued independently and never delays or claims the prompt.
  registerPermissionReminder(ctx, engine)

  const snapshot = () => ({
    ok: true,
    config: publicConfig(engine.config),
    status: engine.getStatus(),
    loadWarning: store.loadWarning,
  })

  async function route(req, res) {
    const method = req.method || 'GET'
    let pathname
    try {
      pathname = new URL(req.url || '/', 'http://pushme.invalid').pathname
    } catch {
      throw new HttpError(400, 'Invalid request URL')
    }
    if (pathname !== API_PREFIX && !pathname.startsWith(`${API_PREFIX}/`)) {
      throw new HttpError(404, 'Not found')
    }
    const action = pathname.slice(API_PREFIX.length)

    if (action === '/status') {
      if (method !== 'GET') throw new HttpError(405, 'Method not allowed')
      await ready
      return sendJson(res, 200, snapshot())
    }

    const postActions = new Set(['/save', '/test', '/refresh', '/usage-summary', '/send-token', '/send-balance'])
    if (!postActions.has(action)) {
      throw new HttpError(404, 'Unknown PushMe API route')
    }
    if (method !== 'POST') throw new HttpError(405, 'Method not allowed')
    if (!isSameOriginMutation(req)) throw new HttpError(403, 'Only same-origin requests from the DSH settings page are allowed')
    await ready

    if (action === '/save') {
      const body = await readJsonBody(req)
      const patch = body.config !== undefined ? body.config : body
      if (patch === null || typeof patch !== 'object' || Array.isArray(patch)) {
        throw new HttpError(400, 'config must be an object')
      }
      const previous = store.get()
      const next = applyConfigPatch(previous, patch)
      await store.save(next)
      engine.updateConfig(previous, store.get())
      await exposure.sync()
      return sendJson(res, 200, snapshot())
    }

    if (action === '/test') {
      const result = await engine.sendTest()
      return sendJson(res, 200, { ...snapshot(), result })
    }

    if (action === '/send-token') {
      const result = await engine.sendTokensNow()
      return sendJson(res, 200, { ...snapshot(), result })
    }

    if (action === '/send-balance') {
      const result = await engine.sendBalanceNow()
      return sendJson(res, 200, { ...snapshot(), result })
    }

    if (action === '/usage-summary') {
      const body = await readJsonBody(req)
      if (body.send !== undefined && typeof body.send !== 'boolean') {
        throw new HttpError(400, 'send must be a boolean')
      }
      let summary
      try {
        summary = await collectUsageSummary(sessionQuery())
      } catch (error) {
        if (error?.code === 'USAGE_SOURCE_UNAVAILABLE') throw new HttpError(503, error.message)
        throw error
      }
      if (body.send === true) {
        const result = await engine.sendUsageSummary(summary)
        return sendJson(res, 200, { ...snapshot(), summary, result })
      }
      return sendJson(res, 200, { ok: true, summary })
    }

    if (action === '/refresh') {
      await engine.refreshBalance()
      return sendJson(res, 200, snapshot())
    }
    throw new HttpError(404, 'Unknown PushMe API route')
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: API_PREFIX,
    handler: async (req, res) => {
      try {
        await route(req, res)
      } catch (error) {
        if (res.headersSent) {
          try { res.end() } catch {}
          return
        }
        const status = error instanceof HttpError ? error.status : error instanceof ConfigError ? 400 : 500
        if (status === 405) {
          return sendJson(res, status, { ok: false, error: error.message }, { Allow: 'GET, POST' })
        }
        if (status >= 500) {
          console.error('[dsh-pushme] API request failed:', error?.message || error)
          return sendJson(res, status, { ok: false, error: 'PushMe 设置服务暂时不可用，请查看 DSH 日志。' })
        }
        return sendJson(res, status, { ok: false, error: error?.message || 'Bad request' })
      }
    },
  }), 'pushme: settings API')
}
