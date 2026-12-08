import { describe, expect, test } from 'vitest'
import { DEFAULT_BUILD } from '../../src/sim/parts'
import { SAVE_VERSION, emptySave, mergeSaves, type SaveData } from '../../src/sim/save'
import { MAX_BODY_BYTES, MAX_VISITED, createApp, handleAccountRequest } from '../src/api'
import { TicketError, type LobbyAccount } from '../src/lobbyTicket'
import { decodeAccount, encodeAccount } from '../src/worker'
import { memoryStorage, nowSeconds } from './tickets'

const BASE = 'https://bike-api.yanchen.app'
let ticketSeq = 0
const account = (name = '阿明'): LobbyAccount => ({ id: 'user-a', name, ticket: { id: `t-${++ticketSeq}`, exp: nowSeconds() + 300 } })
const save = (overrides: Partial<SaveData> = {}): SaveData => ({ ...emptySave('阿明'), ...overrides })
const put = (body: unknown) => new Request(`${BASE}/api/save`, { method: 'PUT', body: typeof body === 'string' ? body : JSON.stringify(body) })
const get = () => new Request(`${BASE}/api/me`)

describe('L1 大廳登入：伺服器', () => {
  test('[L1-2] 同一張票證只能用一次，第二次回 401', async () => {
    const storage = memoryStorage()
    const a = account()
    expect((await handleAccountRequest(a, get(), storage)).status).toBe(200)
    const again = await handleAccountRequest(a, get(), storage)
    expect(again.status).toBe(401)
    expect(await again.json()).toEqual({ error: '票證已使用過' })
  })

  test('[L1-2] 過期的已用紀錄會清掉', async () => {
    const storage = memoryStorage()
    await storage.put('usedTickets', { old: nowSeconds() - 3600, live: nowSeconds() + 100 })
    await handleAccountRequest(account(), get(), storage)
    const used = storage.map.get('usedTickets') as Record<string, number>
    expect(Object.keys(used)).not.toContain('old')
    expect(Object.keys(used)).toContain('live')
  })

  const app = createApp({
    verify: async (ticket) => {
      if (ticket !== 'good') throw new TicketError('票證簽章無效')
      return account()
    },
    allowedOrigins: ['https://bike.yanchen.app'],
    dispatch: async () => new Response('{}', { status: 200 }),
  })

  test('[L1-3] 不在允許清單的來源回 403', async () => {
    const res = await app(new Request(`${BASE}/api/me`, { headers: { origin: 'https://evil.test', authorization: 'Bearer good' } }))
    expect(res.status).toBe(403)
  })

  test('[L1-3] 缺票證、無效票證回 401 並帶 CORS 標頭', async () => {
    const origin = 'https://bike.yanchen.app'
    const missing = await app(new Request(`${BASE}/api/me`, { headers: { origin } }))
    expect(missing.status).toBe(401)
    expect(missing.headers.get('access-control-allow-origin')).toBe(origin)
    const bad = await app(new Request(`${BASE}/api/me`, { headers: { origin, authorization: 'Bearer nope' } }))
    expect(bad.status).toBe(401)
    expect(await bad.json()).toEqual({ error: '票證簽章無效' })
  })

  test('[L1-3] 允許的來源預檢回 204 並帶 CORS 標頭，驗過票才交給帳號儲存', async () => {
    const origin = 'https://bike.yanchen.app'
    const pre = await app(new Request(`${BASE}/api/save`, { method: 'OPTIONS', headers: { origin } }))
    expect(pre.status).toBe(204)
    expect(pre.headers.get('access-control-allow-methods')).toContain('PUT')
    const ok = await app(new Request(`${BASE}/api/me`, { headers: { origin, authorization: 'Bearer good' } }))
    expect(ok.status).toBe(200)
    expect(ok.headers.get('vary')).toBe('Origin')
  })

  test('[L1-3] 轉給 Durable Object 的帳號標頭可放中文暱稱且來回一致', () => {
    const a = account('小明🚲')
    expect(decodeAccount(encodeAccount(a))).toEqual(a)
  })
})

