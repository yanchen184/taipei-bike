import { describe, expect, test, vi } from 'vitest'
import type { Build } from '../sim/parts'
import { CLOUD_SYNC_INTERVAL, SAVE_KEY, emptySave, mergeSaves, serializeSave, shouldUpload, type SaveData } from '../sim/save'
import { CloudSaveError, CloudSync, createCloudApi, readLocalSave, syncedStorage, type CloudApi, type CloudReply } from './cloudSave'
import { describeLobbyError, lobbyNickname, originOr } from './lobby'

const player = { id: 'user-a', name: '阿明' }
const racer: Build = { frame: 'steel', wheel: 'slick', drive: 'tall', bar: 'drop' }

function save(overrides: Partial<SaveData> = {}): SaveData {
  return { ...emptySave('阿明'), ...overrides }
}

/** 照 Worker 的合併規則存在記憶體裡的假 API */
function fakeApi(initial: SaveData | null = null) {
  let stored = initial
  const puts: SaveData[] = []
  let fail = false
  const api: CloudApi = {
    me: async () => {
      if (fail) throw new CloudSaveError(500, '伺服器錯誤')
      return { player, save: stored }
    },
    put: async (incoming): Promise<CloudReply> => {
      if (fail) throw new TypeError('Failed to fetch')
      puts.push(incoming)
      stored = mergeSaves(stored ?? emptySave(player.name), { ...incoming, name: player.name })
      return { player, save: stored }
    },
  }
  return { api, puts, stored: () => stored, setFail: (value: boolean) => (fail = value) }
}

function memoryStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial))
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), map }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('L2 雲端存檔：上傳時機', () => {
  test('[L2-3] 新拜訪或換組裝立刻上傳；只有里程變動時滿 60 秒才上傳；沒變動不上傳', () => {
    const base = save({ visited: ['h1'], odometer: 100 })
    expect(shouldUpload(base, { ...base, visited: ['h1', 'h2'] }, 0, 1)).toBe(true)
    expect(shouldUpload(base, { ...base, build: racer }, 0, 1)).toBe(true)
    expect(shouldUpload(base, { ...base, build: { ...base.build } }, 0, 1)).toBe(false)
    expect(shouldUpload(base, { ...base, odometer: 150 }, 0, CLOUD_SYNC_INTERVAL - 1)).toBe(false)
    expect(shouldUpload(base, { ...base, odometer: 150 }, 0, CLOUD_SYNC_INTERVAL)).toBe(true)
    expect(shouldUpload(base, { ...base }, 0, CLOUD_SYNC_INTERVAL * 10)).toBe(false)
  })
})

describe('L2 雲端存檔：登入合併', () => {
  test('[L2-3] 登入時雲端與本機合併後上傳，回傳合併結果寫回本機', async () => {
    const cloud = fakeApi(save({ visited: ['h1', 'h2'], odometer: 500 }))
    const sync = new CloudSync(cloud.api, () => 1000)
    const result = await sync.login(save({ name: '本機名', visited: ['h3'], odometer: 200, build: racer }))
    expect(result.player).toEqual(player)
    expect(result.save).toMatchObject({ name: '阿明', visited: ['h1', 'h2', 'h3'], odometer: 500, build: racer })
    expect(cloud.puts).toHaveLength(1)
    expect(sync.status).toBe('synced')
  })

  test('[L2-3] 新瀏覽器沒有本機存檔時直接用雲端的，不上傳', async () => {
    const cloud = fakeApi(save({ visited: ['h1'], build: racer }))
    const result = await new CloudSync(cloud.api).login(null)
    expect(result.save).toMatchObject({ visited: ['h1'], build: racer })
    expect(cloud.puts).toHaveLength(0)
  })

  test('[L2-3] 兩邊都沒有存檔時不上傳、回 null', async () => {
    const cloud = fakeApi(null)
    expect((await new CloudSync(cloud.api).login(null)).save).toBeNull()
    expect(cloud.puts).toHaveLength(0)
  })

  test('[L2-3] 雲端連不上時 login 丟錯、狀態變成無法同步', async () => {
    const cloud = fakeApi()
    cloud.setFail(true)
    const sync = new CloudSync(cloud.api)
    await expect(sync.login(save())).rejects.toThrow('伺服器錯誤')
    expect(sync.status).toBe('error')
  })
})

