import { describe, expect, it } from 'vitest'
import { DEFAULT_LOBBY_ORIGIN, describeLobbyError, isLobbyUid, lobbyNickname, lobbyOrigin } from './lobby'

function codedError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code })
}

describe('lobbyOrigin', () => {
  it('沒設定時用正式大廳', () => {
    expect(lobbyOrigin(undefined)).toBe(DEFAULT_LOBBY_ORIGIN)
    expect(lobbyOrigin('  ')).toBe(DEFAULT_LOBBY_ORIGIN)
  })

  it('去掉結尾斜線與空白', () => {
    expect(lobbyOrigin(' http://localhost:8797/ ')).toBe('http://localhost:8797')
  })
})

describe('isLobbyUid', () => {
  it('只認 lobby- 前綴', () => {
    expect(isLobbyUid('lobby-816fea88')).toBe(true)
    expect(isLobbyUid('aB3xLobby')).toBe(false)
  })
})

describe('lobbyNickname', () => {
  it('去頭尾空白', () => {
    expect(lobbyNickname('  小明  ')).toBe('小明')
  })

  it('截到 12 字，不切斷 emoji', () => {
    expect(lobbyNickname('一二三四五六七八九十壹貳參')).toBe('一二三四五六七八九十壹貳')
    expect(lobbyNickname('🚲🚲🚲')).toBe('🚲🚲🚲')
  })

  it('不合暱稱規則時回空字串', () => {
    expect(lobbyNickname('甲')).toBe('')
    expect(lobbyNickname(null)).toBe('')
  })
})

describe('describeLobbyError', () => {
  it('伺服器拒絕票證時顯示原因並去掉 HTTP 狀態碼', () => {
    expect(describeLobbyError(codedError('functions/unauthenticated', '票證不是給這款遊戲的 [401]'))).toBe('票證不是給這款遊戲的')
  })

  it('登入服務掛掉時給通用訊息', () => {
    expect(describeLobbyError(codedError('functions/internal', 'INTERNAL'))).toBe('登入服務暫時無法使用，請稍後再試')
  })

  it('大廳 SDK 錯誤顯示大廳給的原因', () => {
    expect(describeLobbyError(Object.assign(new Error('請先登入'), { status: 401 }))).toBe('請先登入')
  })

  it('其他錯誤視為連不到大廳', () => {
    expect(describeLobbyError(new TypeError('Failed to fetch'))).toBe('無法連到遊戲王大廳，請稍後再試')
  })
})
