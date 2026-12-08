/**
 * 台北狂騎存檔 API。身分只來自大廳票證，請求內容裡的暱稱一律不採用。
 * createApp 負責 CORS 與驗票；handleAccountRequest 只處理已驗證帳號自己的存檔。
 */
import { emptySave, mergeSaves, parseSave, type SaveData } from '../../src/sim/save'
import { TicketError, type LobbyAccount } from './lobbyTicket'

export const MAX_BODY_BYTES = 16 * 1024
/** 拜訪紀錄上限：全城可拜訪住家遠少於此數 */
export const MAX_VISITED = 500
const SAVE_KEY = 'save'
const USED_TICKETS_KEY = 'usedTickets'
const CLOCK_SKEW_SECONDS = 30

export interface KeyValueStorage {
  get<T>(key: string): Promise<T | undefined>
  put<T>(key: string, value: T): Promise<void>
}

class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })

const errorResponse = (status: number, message: string) => json(status, { error: message })

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text()
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) throw new ApiError(413, '請求內容太大')
  try {
    const body: unknown = JSON.parse(text)
    if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object')
    return body as Record<string, unknown>
  } catch {
    throw new ApiError(400, '請求內容不是有效的 JSON')
  }
}

function incomingSave(body: Record<string, unknown>, name: string): SaveData {
  const save = parseSave(body.save)
  if (!save) throw new ApiError(400, '存檔格式不符')
  if (save.visited.length > MAX_VISITED) throw new ApiError(400, '拜訪紀錄太多')
  if (save.odometer < 0) throw new ApiError(400, '里程不能是負數')
  return { ...save, name }
}

/** 票證只能用一次：記下已用過的 jti 到票證過期為止，重複送同一張票證回 401 */
async function consumeTicket(storage: KeyValueStorage, ticket: LobbyAccount['ticket'], nowMs: number) {
  const nowSeconds = Math.floor(nowMs / 1000)
  const used = (await storage.get<Record<string, number>>(USED_TICKETS_KEY)) ?? {}
  if (Object.prototype.hasOwnProperty.call(used, ticket.id)) throw new ApiError(401, '票證已使用過')
  const live = Object.fromEntries(Object.entries(used).filter(([, exp]) => exp + CLOCK_SKEW_SECONDS >= nowSeconds))
  await storage.put(USED_TICKETS_KEY, { ...live, [ticket.id]: ticket.exp })
}

/** 同一帳號的請求必須依序執行，由 Durable Object 保證 */
export async function handleAccountRequest(account: LobbyAccount, request: Request, storage: KeyValueStorage, now = () => Date.now()): Promise<Response> {
  try {
    await consumeTicket(storage, account.ticket, now())
    const player = { id: account.id, name: account.name }
    const stored = (await storage.get<SaveData>(SAVE_KEY)) ?? null
    const route = `${request.method} ${new URL(request.url).pathname}`

    if (route === 'GET /api/me') return json(200, { player, save: stored && { ...stored, name: account.name } })
    if (route === 'PUT /api/save') {
      const incoming = incomingSave(await readBody(request), account.name)
      const next = mergeSaves(stored ?? emptySave(account.name), incoming)
      if (next !== stored) await storage.put(SAVE_KEY, next)
      return json(200, { player, save: next })
    }
    return errorResponse(404, '找不到這個 API')
  } catch (error) {
    if (error instanceof ApiError) return errorResponse(error.status, error.message)
    throw error
  }
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, PUT, OPTIONS',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-max-age': '600',
    vary: 'Origin',
  }
}

function withHeaders(response: Response, headers: Record<string, string>): Response {
  const merged = new Headers(response.headers)
  for (const [key, value] of Object.entries(headers)) merged.set(key, value)
  return new Response(response.body, { status: response.status, headers: merged })
}

interface AppOptions {
  verify: (ticket: string) => Promise<LobbyAccount>
  allowedOrigins: readonly string[]
  dispatch: (account: LobbyAccount, request: Request) => Promise<Response>
}

/** 沒帶 Origin 的請求（非瀏覽器）照常驗票；帶了但不在白名單就回 403 */
export function createApp({ verify, allowedOrigins, dispatch }: AppOptions) {
  const allowed = new Set(allowedOrigins)
  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get('origin')
    if (origin && !allowed.has(origin)) return errorResponse(403, '來源網站不在允許清單')
    const cors = origin ? corsHeaders(origin) : {}
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })

    const header = request.headers.get('authorization') ?? ''
    const ticket = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : ''
    if (!ticket) return withHeaders(errorResponse(401, '缺少大廳票證'), cors)

    let account: LobbyAccount
    try {
      account = await verify(ticket)
    } catch (error) {
      if (error instanceof TicketError) return withHeaders(errorResponse(401, error.message), cors)
      console.error('verify ticket failed', error)
      return withHeaders(errorResponse(500, '伺服器錯誤'), cors)
    }

    try {
      return withHeaders(await dispatch(account, request), cors)
    } catch (error) {
      console.error('request failed', error)
      return withHeaders(errorResponse(500, '伺服器錯誤'), cors)
    }
  }
}
