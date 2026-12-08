import { NAME_MAX, isValidName } from '../sim/sync'

/** 大廳 games.json 的遊戲 id，也是票證的 aud；與 worker/src/lobbyTicket.ts 一致 */
export const LOBBY_GAME_ID = 'taipei-bike'
export const DEFAULT_LOBBY_ORIGIN = 'https://game.yanchen.app'
export const DEFAULT_SAVE_API_ORIGIN = 'https://bike-api.yanchen.app'

/** 去頭尾空白與結尾斜線；沒設定時用 fallback */
export function originOr(configured: string | undefined, fallback: string): string {
  const origin = (configured ?? '').trim().replace(/\/+$/, '')
  return origin || fallback
}

/** 大廳名稱轉成暱稱：去頭尾空白、依字元截到 NAME_MAX 字；不合暱稱規則時回傳空字串 */
export function lobbyNickname(name: string | null | undefined): string {
  const nickname = Array.from((name ?? '').trim()).slice(0, NAME_MAX).join('').trim()
  return isValidName(nickname) ? nickname : ''
}

/** 大廳 SDK 與存檔 API 的錯誤帶 HTTP status，message 是中文原因；其餘錯誤視為連不上 */
export function describeLobbyError(error: unknown): string {
  if (error instanceof Error && typeof (error as Error & { status?: unknown }).status === 'number') return error.message
  return '無法連到遊戲王大廳，請稍後再試'
}

/** ms 內沒有結果就以 TypeError 失敗，讓卡住的大廳請求不會一直擋住開始鍵 */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TypeError('timeout')), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}