describe('L2 雲端存檔：伺服器', () => {
  test('[L2-1] 只收目前版本的完整存檔', async () => {
    const storage = memoryStorage()
    const bad = [{}, { save: { version: 1, name: 'x', visited: [], odometer: 0 } }, { save: { ...save(), build: { ...DEFAULT_BUILD, frame: 'gold' } } }, { save: { ...save(), visited: [1] } }]
    for (const body of bad) expect((await handleAccountRequest(account(), put(body), storage)).status).toBe(400)
    expect((await handleAccountRequest(account(), put('not json'), storage)).status).toBe(400)
  })

  test('[L2-1] 拜訪紀錄超過 500 筆、里程為負數回 400，超過 16 KB 回 413', async () => {
    const storage = memoryStorage()
    const many = Array.from({ length: MAX_VISITED + 1 }, (_, i) => `h${i}`)
    expect((await handleAccountRequest(account(), put({ save: save({ visited: many }) }), storage)).status).toBe(400)
    expect((await handleAccountRequest(account(), put({ save: save({ odometer: -1 }) }), storage)).status).toBe(400)
    const huge = JSON.stringify({ save: save(), pad: 'x'.repeat(MAX_BODY_BYTES) })
    expect((await handleAccountRequest(account(), put(huge), storage)).status).toBe(413)
  })

  test('[L2-2] 上傳後讀回；暱稱一律用大廳名稱', async () => {
    const storage = memoryStorage()
    const first = await handleAccountRequest(account('大廳名'), put({ save: save({ name: '偽造', visited: ['h1'], odometer: 120 }) }), storage)
    expect(first.status).toBe(200)
    const me = (await (await handleAccountRequest(account('大廳名'), get(), storage)).json()) as { player: unknown; save: SaveData }
    expect(me.player).toEqual({ id: 'user-a', name: '大廳名' })
    expect(me.save).toEqual({ version: SAVE_VERSION, name: '大廳名', visited: ['h1'], odometer: 120, build: DEFAULT_BUILD })
  })

  test('[L2-2] 合併：印章取聯集、里程取較大值、組裝採新上傳的', async () => {
    const storage = memoryStorage()
    await handleAccountRequest(account(), put({ save: save({ visited: ['h1', 'h2'], odometer: 500 }) }), storage)
    const build = { ...DEFAULT_BUILD, frame: 'steel', wheel: 'slick' }
    const res = await handleAccountRequest(account(), put({ save: save({ visited: ['h3', 'h1'], odometer: 100, build }) }), storage)
    const body = (await res.json()) as { save: SaveData }
    expect(body.save.visited).toEqual(['h1', 'h2', 'h3'])
    expect(body.save.odometer).toBe(500)
    expect(body.save.build).toEqual(build)
  })

  test('[L2-2] 沒變動時不寫入存檔', async () => {
    const storage = memoryStorage()
    await handleAccountRequest(account(), put({ save: save({ visited: ['h1'] }) }), storage)
    const before = storage.map.get('save')
    await handleAccountRequest(account(), put({ save: save({ visited: ['h1'] }) }), storage)
    expect(storage.map.get('save')).toEqual(before)
    const base = save({ visited: ['h1'] })
    expect(mergeSaves(base, save({ visited: ['h1'] }))).toBe(base)
  })

  test('[L2-2] 沒存過時 GET /api/me 回 save: null，未知路徑回 404', async () => {
    const storage = memoryStorage()
    const me = (await (await handleAccountRequest(account(), get(), storage)).json()) as { save: unknown }
    expect(me.save).toBeNull()
    expect((await handleAccountRequest(account(), new Request(`${BASE}/api/nope`), storage)).status).toBe(404)
  })
})
