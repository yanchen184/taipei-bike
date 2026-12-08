import type { BrowserContext, Route } from '@playwright/test'
import { createApp, handleAccountRequest, type KeyValueStorage } from '../../worker/src/api'
import { TicketError, type LobbyAccount } from '../../worker/src/lobbyTicket'

/** playwright.config.ts 的 webServer 把大廳與存檔 API 指到這兩個假網址 */
export const LOBBY = 'http://lobby.test'
export const API = 'http://api.test'
export const GAME_ORIGIN = 'http://127.0.0.1:5185'

export interface FakeUser {
  id: string
  name: string
}

/** 大廳 SDK 的替身：session / ticket / loginUrl / logout，與正式 SDK 同介面 */
function sdkSource(user: FakeUser | null): string {
  return `
let user = ${JSON.stringify(user)}
export async function session() { return { user } }
export async function ticket(gameId) {
  if (!user) throw new Error('not logged in')
  return { ticket: 'tk:' + encodeURIComponent(JSON.stringify(user)) + ':' + crypto.randomUUID() }
}
export function loginUrl(returnTo) { return '${LOBBY}/login?returnTo=' + encodeURIComponent(returnTo) }
export async function logout() { user = null; return { ok: true } }
`
}

export async function serveSdk(context: BrowserContext, user: FakeUser | null): Promise<void> {
  await context.route(`${LOBBY}/sdk/yc-game-auth.js`, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/javascript',
      headers: { 'access-control-allow-origin': '*' },
      body: sdkSource(user),
    }),
  )
}

/** 假票證 → 帳號；驗票之後走正式 Worker 的 createApp 與 handleAccountRequest */
function verify(ticket: string): Promise<LobbyAccount> {
  const [kind, user, id] = ticket.split(':')
  if (kind !== 'tk' || !user || !id) return Promise.reject(new TicketError('票證格式不符'))
  const parsed = JSON.parse(decodeURIComponent(user)) as FakeUser
  return Promise.resolve({ ...parsed, ticket: { id, exp: Math.floor(Date.now() / 1000) + 300 } })
}

function memoryStorage(): KeyValueStorage {
  const map = new Map<string, unknown>()
  return {
    get: async <T,>(key: string) => structuredClone(map.get(key)) as T | undefined,
    put: async <T,>(key: string, value: T) => {
      map.set(key, structuredClone(value))
    },
  }
}

/** 一組測試共用的雲端：每位玩家一份 storage，跨 browser context 保留 */
export function fakeCloud() {
  const players = new Map<string, KeyValueStorage>()
  const storageOf = (id: string) => {
    if (!players.has(id)) players.set(id, memoryStorage())
    return players.get(id)!
  }
  const app = createApp({
    verify,
    allowedOrigins: [GAME_ORIGIN],
    dispatch: (account, request) => handleAccountRequest(account, request, storageOf(account.id)),
  })
  return async (context: BrowserContext) => {
    await context.route(`${API}/**`, async (route: Route) => {
      const req = route.request()
      const body = req.postData()
      const response = await app(
        new Request(req.url(), { method: req.method(), headers: await req.allHeaders(), body: req.method() === 'GET' ? undefined : body }),
      )
      await route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) })
    })
  }
}
