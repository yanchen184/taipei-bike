import { afterAll, beforeAll, beforeEach, describe, test } from 'vitest'
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing'
import { rulesEnv } from './client'

let env: RulesTestEnvironment

const ROOM = 'taipeiBike/rooms/LBBY'
const NOW = { '.sv': 'timestamp' }
const HOST = 'lobby-816fea88-ffd2-4038-82d8-ab1a8ceb4b7c'
const GUEST = 'aB3xGuestUid'
const state = { x: 1, z: 2, h: 0, mode: 'walk', cx: 3, cz: 4, ch: 0, loc: 'outdoor', t: NOW }

/** lobbyLogin 發的自訂 token 帶 lobby: true */
const lobbyDb = (uid: string) => env.authenticatedContext(uid, { lobby: true }).database()
const guestDb = (uid: string) => env.authenticatedContext(uid).database()
const join = (db: ReturnType<typeof guestDb>, uid: string, slot: string, name: string) =>
  db.ref(ROOM).update({ [`slots/${slot}`]: uid, [`players/${uid}`]: { name, joinedAt: NOW } })

beforeAll(async () => {
  env = await rulesEnv()
})

beforeEach(async () => {
  await env.clearDatabase()
  await env.withSecurityRulesDisabled(async (ctx) => {
    await ctx.database().ref(ROOM).set({
      meta: { seed: 7, creatorUid: HOST, createdAt: 1 },
      slots: { '0': HOST },
      players: { [HOST]: { name: '大廳騎士', joinedAt: 1 } },
      states: { [HOST]: { ...state, t: 1 } },
    })
  })
})

afterAll(() => env.cleanup())

describe('大廳帳號在安全規則裡和一般玩家一樣以 uid 判斷', () => {
  test('大廳帳號可以建立房間、加入、寫自己的狀態', async () => {
    const other = 'lobby-0f6b2c1e-1111-4222-8333-444455556666'
    await assertSucceeds(lobbyDb(other).ref('taipeiBike/rooms/NEW2/meta').set({ seed: 1, creatorUid: other, createdAt: NOW }))
    await assertSucceeds(join(lobbyDb(other), other, '1', '第二位'))
    await assertSucceeds(lobbyDb(other).ref(`${ROOM}/states/${other}`).set(state))
  })

  test('訪客不能冒用或改寫大廳帳號的位子、玩家資料與狀態', async () => {
    await assertSucceeds(join(guestDb(GUEST), GUEST, '1', '訪客'))
    await assertFails(guestDb(GUEST).ref(`${ROOM}/players/${HOST}`).set({ name: '冒名', joinedAt: NOW }))
    await assertFails(guestDb(GUEST).ref(`${ROOM}/states/${HOST}`).set(state))
    await assertFails(guestDb(GUEST).ref(`${ROOM}/slots/0`).set(GUEST))
    await assertFails(guestDb(GUEST).ref(`${ROOM}/meta`).set({ seed: 2, creatorUid: GUEST, createdAt: NOW }))
  })

  test('其他大廳帳號也不能改寫別人的資料', async () => {
    const other = 'lobby-0f6b2c1e-1111-4222-8333-444455556666'
    await assertFails(lobbyDb(other).ref(`${ROOM}/players/${HOST}`).remove())
    await assertFails(lobbyDb(other).ref(`${ROOM}/states/${HOST}`).set(state))
  })
})
