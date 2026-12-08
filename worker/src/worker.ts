/**
 * Cloudflare Worker 入口：驗票後把請求交給該大廳帳號專屬的 Durable Object。
 * 轉給 Durable Object 的是新建的請求，只帶驗證過的帳號，不帶用戶端的標頭。
 */
import { createApp, handleAccountRequest } from './api'
import { createLobbyVerifier, type LobbyAccount } from './lobbyTicket'

const ACCOUNT_HEADER = 'x-lobby-account'

interface DurableObjectStubLike {
  fetch(request: Request): Promise<Response>
}

export interface Env {
  LOBBY_ORIGIN: string
  ALLOWED_ORIGINS: string
  PLAYERS: { idFromName(name: string): unknown; get(id: unknown): DurableObjectStubLike }
}

let cached: { key: string; app: (request: Request) => Promise<Response> } | null = null

function appFor(env: Env) {
  const key = `${env.LOBBY_ORIGIN}|${env.ALLOWED_ORIGINS}`
  if (cached?.key === key) return cached.app
  const verify = createLobbyVerifier({ origin: env.LOBBY_ORIGIN })
  const allowedOrigins = String(env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean)
  const app = createApp({ verify, allowedOrigins, dispatch: (account, request) => forwardToPlayer(env, account, request) })
  cached = { key, app }
  return app
}

export const encodeAccount = (account: LobbyAccount): string =>
  encodeURIComponent(JSON.stringify({ id: account.id, name: account.name, ticket: { id: account.ticket.id, exp: account.ticket.exp } }))
export const decodeAccount = (value: string): LobbyAccount => JSON.parse(decodeURIComponent(value)) as LobbyAccount

export async function forwardToPlayer(env: Env, account: LobbyAccount, request: Request): Promise<Response> {
  const stub = env.PLAYERS.get(env.PLAYERS.idFromName(account.id))
  // 標頭只能放 Latin-1，暱稱可能是中文，所以編碼後再放
  const headers = new Headers({ [ACCOUNT_HEADER]: encodeAccount(account) })
  const init: RequestInit = { method: request.method, headers }
  if (request.method !== 'GET' && request.method !== 'HEAD') init.body = await request.text()
  return stub.fetch(new Request(request.url, init))
}

export default {
  fetch(request: Request, env: Env) {
    return appFor(env)(request)
  },
}

interface DurableObjectStateLike {
  storage: { get<T>(key: string): Promise<T | undefined>; put<T>(key: string, value: T): Promise<void> }
}

/** 每個大廳帳號一個實例；Durable Object 依序處理同一實例的請求，存檔不會互相覆蓋 */
export class PlayerStore {
  constructor(private readonly state: DurableObjectStateLike) {}

  fetch(request: Request): Promise<Response> {
    const account = decodeAccount(request.headers.get(ACCOUNT_HEADER) ?? '')
    return handleAccountRequest(account, request, this.state.storage)
  }
}
