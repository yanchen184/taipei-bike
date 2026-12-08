import { useState } from 'react'
import { LOBBY_ORIGIN, goToLobbyLogin, lobbyLogout } from '../net/lobbySdk'
import type { LobbyAccount } from './useLobbyAccount'

const BUTTON =
  'inline-flex min-h-11 items-center justify-center rounded-lg border border-stone-300 px-3 text-sm font-medium text-stone-700 transition active:scale-[0.97] hover:bg-stone-100 disabled:opacity-50'

/** 標題頁上的大廳帳號列：登入狀態、雲端存檔狀態、登入／登出、回大廳 */
export function AccountPanel({ account }: { account: LobbyAccount }) {
  const [leaving, setLeaving] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)

  const run = (action: () => Promise<void>, reload: boolean) => {
    setLeaving(true)
    setActionError(null)
    action()
      .then(() => reload && window.location.reload())
      .catch(() => {
        setActionError('無法連到遊戲王大廳，請稍後再試')
        setLeaving(false)
      })
  }

  return (
    <section data-testid="account" aria-label="遊戲王大廳帳號" className="space-y-2 rounded-xl bg-stone-100/80 px-4 py-3">
      {account.kind === 'checking' && (
        <p data-testid="account-checking" className="flex min-h-11 items-center text-sm text-stone-500">
          正在確認遊戲王大廳登入…
        </p>
      )}
      {account.kind === 'unavailable' && (
        <p role="status" data-testid="account-unavailable" className="text-sm text-stone-600">
          {account.message}。可以先用這台裝置的存檔玩。
        </p>
      )}
      {account.kind === 'guest' && (
        <div data-testid="account-guest" className="flex items-center justify-between gap-3">
          <p className="text-sm text-stone-600">登入後，拜訪紀錄和組裝會存到雲端</p>
          <button type="button" data-testid="lobby-login" disabled={leaving} onClick={() => run(goToLobbyLogin, false)} className={`${BUTTON} shrink-0 border-sky-500 bg-sky-500 text-white hover:bg-sky-400`}>
            用遊戲王大廳登入
          </button>
        </div>
      )}
      {account.kind === 'user' && (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-stone-800">
              <span data-testid="account-name">{account.user.name}</span>
            </p>
            <p data-testid="cloud-status" className={`text-xs ${account.error ? 'text-red-700' : 'text-stone-500'}`}>
              {account.syncing ? '正在同步雲端存檔…' : account.error ? `雲端存檔暫時無法同步：${account.error}` : '雲端存檔已同步'}
            </p>
          </div>
          <button type="button" data-testid="lobby-logout" disabled={leaving} onClick={() => run(lobbyLogout, true)} className={`${BUTTON} shrink-0`}>
            登出
          </button>
        </div>
      )}
      {account.kind !== 'checking' && (
        <a data-testid="lobby-home" href={`${LOBBY_ORIGIN}/`} className="inline-flex min-h-11 items-center text-sm font-medium text-sky-700 underline-offset-4 hover:underline">
          ← 回遊戲王大廳
        </a>
      )}
      {actionError && (
        <p role="alert" data-testid="account-error" className="text-sm text-red-700">
          {actionError}
        </p>
      )}
    </section>
  )
}
