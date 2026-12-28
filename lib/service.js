export const PUSHME_SERVICE = 'pushme'
export const PUSHME_SEND_TOOL = 'pushme_send'

/**
 * Public Cordis service for other plugins. It exposes only sending and a
 * sanitized readiness snapshot; the engine, config file and Push Key stay
 * private. `send` resolves to `{ ok, type, title }` or `{ ok:false, code, error }`.
 */
export function createPushmeService({ engine, ready = Promise.resolve(), version = '0.0.0' }) {
  return Object.freeze({
    name: 'dsh-pushme',
    version,
    async send(message) {
      await ready
      return engine.sendCustom(message)
    },
    async getStatus() {
      await ready
      const status = engine.getStatus()
      return {
        name: 'dsh-pushme',
        version,
        enabled: status.gate.enabled,
        keyConfigured: status.gate.keyConfigured,
        ready: status.gate.enabled && status.gate.keyConfigured,
        usageSummary: {
          enabled: status.usageSummary.enabled,
          active: status.usageSummary.active,
          intervalSec: status.usageSummary.intervalSec,
          lastSentAt: status.usageSummary.lastSentAt,
          lastError: status.usageSummary.lastError,
        },
      }
    },
  })
}

/**
 * Model-facing send tool. Unlike the generic service it deliberately exposes
 * only ordinary text/markdown notifications (which alert the phone), not
 * data-only SVG/chart payloads that could be silently rendered.
 */
export function createPushmeSendTool(service) {
  return {
    name: PUSHME_SEND_TOOL,
    description: '通过用户已配置的 PushMe 向手机发送一条即时通知。适合用户在对话中要求发消息、提醒或转发简短结果；不要在用户未要求时主动推送。title 可选，content 必填；type 支持 text（默认）或 markdown。发送失败会返回原因，不会泄露 Push Key。',
    parameters: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '通知标题，最多 256 个字符。' },
        content: { type: 'string', description: '通知正文，最多 200000 个字符。' },
        type: { type: 'string', enum: ['text', 'markdown'], default: 'text', description: 'text 为纯文本，markdown 支持标题、列表和粗体等排版。' },
      },
      required: ['content'],
      additionalProperties: false,
    },
    output: {
      schema: { type: 'string' },
      render(_args, value) {
        return [{ type: 'text', text: String(value ?? '') }]
      },
    },
    host: 'independent',
    timeoutMs: 15_000,
    async execute(args) {
      if (!args || typeof args !== 'object' || Array.isArray(args)) return 'PushMe 发送失败：参数必须是对象。'
      const type = args.type === undefined ? 'text' : args.type
      if (type !== 'text' && type !== 'markdown') return 'PushMe 发送失败：此工具只支持 text 或 markdown 通知。'
      if (typeof args.content !== 'string' || !args.content.trim()) return 'PushMe 发送失败：content 必须是非空字符串。'
      if (args.title !== undefined && typeof args.title !== 'string') return 'PushMe 发送失败：title 必须是字符串。'
      const title = args.title ?? ''
      if (title.length > 256) return 'PushMe 发送失败：title 最多 256 个字符。'
      if (args.content.length > 200_000) return 'PushMe 发送失败：content 最多 200000 个字符。'
      const result = await service.send({ title, content: args.content, type })
      if (!result.ok) return `PushMe 发送失败（${result.code}）：${result.error}`
      return `已通过 PushMe 发送${title.trim() ? `「${title.trim()}」` : ''}（${type}）。`
    },
  }
}
