// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test } from 'vitest'
import type { CloudSync } from '../net/cloudSave'
import { Title } from './Title'
import type { LobbyAccount } from './useLobbyAccount'

afterEach(cleanup)

const user = (name: string): LobbyAccount => ({
  kind: 'user',
  user: { id: 'u1', name },
  cloud: {} as CloudSync,
  syncing: false,
  error: null,
})

function renderTitle(initialName: string, account: LobbyAccount) {
  const noop = () => Promise.resolve()
  const props = { initialName, saveWasReset: false, onStart: () => {}, onOnline: noop }
  const view = render(<Title {...props} account={account} />)
  const rerender = (next: LobbyAccount) => view.rerender(<Title {...props} account={next} />)
  return { input: () => screen.getByTestId('name-input') as HTMLInputElement, rerender }
}

describe('Title 暱稱', () => {
  test('[L1-4] 存檔沒有暱稱時，大廳登入後帶入大廳名稱', () => {
    const { input, rerender } = renderTitle('', { kind: 'checking' })
    rerender(user('大廳阿明'))
    expect(input().value).toBe('大廳阿明')
  })

  test('[L1-4] 大廳帳號確認前玩家已輸入的暱稱，不會被大廳名稱蓋掉', () => {
    const { input, rerender } = renderTitle('', { kind: 'checking' })
    fireEvent.change(input(), { target: { value: '玩家A' } })
    rerender(user('大廳阿明'))
    expect(input().value).toBe('玩家A')
  })

  test('[L1-4] 存檔裡已有暱稱時，大廳登入後仍用存檔的暱稱', () => {
    const { input, rerender } = renderTitle('小華', { kind: 'checking' })
    rerender(user('大廳阿明'))
    expect(input().value).toBe('小華')
  })

  test('[L1-4] 大廳名稱帶入後玩家改掉，同步完成時不會被改回', () => {
    const { input, rerender } = renderTitle('', { kind: 'checking' })
    rerender({ ...user('大廳阿明'), syncing: true } as LobbyAccount)
    fireEvent.change(input(), { target: { value: '玩家B' } })
    rerender(user('大廳阿明二號'))
    expect(input().value).toBe('玩家B')
  })
})
