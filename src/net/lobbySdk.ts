import { DEFAULT_LOBBY_ORIGIN, LOBBY_GAME_ID, originOr } from './lobby'

/** 遊戲王大廳 SDK（/sdk/yc-game-auth.js）的介面 */
interface LobbySdk {
  session(): Promise<{ user: LobbyUser | null }>
  ticket(gameId: string): Promise<{ ticket: string }>
  loginUrl(returnTo: string): string
  logout(): Promise<unknown>
}

export interface LobbyUser {
  id: string
  name: string
}

export const LOBBY_ORIGIN = originOr(import.meta.env.VITE_LOBBY_ORIGIN, DEFAULT_LOBBY_ORIGIN)

let sdkPromise: Promise<LobbySdk> | null = null

function loadSdk(): Promise<LobbySdk> {
  sdkPromise ??= (import(/* @vite-ignore */ `${LOBBY_ORIGIN}/sdk/yc-game-auth.js`) as Promise<LobbySdk>).catch((error: unknown) => {
    sdkPromise = null
    throw error
  })
  return sdkPromise
}

/** 目前登入大廳的玩家；沒登入回 null，連不上大廳時丟出錯誤 */
export async function lobbySession(): Promise<LobbyUser | null> {
  return (await (await loadSdk()).session()).user
}

/** 向大廳要一張給台北狂騎的 5 分鐘票證 */
export async function lobbyTicket(): Promise<string> {
  return (await (await loadSdk()).ticket(LOBBY_GAME_ID)).ticket
}

/** 轉到大廳登入頁，登入後回到目前網址 */
export async function goToLobbyLogin(): Promise<void> {
  window.location.assign((await loadSdk()).loginUrl(window.location.href))
}

export async function lobbyLogout(): Promise<void> {
  await (await loadSdk()).logout()
}
