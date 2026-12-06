import { NAME_MAX, isValidName } from '../sim/sync'

/** 大廳 games.json 的遊戲 id，也是票證的 aud；與 functions/index.js 一致 */
export const LOBBY_GAME_ID = 'taipei-bike'
/** 大廳帳號在 Firebase Auth 的 uid 前綴；與 functions/lobbyLogin.js 一致 */
export const LOBBY_UID_PREFIX = 'lobby-'
export const DEFAULT_LOBBY_ORIGIN = 'https://game.yanchen.app'

export function lobbyOrigin(configured: string | undefined): string {
  const origin = (configured ?? '').trim().replace(/\/+$/, '')
  return origin || DEFAULT_LOBBY_ORIGIN
}

export function isLobbyUid(uid: string): boolean {
  return uid.startsWith(LOBBY_UID_PREFIX)
}

/** 大廳名稱轉成暱稱：去頭尾空白、截到 NAME_MAX 字；不合暱稱規則時回傳空字串 */
export function lobbyNickname(name: string | null | undefined): string {
  const nickname = Array.from((name ?? '').trim()).slice(0, NAME_MAX).join('').trim()
  return isValidName(nickname) ? nickname : ''
}

function errorCode(error: unknown): string | undefined {
  const code = (error as { code?: unknown } | null)?.code
  return typeof code === 'string' ? code : undefined
}

/** lobbyLogin 拒絕時回傳伺服器的原因（例如「票證不是給這款遊戲的」），其餘錯誤給通用訊息 */
export function describeLobbyError(error: unknown): string {
  const code = errorCode(error)
  // Firebase Functions SDK 會在伺服器訊息後面加上「 [HTTP 狀態碼]」
  if (code === 'functions/unauthenticated' && error instanceof Error) return error.message.replace(/ \[\d{3}\]$/, '')
  if (code === 'functions/unavailable' || code === 'functions/internal') return '登入服務暫時無法使用，請稍後再試'
  // 大廳 SDK 的錯誤帶 HTTP status，message 是大廳給的中文原因
  if (error instanceof Error && typeof (error as Error & { status?: unknown }).status === 'number') return error.message
  return '無法連到遊戲王大廳，請稍後再試'
}
