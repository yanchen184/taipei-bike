import { useEffect, useState } from 'react'
import type { Account } from '../net/app'
import { describeLobbyError } from '../net/lobby'
import { goToLobbyLogin, lobbyLogout, lobbySession, lobbyTicket, type LobbyUser } from '../net/lobbySdk'

type LobbyState = { status: 'checking' } | { status: 'unavailable' } | { status: 'ready'; user: LobbyUser | null }

interface AccountPanelProps {
  /** 目前以大廳帳號登入的身分；null 表示訪客 */
  account: Account | null
  /** 建立或加入房間時鎖住，避免連線途中換身分 */
  locked: boolean
  onAccount: (account: Account | null) => void
}

function useLobbySession(enabled: boolean): LobbyState {
  const [state, setState] = useState<LobbyState>({ status: 'checking' })
  useEffect(() => {
    if (!enabled) return
    let active = true
    setState({ status: 'checking' })
    lobbySession()
      .then((user) => active && setState({ status: 'ready', user }))
      .catch(() => active && setState({ status: 'unavailable' }))
    return () => {
      active = false
    }
  }, [enabled])
  return state
}

const buttonClass =
  'rounded-lg border border-stone-300 px-3 py-2 text-sm font-medium text-stone-800 transition hover:bg-sky-50 disabled:cursor-not-allowed disabled:opacity-50'

/** 標題畫面上的帳號區：訪客可改用遊戲王大廳帳號，登入後可登出回到訪客 */
export function AccountPanel({ account, locked, onAccount }: AccountPanelProps) {
  const lobby = useLobbySession(account === null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const disabled = busy || locked

  async function enterWithLobby() {
    setBusy(true)
    setError(null)
    try {
      const ticket = await lobbyTicket()
      const { signInWithLobbyTicket } = await import('../net/app')
      onAccount(await signInWithLobbyTicket(ticket))
    } catch (e) {
      setError(`大廳帳號登入失敗：${describeLobbyError(e)}`)
    } finally {
      setBusy(false)
    }
  }

  async function logout() {
    setBusy(true)
    setError(null)
    try {
      const { signOutUser } = await import('../net/app')
      await signOutUser()
    } catch (e) {
      setError(`登出失敗：${describeLobbyError(e)}`)
      setBusy(false)
      return
    }
    try {
      await lobbyLogout()
    } catch (e) {
      // 遊戲已回到訪客身分；大廳 session 沒清掉只影響下次是否帶出大廳帳號
      console.warn('大廳登出失敗', e)
    }
    onAccount(null)
    setBusy(false)
  }

  return (
    <section data-testid="account" aria-label="帳號" className="space-y-2 rounded-xl bg-stone-50 px-4 py-3">
      {account ? (
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-stone-700">
            大廳帳號
            <span data-testid="account-name" className="ml-1 font-bold text-stone-900">
              「{account.name ?? '大廳玩家'}」
            </span>
          </p>
          <button type="button" data-testid="lobby-logout" onClick={() => void logout()} disabled={disabled} className={buttonClass}>
            登出
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <p data-testid="account-guest" className="text-sm text-stone-700">
            目前是訪客<span className="ml-1 text-xs text-stone-500">（重新整理後會變成新的玩家）</span>
          </p>
          <GuestLobbyAction lobby={lobby} busy={busy} disabled={disabled} onEnter={() => void enterWithLobby()} />
        </div>
      )}
      {error && (
        <p role="alert" data-testid="account-error" className="text-sm text-red-700">
          {error}
        </p>
      )}
    </section>
  )
}

interface GuestLobbyActionProps {
  lobby: LobbyState
  busy: boolean
  disabled: boolean
  onEnter: () => void
}

function GuestLobbyAction({ lobby, busy, disabled, onEnter }: GuestLobbyActionProps) {
  if (lobby.status === 'checking') return <p className="text-xs text-stone-500">正在確認遊戲王大廳登入狀態…</p>
  if (lobby.status === 'unavailable') return <p className="text-xs text-stone-500">目前連不到遊戲王大廳，仍可用訪客身分遊玩</p>
  if (!lobby.user) {
    return (
      <button type="button" data-testid="lobby-login" onClick={() => void goToLobbyLogin()} disabled={disabled} className={`w-full ${buttonClass}`}>
        登入遊戲王大廳帳號
      </button>
    )
  }
  return (
    <button type="button" data-testid="lobby-enter" onClick={onEnter} disabled={disabled} className={`w-full ${buttonClass}`}>
      {busy ? '正在登入…' : `以大廳帳號「${lobby.user.name}」進入`}
    </button>
  )
}
