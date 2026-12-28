import { randomBytes } from 'node:crypto'
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

export function runtimeStatePath(env = process.env, home = homedir()) {
  const root = env.DSH_HOME?.trim() || join(home, '.dsh')
  return join(root, 'pushme', 'state.json')
}

/**
 * Durable, non-secret runtime metadata: the per-day Token cache and the last
 * automatically delivered summary fingerprint. It is deliberately separate
 * from config.json so a cache write can never overwrite a settings save.
 */
export class RuntimeStateStore {
  constructor(file = runtimeStatePath()) {
    this.file = file
    this.state = { version: 1, usage: null, summary: null }
    this.queue = Promise.resolve()
    this.loadWarning = null
  }

  async load() {
    try {
      const parsed = JSON.parse(await readFile(this.file, 'utf8'))
      if (parsed?.version === 1) {
        this.state = {
          version: 1,
          usage: parsed.usage && typeof parsed.usage === 'object' ? parsed.usage : null,
          summary: parsed.summary && typeof parsed.summary === 'object' ? parsed.summary : null,
        }
      } else {
        this.loadWarning = 'Stored PushMe runtime state has an unknown version; using fresh state.'
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') {
        this.loadWarning = `Could not read PushMe runtime state (${error?.code || error?.name || 'unknown error'}); using fresh state.`
      }
    }
    return structuredClone(this.state)
  }

  get() {
    return structuredClone(this.state)
  }

  /** Merge one subsystem's state and serialize atomic file replacements. */
  async update(patch) {
    this.state = { ...this.state, ...structuredClone(patch), version: 1 }
    const snapshot = structuredClone(this.state)
    const run = this.queue.then(async () => {
      await mkdir(dirname(this.file), { recursive: true })
      const temporary = `${this.file}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`
      await writeFile(temporary, `${JSON.stringify(snapshot, null, 2)}\n`, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
      try {
        await chmod(temporary, 0o600)
        await rename(temporary, this.file)
      } catch (error) {
        await rm(temporary, { force: true }).catch(() => {})
        throw error
      }
    })
    this.queue = run.catch(() => {})
    try {
      await run
      return true
    } catch {
      return false
    }
  }
}
