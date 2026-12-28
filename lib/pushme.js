import { DEFAULT_GROUP, normalizeGroup, pushUrl } from './config.js'

const MAX_RESPONSE_CHARS = 512
const MAX_TITLE_CHARS = 256
const GROUP_MARKER = /\[#[^!\]]+(?:![^\]]+)?\]/

export class PushError extends Error {
  constructor(message, code = 'SEND_FAILED') {
    super(message)
    this.name = 'PushError'
    this.code = code
  }
}

function safeText(value, max) {
  return String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, max)
}

/** Never include a key in a result that may be shown in the UI or a log. */
export function redact(text, key) {
  let result = safeText(text, MAX_RESPONSE_CHARS).trim()
  if (key) result = result.split(key).join('[redacted]')
  result = result.replace(/(push_key|temp_key)=([^&\s]+)/gi, '$1=[redacted]')
  return result
}

/**
 * Attach the configured PushMe group to the end of the title. The official
 * Android parser removes the group marker from any position, while a theme
 * such as [w] is only recognized at the very start. Keeping the marker at the
 * end preserves both the theme and the original title text.
 *
 * A caller-supplied PushMe group marker is an explicit override and is left
 * untouched. This also avoids adding a second marker that PushMe would show
 * as literal text after removing the first one.
 */
export function applyGroupToTitle(title, group = DEFAULT_GROUP) {
  const name = normalizeGroup(group)
  if (!name || GROUP_MARKER.test(title)) return title
  const marker = `[#${name}]`
  return `${title.slice(0, MAX_TITLE_CHARS - marker.length)}${marker}`
}

/**
 * Send one message. This is the only network sender in the plugin, and it is
 * the single hard gate for a disabled plugin or a missing key: in either case
 * it throws before touching fetch.
 */
export async function sendPushme(config, message, options = {}) {
  if (!config?.enabled) throw new PushError('Push is turned off.', 'DISABLED')
  const key = typeof config.pushKey === 'string' ? config.pushKey.trim() : ''
  if (!key) throw new PushError('Set a PushMe push_key before sending.', 'NO_KEY')
  const fetchImpl = options.fetchImpl || globalThis.fetch
  if (typeof fetchImpl !== 'function') throw new PushError('This DSH runtime has no fetch API.', 'NO_FETCH')

  const type = safeText(message.type || 'text', 24)
  const rawTitle = safeText(message.title, MAX_TITLE_CHARS)
  const content = safeText(message.content, 200_000)
  if (!rawTitle && !content) throw new PushError('A title or content is required.', 'EMPTY')
  let title
  try {
    title = applyGroupToTitle(rawTitle, config.group === undefined ? DEFAULT_GROUP : config.group)
  } catch (error) {
    throw new PushError(error?.message || 'Invalid PushMe group.', 'BAD_GROUP')
  }
  const form = new URLSearchParams({ push_key: key, title, content, type })
  let url
  try {
    url = pushUrl(config.endpoint)
  } catch (error) {
    throw new PushError(error?.message || 'Invalid PushMe service address.', 'BAD_ENDPOINT')
  }

  let response
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded;charset=UTF-8',
        accept: 'text/plain',
      },
      body: form.toString(),
      // Do not follow a redirect with a form body that contains the key.
      redirect: 'error',
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    })
  } catch (error) {
    const name = error?.name === 'TimeoutError' || error?.name === 'AbortError' ? 'timeout' : 'network error'
    throw new PushError(`PushMe request failed: ${name}.`, 'NETWORK')
  }

  let text
  try {
    text = await response.text()
  } catch {
    throw new PushError('PushMe response was interrupted.', 'NETWORK')
  }
  const body = redact(text, key)
  if (!response.ok) {
    throw new PushError(`PushMe HTTP ${response.status}${body ? `: ${body}` : ''}`, 'HTTP')
  }
  // HTTP 200 alone is not success. PushMe returns the literal string "success".
  if (text.trim() !== 'success') {
    throw new PushError(`PushMe rejected the message: ${body || '(empty response)'}`, 'REJECTED')
  }
  return { ok: true }
}