describe('L2 雲端存檔：遊戲中上傳', () => {
  test('[L2-3] 引擎寫本機存檔時依規則上傳，同時只有一個上傳在跑', async () => {
    let now = 0
    const cloud = fakeApi(save({ visited: ['h1'] }))
    const sync = new CloudSync(cloud.api, () => now)
    await sync.login(null)
    const local = memoryStorage()
    const storage = syncedStorage(local, (s) => sync.offer(s))

    storage.setItem(SAVE_KEY, serializeSave(save({ visited: ['h1'], odometer: 30 })))
    await flush()
    expect(cloud.puts).toHaveLength(0)

    storage.setItem(SAVE_KEY, serializeSave(save({ visited: ['h1', 'h2'], odometer: 40 })))
    storage.setItem(SAVE_KEY, serializeSave(save({ visited: ['h1', 'h2', 'h3'], odometer: 50 })))
    await flush()
    await flush()
    expect(cloud.puts.map((s) => s.visited)).toEqual([['h1', 'h2'], ['h1', 'h2', 'h3']])

    now = CLOUD_SYNC_INTERVAL
    storage.setItem(SAVE_KEY, serializeSave(save({ visited: ['h1', 'h2', 'h3'], odometer: 900 })))
    await flush()
    expect(cloud.stored()?.odometer).toBe(900)
    expect(local.map.get(SAVE_KEY)).toContain('"odometer":900')
  })

  test('[L2-3] 上傳失敗時狀態變成無法同步，本機存檔照寫；之後成功會恢復', async () => {
    const cloud = fakeApi()
    const sync = new CloudSync(cloud.api)
    await sync.login(save())
    const local = memoryStorage()
    const storage = syncedStorage(local, (s) => sync.offer(s))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    cloud.setFail(true)
    storage.setItem(SAVE_KEY, serializeSave(save({ visited: ['h1'] })))
    await flush()
    expect(sync.status).toBe('error')
    expect(readLocalSave(local)?.visited).toEqual(['h1'])

    cloud.setFail(false)
    storage.setItem(SAVE_KEY, serializeSave(save({ visited: ['h1', 'h2'] })))
    await flush()
    expect(sync.status).toBe('synced')
    expect(cloud.stored()?.visited).toEqual(['h1', 'h2'])
    warn.mockRestore()
  })
})

describe('L2 雲端存檔：API 用戶端', () => {
  test('[L2-3] 每次請求帶一張新票證；非 2xx 丟出 API 給的原因', async () => {
    let n = 0
    const calls: { url: string; auth: string | null; method: string }[] = []
    const fetchImpl = (async (url: string, init: RequestInit) => {
      const headers = new Headers(init.headers)
      calls.push({ url, auth: headers.get('authorization'), method: init.method ?? 'GET' })
      if (init.method === 'PUT') return new Response(JSON.stringify({ error: '存檔格式不符' }), { status: 400 })
      return new Response(JSON.stringify({ player, save: null }), { status: 200 })
    }) as typeof fetch
    const api = createCloudApi({ origin: 'https://api.test', ticket: async () => `t${++n}`, fetch: fetchImpl })
    expect(await api.me()).toEqual({ player, save: null })
    await expect(api.put(save())).rejects.toMatchObject({ status: 400, message: '存檔格式不符' })
    expect(calls).toEqual([
      { url: 'https://api.test/api/me', auth: 'Bearer t1', method: 'GET' },
      { url: 'https://api.test/api/save', auth: 'Bearer t2', method: 'PUT' },
    ])
  })
})

describe('L1 大廳登入：前端', () => {
  test('[L1-4] 大廳名稱轉暱稱：去空白、依字元截到 12 字，不合規則回空字串', () => {
    expect(lobbyNickname('  小明  ')).toBe('小明')
    expect(lobbyNickname('一二三四五六七八九十壹貳參')).toBe('一二三四五六七八九十壹貳')
    expect(lobbyNickname('甲')).toBe('')
    expect(lobbyNickname(null)).toBe('')
  })

  test('[L1-4] 網址設定去結尾斜線，沒設定用預設；錯誤訊息只顯示 API 給的原因', () => {
    expect(originOr(' http://localhost:8797/ ', 'https://x')).toBe('http://localhost:8797')
    expect(originOr(undefined, 'https://x')).toBe('https://x')
    expect(describeLobbyError(new CloudSaveError(401, '票證已使用過'))).toBe('票證已使用過')
    expect(describeLobbyError(new TypeError('Failed to fetch'))).toBe('無法連到遊戲王大廳，請稍後再試')
  })
})
