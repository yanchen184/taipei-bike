import { describe, expect, test, vi } from 'vitest'
import { TicketError, jwksFetcher, lobbyPlayerName, verifyTicket, type KeySource } from '../src/lobbyTicket'
import { ISSUER, claims, createSigner, nowSeconds } from './tickets'

const signer = await createSigner()
const other = await createSigner('other-key')
const options = { issuer: ISSUER, audience: 'taipei-bike', keys: (async () => [signer.jwk]) as KeySource }

async function rejects(ticket: unknown, message: string, extra: Partial<typeof options> = {}) {
  const error = await verifyTicket(ticket, { ...options, ...extra }).catch((e: unknown) => e)
  expect(error).toBeInstanceOf(TicketError)
  expect((error as Error).message).toBe(message)
}

describe('L1 大廳登入：票證', () => {
  test('[L1-1] 有效票證回傳帳號、暱稱與票證編號', async () => {
    const exp = nowSeconds() + 300
    expect(await verifyTicket(await signer.sign(claims({ jti: 'ticket-1', exp })), options)).toEqual({
      id: 'user-a',
      name: '阿明',
      ticket: { id: 'ticket-1', exp },
    })
  })

  test('[L1-1] 暱稱依字元截到 12 字，空白暱稱用預設名稱', async () => {
    expect(lobbyPlayerName('😀'.repeat(20))).toBe('😀'.repeat(12))
    expect((await verifyTicket(await signer.sign(claims({ name: '  ' })), options)).name).toBe('大廳玩家')
    expect((await verifyTicket(await signer.sign(claims({ name: '一二三四五六七八九十壹貳參' })), options)).name).toBe('一二三四五六七八九十壹貳')
  })

  test('[L1-1] 格式錯誤、竄改內容、別把鑰匙簽的都拒絕', async () => {
    await rejects('not-a-ticket', '票證格式錯誤')
    await rejects('', '票證格式錯誤')
    await rejects(undefined, '票證格式錯誤')
    const [head, , sig] = (await signer.sign(claims())).split('.')
    const forged = Buffer.from(JSON.stringify(claims({ sub: 'user-b' }))).toString('base64url')
    await rejects(`${head}.${forged}.${sig}`, '票證簽章無效')
    const impostor = await createSigner('test-key')
    await rejects(await impostor.sign(claims()), '票證簽章無效')
  })

  test('[L1-1] 未知 kid 會重取一次公鑰，仍找不到就拒絕', async () => {
    const keys = vi.fn(async () => [signer.jwk])
    await rejects(await other.sign(claims()), '找不到對應的大廳公鑰', { keys })
    expect(keys.mock.calls.some((call: unknown[]) => call[0] === true)).toBe(true)
  })

  test('[L1-1] 演算法、簽發者、遊戲、期限、帳號、編號不符都拒絕', async () => {
    await rejects(await signer.sign(claims(), { alg: 'HS256' }), '票證演算法不符')
    await rejects(await signer.sign(claims({ iss: 'https://evil.test' })), '票證簽發者不符')
    await rejects(await signer.sign(claims({ aud: 'cycling-strategy' })), '票證不是給這款遊戲的')
    await rejects(await signer.sign(claims({ exp: nowSeconds() - 120 })), '票證已過期')
    await rejects(await signer.sign(claims({ iat: nowSeconds() + 600 })), '票證時間無效')
    await rejects(await signer.sign(claims({ sub: '' })), '票證缺少帳號')
    await rejects(await signer.sign(claims({ sub: '../user-b' })), '票證帳號格式不符')
    await rejects(await signer.sign(claims({ jti: undefined })), '票證缺少編號')
    await rejects(await signer.sign(claims({ jti: 'x'.repeat(129) })), '票證缺少編號')
  })

  test('[L1-1] 公鑰快取 10 分鐘，強制重取 1 分鐘內最多一次，取不到回 TicketError', async () => {
    let now = 0
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ keys: [signer.jwk] })))
    const keys = jwksFetcher('http://lobby.test', fetcher, () => now)
    await keys()
    await keys()
    await keys(true)
    expect(fetcher).toHaveBeenCalledTimes(1)
    now = 61_000
    await keys(true)
    expect(fetcher).toHaveBeenCalledTimes(2)
    now = 61_000 + 10 * 60_000 + 1
    await keys()
    expect(fetcher).toHaveBeenCalledTimes(3)

    const down = jwksFetcher('http://lobby.test', async () => new Response('', { status: 503 }))
    await expect(down()).rejects.toThrow('無法取得大廳公鑰（HTTP 503）')
    const offline = jwksFetcher('http://lobby.test', async () => Promise.reject(new Error('net')))
    await expect(offline()).rejects.toThrow('無法取得大廳公鑰（連線失敗）')
  })
})
