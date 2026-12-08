import { CLOUD_SYNC_INTERVAL, SAVE_KEY, loadSave, mergeSaves, parseSave, serializeSave, shouldUpload, type SaveData } from '../sim/save'
import type { Storage } from '../game/engine'

export const REQUEST_TIMEOUT_MS = 8_000

export interface CloudPlayer {
  id: string
  name: string
}

export interface CloudReply {
  player: CloudPlayer
  save: SaveData | null
}

/** 存檔 API 回非 2xx 時丟出，message 是 API 給的中文原因 */
export class CloudSaveError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

export interface CloudApi {
  me(): Promise<CloudReply>
  put(save: SaveData): Promise<CloudReply>
}

interface CloudApiOptions {
  origin: string
  /** 每次請求都要一張新票證，票證只能用一次 */
  ticket: () => Promise<string>
  fetch?: typeof fetch
}

function readReply(body: unknown): CloudReply {
  const b = (body ?? {}) as { player?: Partial<CloudPlayer>; save?: unknown }
  if (typeof b.player?.id !== 'string' || typeof b.player.name !== 'string') throw new CloudSaveError(502, '存檔伺服器回應格式不符')
  return { player: { id: b.player.id, name: b.player.name }, save: b.save == null ? null : parseSave(b.save) }
}

export function createCloudApi({ origin, ticket, fetch: fetchImpl = fetch }: CloudApiOptions): CloudApi {
  async function call(method: 'GET' | 'PUT', path: string, body?: unknown): Promise<CloudReply> {
    const headers: Record<string, string> = { authorization: `Bearer ${await ticket()}` }
    if (body !== undefined) headers['content-type'] = 'application/json'
    const response = await fetchImpl(`${origin}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    const payload: unknown = await response.json().catch(() => null)
    if (!response.ok) {
      const message = (payload as { error?: unknown } | null)?.error
      throw new CloudSaveError(response.status, typeof message === 'string' ? message : `存檔伺服器錯誤（${response.status}）`)
    }
    return readReply(payload)
  }
  return {
    me: () => call('GET', '/api/me'),
    put: (save) => call('PUT', '/api/save', { save }),
  }
}

export type CloudStatus = 'syncing' | 'synced' | 'error'

/**
 * 一位大廳玩家的雲端存檔同步。login 合併雲端與本機後上傳一次；
 * 之後每次本機存檔都交給 offer，依 shouldUpload 決定要不要上傳，同時只有一個上傳在跑。
 */
export class CloudSync {
  private uploaded: SaveData | null = null
  private lastUploadAt = -Infinity
  private inflight = false
  private pending: SaveData | null = null
  private current: CloudStatus = 'syncing'
  private readonly listeners = new Set<() => void>()

  constructor(
    private readonly api: CloudApi,
    private readonly now: () => number = () => Date.now(),
  ) {}

  get status(): CloudStatus {
    return this.current
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /**
   * 本機沒有存檔時直接用雲端的；兩邊都有時合併（本機的組裝較新）並上傳。
   * 回傳要寫回本機的存檔與大廳帳號。
   */
  async login(local: SaveData | null): Promise<{ player: CloudPlayer; save: SaveData | null }> {
    this.setStatus('syncing')
    try {
      const me = await this.api.me()
      const merged = local && me.save ? mergeSaves(me.save, local) : (local ?? me.save)
      if (!merged) {
        this.setStatus('synced')
        return { player: me.player, save: null }
      }
      const reply = merged === me.save ? me : await this.api.put(merged)
      this.uploaded = reply.save ?? merged
      this.lastUploadAt = this.now()
      this.setStatus('synced')
      return { player: me.player, save: this.uploaded }
    } catch (error) {
      this.setStatus('error')
      throw error
    }
  }

  /** 本機剛寫入的存檔。還沒有成功上傳過（登入失敗）時，每 60 秒重試一次 */
  offer(save: SaveData): void {
    if (this.inflight) {
      this.pending = save
      return
    }
    const now = this.now()
    const due = this.uploaded ? shouldUpload(this.uploaded, save, this.lastUploadAt, now) : now - this.lastUploadAt >= CLOUD_SYNC_INTERVAL
    if (due) void this.upload(save)
  }

  private async upload(save: SaveData): Promise<void> {
    this.inflight = true
    this.lastUploadAt = this.now()
    try {
      const reply = await this.api.put(save)
      this.uploaded = reply.save ?? save
      this.setStatus('synced')
    } catch (error) {
      console.warn('雲端存檔上傳失敗', error)
      this.setStatus('error')
    } finally {
      this.inflight = false
    }
    const next = this.pending
    this.pending = null
    if (next) this.offer(next)
  }

  private setStatus(status: CloudStatus): void {
    if (this.current === status) return
    this.current = status
    for (const listener of this.listeners) listener()
  }
}

/** 讀本機存檔；沒有或讀不出來時回 null */
export function readLocalSave(storage: Storage): SaveData | null {
  const raw = storage.getItem(SAVE_KEY)
  if (raw === null) return null
  const loaded = loadSave(raw)
  return loaded.reset ? null : loaded.save
}

export function writeLocalSave(storage: Storage, save: SaveData): void {
  storage.setItem(SAVE_KEY, serializeSave(save))
}

/** 引擎寫本機存檔時順便交給 onSave，其餘行為與 base 相同 */
export function syncedStorage(base: Storage, onSave: (save: SaveData) => void): Storage {
  return {
    getItem: (key) => base.getItem(key),
    setItem: (key, value) => {
      base.setItem(key, value)
      if (key !== SAVE_KEY) return
      const loaded = loadSave(value)
      if (!loaded.reset) onSave(loaded.save)
    },
  }
}
