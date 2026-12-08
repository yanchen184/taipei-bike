import { useEffect, useState } from 'react'
import { CloudSync, REQUEST_TIMEOUT_MS, createCloudApi, readLocalSave, writeLocalSave } from '../net/cloudSave'
import { DEFAULT_SAVE_API_ORIGIN, describeLobbyError, originOr, withTimeout } from '../net/lobby'
import { lobbySession, lobbyTicket, type LobbyUser } from '../net/lobbySdk'

const SAVE_API_ORIGIN = originOr(import.meta.env.VITE_SAVE_API_ORIGIN, DEFAULT_SAVE_API_ORIGIN)

export type LobbyAccount =
  | { kind: 'checking' }
  /** 連不上大廳：照樣可以用本機存檔玩 */
  | { kind: 'unavailable'; message: string }
  | { kind: 'guest' }
  /** cloud 一定存在；登入時同步失敗則 error 有訊息，之後的存檔仍會重試上傳 */
  | { kind: 'user'; user: LobbyUser; cloud: CloudSync; syncing: boolean; error: string | null }

/** 進標題頁時查大廳登入狀態；已登入就合併雲端與本機存檔，結果寫回 localStorage */
export function useLobbyAccount(): LobbyAccount {
  const [account, setAccount] = useState<LobbyAccount>({ kind: 'checking' })

  useEffect(() => {
    let alive = true
    const update = (next: LobbyAccount) => alive && setAccount(next)
    withTimeout(lobbySession(), REQUEST_TIMEOUT_MS)
      .then(async (user) => {
        if (!user) return update({ kind: 'guest' })
        const cloud = new CloudSync(createCloudApi({ origin: SAVE_API_ORIGIN, ticket: lobbyTicket }))
        update({ kind: 'user', user, cloud, syncing: true, error: null })
        try {
          const { player, save } = await cloud.login(readLocalSave(localStorage))
          if (save) writeLocalSave(localStorage, save)
          update({ kind: 'user', user: { id: player.id, name: player.name }, cloud, syncing: false, error: null })
        } catch (error) {
          update({ kind: 'user', user, cloud, syncing: false, error: describeLobbyError(error) })
        }
      })
      .catch((error: unknown) => update({ kind: 'unavailable', message: describeLobbyError(error) }))
    return () => {
      alive = false
    }
  }, [])

  return account
}
