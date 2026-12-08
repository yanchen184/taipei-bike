/**
 * 驗證遊戲王大廳簽發的 ES256 票證，公鑰取自大廳的 /.well-known/jwks.json。
 * 只用 WebCrypto，Cloudflare Workers 與 Node 都能跑。
 */
export const DEFAULT_LOBBY_ORIGIN = 'https://game.yanchen.app'
/** 大廳 games.json 的遊戲 id，也是票證的 aud */
export const LOBBY_AUDIENCE = 'taipei-bike'
export const PLAYER_NAME_MAX_LENGTH = 12

const MAX_TICKET_LENGTH = 4096
const CLOCK_SKEW_SECONDS = 30
const JWKS_TTL_MS = 10 * 60 * 1000
const JWKS_MIN_REFRESH_MS = 60 * 1000
const DEFAULT_NAME = '大廳玩家'
const TICKET_PATTERN = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/
const LOBBY_ID_PATTERN = /^[A-Za-z0-9-]{1,64}$/
const TICKET_ID_MAX_LENGTH = 128

export interface Jwk {
  kid?: string
  kty: string
  crv: string
  x: string
  y: string
}

export interface LobbyAccount {
  id: string
  name: string
  ticket: { id: string; exp: number }
}

export type KeySource = (refresh?: boolean) => Promise<Jwk[]>

export class TicketError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TicketError'
  }
}

export function base64UrlToBytes(segment: string): Uint8Array<ArrayBuffer> {
  const base64 = segment.replace(/-/g, '+').replace(/_/g, '/')
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4))
  return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}

function decodeJson(segment: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(base64UrlToBytes(segment)))
    if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error('not an object')
    return value as Record<string, unknown>
  } catch {
    throw new TicketError('票證格式錯誤')
  }
}

const trimmed = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)

/** 依字元（含表情符號）截斷到遊戲暱稱上限 */
export const lobbyPlayerName = (name: string): string => [...name].slice(0, PLAYER_NAME_MAX_LENGTH).join('')

async function signatureValid(jwk: Jwk, signature: string, signed: string): Promise<boolean> {
  try {
    const key = await crypto.subtle.importKey(
      'jwk',
      { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y },
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    )
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, base64UrlToBytes(signature), new TextEncoder().encode(signed))
  } catch {
    return false
  }
}

interface VerifyOptions {
  issuer: string
  audience: string
  keys: KeySource
  nowSeconds?: () => number
}

/** 任何不符都丟出 TicketError，訊息可直接顯示給玩家 */
export async function verifyTicket(ticket: unknown, { issuer, audience, keys, nowSeconds = () => Math.floor(Date.now() / 1000) }: VerifyOptions): Promise<LobbyAccount> {
  if (typeof ticket !== 'string' || ticket.length > MAX_TICKET_LENGTH || !TICKET_PATTERN.test(ticket)) {
    throw new TicketError('票證格式錯誤')
  }
  const [head = '', body = '', signature = ''] = ticket.split('.')
  const header = decodeJson(head)
  if (header.alg !== 'ES256') throw new TicketError('票證演算法不符')

  const matches = (key: Jwk) => key.kid === header.kid
  const jwk = (await keys()).find(matches) ?? (await keys(true)).find(matches)
  if (!jwk) throw new TicketError('找不到對應的大廳公鑰')
  if (!(await signatureValid(jwk, signature, `${head}.${body}`))) throw new TicketError('票證簽章無效')

  const payload = decodeJson(body)
  const now = nowSeconds()
  if (payload.iss !== issuer) throw new TicketError('票證簽發者不符')
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
  if (!audiences.includes(audience)) throw new TicketError('票證不是給這款遊戲的')
  if (typeof payload.exp !== 'number' || payload.exp + CLOCK_SKEW_SECONDS < now) throw new TicketError('票證已過期')
  if (typeof payload.iat === 'number' && payload.iat - CLOCK_SKEW_SECONDS > now) throw new TicketError('票證時間無效')
  if (typeof payload.sub !== 'string' || payload.sub === '') throw new TicketError('票證缺少帳號')
  if (!LOBBY_ID_PATTERN.test(payload.sub)) throw new TicketError('票證帳號格式不符')
  if (typeof payload.jti !== 'string' || payload.jti === '' || payload.jti.length > TICKET_ID_MAX_LENGTH) {
    throw new TicketError('票證缺少編號')
  }

  return {
    id: payload.sub,
    name: lobbyPlayerName(trimmed(payload.name) ?? DEFAULT_NAME),
    ticket: { id: payload.jti, exp: payload.exp },
  }
}

type Fetcher = (url: string) => Promise<Response>

/**
 * 取大廳公鑰並快取 10 分鐘；取不到時丟出 TicketError。
 * refresh 會略過快取重取，但距上次取得不滿 1 分鐘時仍用快取。
 */
export function jwksFetcher(origin: string, fetcher: Fetcher = (url) => fetch(url), clock = () => Date.now()): KeySource {
  let cache: { keys: Jwk[]; expiresAt: number; fetchedAt: number } | null = null
  return async (refresh = false) => {
    const now = clock()
    if (cache && (refresh ? now - cache.fetchedAt < JWKS_MIN_REFRESH_MS : cache.expiresAt > now)) return cache.keys
    let response: Response
    try {
      response = await fetcher(`${origin}/.well-known/jwks.json`)
    } catch {
      throw new TicketError('無法取得大廳公鑰（連線失敗）')
    }
    if (!response.ok) throw new TicketError(`無法取得大廳公鑰（HTTP ${response.status}）`)
    const keys = ((await response.json().catch(() => null)) as { keys?: unknown } | null)?.keys
    if (!Array.isArray(keys)) throw new TicketError('無法取得大廳公鑰（格式錯誤）')
    cache = { keys: keys as Jwk[], expiresAt: now + JWKS_TTL_MS, fetchedAt: now }
    return cache.keys
  }
}

export function createLobbyVerifier({ origin = DEFAULT_LOBBY_ORIGIN, audience = LOBBY_AUDIENCE, fetcher }: { origin?: string; audience?: string; fetcher?: Fetcher } = {}) {
  const issuer = origin.replace(/\/+$/, '')
  const keys = jwksFetcher(issuer, fetcher)
  return (ticket: string) => verifyTicket(ticket, { issuer, audience, keys })
}
