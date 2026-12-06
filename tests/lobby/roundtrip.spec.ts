import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { test, expect, type Browser, type Page, type Route } from '@playwright/test'
import { ENTRY, joinRoom } from '../e2e/helpers'

type Endpoint = { host: string; port: number }
/** Playwright 以 ESM 載入測試，JSON 不能直接 import，所以從 firebase.json 讀 emulator 位址 */
const { emulators } = JSON.parse(readFileSync('firebase.json', 'utf8')) as { emulators: Record<'auth' | 'database' | 'functions', Endpoint> }
const EMULATOR_PROJECT_ID = 'demo-taipei-bike'
const AUTH_EMULATOR_URL = `http://${emulators.auth.host}:${emulators.auth.port}`
const DATABASE_EMULATOR = emulators.database
const FUNCTIONS_EMULATOR = emulators.functions

const LOBBY = process.env.LOBBY_ORIGIN ?? 'http://localhost:8797'
const OUT = 'docs/screenshots/lobby-sso'
const RTDB = `http://${DATABASE_EMULATOR.host}:${DATABASE_EMULATOR.port}`
const NS = `${EMULATOR_PROJECT_ID}-default-rtdb`
const LOBBY_LOGIN = `http://${FUNCTIONS_EMULATOR.host}:${FUNCTIONS_EMULATOR.port}/${EMULATOR_PROJECT_ID}/us-central1/lobbyLogin`
const TICKET_URL = `${LOBBY}/api/ticket?aud=taipei-bike`
const RUN = Date.now().toString(36)
const PASSWORD = 'taipei-bike-2026'
/** 整備 20 秒＋倒數 3 秒，再加上同步延遲的餘裕 */
const TO_RACING_MS = 40_000

interface LobbyAccount {
  name: string
  email: string
}

const account = (name: string, tag: string): LobbyAccount => ({ name, email: `${tag}-${RUN}@example.test` })

mkdirSync(OUT, { recursive: true })
const evidence: Record<string, unknown> = { run: RUN }

async function shot(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(500)
  await page.screenshot({ path: `${OUT}/${name}.png` })
}

/** 每位玩家一個獨立的 browser context，大廳 session cookie 互不影響 */
async function newPlayer(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ locale: 'zh-TW', viewport: { width: 1280, height: 860 } })
  return context.newPage()
}

function entryUrl(): string {
  return new URL(ENTRY, test.info().project.use.baseURL).href
}

/** 在大廳登入頁註冊；大廳只會導回 https://*.yanchen.app，本機會停在大廳首頁 */
async function registerOnLobby(page: Page, user: LobbyAccount, shotName?: string): Promise<void> {
  await expect(page).toHaveURL(/\/login(\.html)?(\?|$)/)
  await page.locator('#tab-register').click()
  const form = page.locator('#form-register')
  await form.locator('input[name=name]').fill(user.name)
  await form.locator('input[name=email]').fill(user.email)
  await form.locator('input[name=password]').fill(PASSWORD)
  if (shotName) await shot(page, shotName)
  await form.locator('button[type=submit]').click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'))
}

async function loginOnLobby(page: Page, user: LobbyAccount): Promise<void> {
  await expect(page).toHaveURL(/\/login(\.html)?(\?|$)/)
  await page.locator('#form-login input[name=email]').fill(user.email)
  await page.locator('#form-login input[name=password]').fill(PASSWORD)
  await page.locator('#form-login button[type=submit]').click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'))
}

async function enterWithLobby(page: Page, user: LobbyAccount): Promise<void> {
  const enter = page.getByTestId('lobby-enter')
  await expect(enter).toHaveText(`以大廳帳號「${user.name}」進入`)
  await enter.click()
  await expect(page.getByTestId('account-name')).toHaveText(`「${user.name}」`)
  await expect(page.getByTestId('name-input')).toHaveValue(user.name)
}

/** 遊戲登入只存在記憶體裡，重新整理就會變回訪客，所以大廳玩家直接在標題畫面建房／加入 */
async function lobbyCreateRoom(page: Page): Promise<string> {
  await page.getByTestId('create-room').click()
  await expect(page.getByTestId('room-code')).toHaveText(/^[A-Z2-9]{4}$/)
  await page.waitForFunction(() => window.__taipei !== undefined)
  return page.getByTestId('room-code').innerText()
}

async function lobbyJoinRoom(page: Page, code: string): Promise<void> {
  await page.getByTestId('room-code-input').fill(code)
  await page.getByTestId('join-room').click()
  await expect(page.getByTestId('room-code')).toHaveText(code)
  await page.waitForFunction(() => window.__taipei !== undefined)
}

async function roomUid(page: Page): Promise<string> {
  const room = await page.evaluate(() => window.__taipei!.room())
  if (!room) throw new Error('還沒進房間')
  return room.uid
}

async function racePhase(page: Page): Promise<string | undefined> {
  return (await page.evaluate(() => window.__taipei!.race()))?.view.phase
}

/** 瞬移通過每個檢查點直到完成 */
async function finish(page: Page): Promise<void> {
  const race = await page.evaluate(() => window.__taipei!.race())
  if (!race) throw new Error('還沒有比賽')
  for (const [k, c] of race.checkpoints.entries()) {
    await page.evaluate(([x, z]) => window.__taipei!.teleport(x!, z!), [c.x, c.z])
    await expect.poll(async () => (await page.evaluate(() => window.__taipei!.race()))?.view.cp).toBe(k + 1)
  }
}

/** 用這個 context 的大廳 session 拿票證，走跟遊戲一樣的 lobbyLogin → signInWithCustomToken，取得同一個 uid 的 ID token */
async function lobbyIdToken(page: Page): Promise<{ uid: string; idToken: string }> {
  const res = await page.context().request.get(TICKET_URL)
  expect(res.ok()).toBe(true)
  const { ticket } = (await res.json()) as { ticket: string }
  const call = await fetch(LOBBY_LOGIN, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: { ticket } }) })
  const { result } = (await call.json()) as { result: { token: string; uid: string } }
  const sign = await fetch(`${AUTH_EMULATOR_URL}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: result.token, returnSecureToken: true }),
  })
  const { idToken } = (await sign.json()) as { idToken: string }
  return { uid: result.uid, idToken }
}

async function rtdb(method: string, path: string, idToken: string | null, body?: unknown) {
  const auth = idToken ? `&auth=${idToken}` : ''
  const res = await fetch(`${RTDB}/${path}.json?ns=${NS}${auth}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  return { status: res.status, error: res.ok ? null : ((JSON.parse(text) as { error?: string }).error ?? text.slice(0, 120)) }
}

/** emulator 的管理者讀取（Bearer owner）不受安全規則限制 */
async function readRoom(code: string): Promise<Record<string, unknown>> {
  const res = await fetch(`${RTDB}/taipeiBike/rooms/${code}.json?ns=${NS}`, { headers: { Authorization: 'Bearer owner' } })
  return (await res.json()) as Record<string, unknown>
}

const iso = (ms: unknown): string | null => (typeof ms === 'number' ? new Date(ms).toISOString().replace('T', ' ').slice(0, 19) : null)
const esc = (v: unknown): string => String(v ?? 'NULL').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

interface RoomData {
  meta: { creatorUid: string }
  slots?: Record<string, string>
  players?: Record<string, { name: string }>
  states?: Record<string, { t?: number }>
  race?: { meta?: { entrants?: Record<string, number> }; progress?: Record<string, { cp: number; fin?: number }> }
}

/** 把管理者讀到的房間資料排成表格，連同查詢一起截圖 */
async function shotRoom(browser: Browser, code: string, raw: Record<string, unknown>): Promise<void> {
  const room = raw as unknown as RoomData
  const slotOf = Object.fromEntries(Object.entries(room.slots ?? {}).map(([s, uid]) => [uid, s]))
  const rows = Object.entries(room.players ?? {})
    .map(([uid, p]) => ({
      uid,
      slot: slotOf[uid] ?? null,
      'players.name': p.name,
      host: room.meta.creatorUid === uid,
      'states.t': iso(room.states?.[uid]?.t),
      'race.entrants': room.race?.meta?.entrants?.[uid] ?? null,
      'race.progress': room.race?.progress?.[uid] ? `cp=${room.race.progress[uid]!.cp} fin=${iso(room.race.progress[uid]!.fin)}` : null,
    }))
    .sort((x, y) => Number(x.slot) - Number(y.slot))
  const cols = Object.keys(rows[0] ?? {})
  const query = `GET ${RTDB}/taipeiBike/rooms/${code}.json?ns=${NS}\nAuthorization: Bearer owner   (emulator 管理者讀取，不受安全規則限制)`
  const html = `<!doctype html><meta charset="utf-8"><style>
body{font:14px/1.5 system-ui,"Microsoft JhengHei",sans-serif;background:#0f172a;color:#e2e8f0;margin:0;padding:28px}
h1{font-size:20px;margin:0 0 4px}p{color:#94a3b8;margin:0 0 20px}
section{background:#1e293b;border:1px solid #334155;border-radius:10px;padding:14px 16px}
pre{background:#020617;color:#7dd3fc;padding:10px 12px;border-radius:6px;margin:0 0 10px;white-space:pre-wrap;font:13px/1.45 Consolas,monospace}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #334155;padding:6px 8px;text-align:left;font:13px Consolas,"Microsoft JhengHei",monospace;word-break:break-all}
th{background:#334155}</style>
<h1>Realtime Database emulator 房間資料</h1>
<p>比賽結束、小花用自己的 ID token 嘗試改寫阿明的 players／states／slots／race.progress 與 meta（全部 401）之後立即讀取：阿明仍是房主、0 號位與暱稱未變。</p>
<section><pre>${esc(query)}</pre><table><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>${rows
    .map((r) => `<tr>${cols.map((c) => `<td>${esc((r as Record<string, unknown>)[c])}</td>`).join('')}</tr>`)
    .join('')}</table><p style="margin:8px 0 0;font-size:12px">${rows.length} 列</p></section>`
  const page = await browser.newPage({ viewport: { width: 1500, height: 420 } })
  await page.setContent(html)
  await page.screenshot({ path: `${OUT}/d03-db-rtdb-room.png`, fullPage: true })
  await page.close()
}

test('大廳帳號登入、三人連線比賽、伺服器權限、錯票與登出', async ({ browser }) => {
  const ming = account('大廳阿明', 'ming')
  const hua = account('大廳小花', 'hua')
  const mallory = account('大廳試錯', 'mallory')

  // 1. 訪客打開標題畫面，看到登入大廳的入口
  const a = await newPlayer(browser)
  await a.goto(ENTRY)
  await expect(a.getByTestId('account-guest')).toBeVisible()
  await expect(a.getByTestId('lobby-login')).toHaveText('登入遊戲王大廳帳號')
  await shot(a, '01-guest-title')

  // 2. 阿明按「登入遊戲王大廳帳號」→ 大廳註冊 → 回遊戲以大廳帳號進入，暱稱自動帶入
  await a.getByTestId('lobby-login').click()
  await registerOnLobby(a, ming, '02-lobby-register')
  await a.goto(entryUrl())
  await expect(a.getByTestId('lobby-enter')).toBeVisible()
  await shot(a, '03-lobby-enter-button')
  await enterWithLobby(a, ming)
  await shot(a, '04-lobby-signed-in')

  // 3. 小花也用大廳帳號
  const b = await newPlayer(browser)
  await b.goto(`${LOBBY}/login.html`)
  await registerOnLobby(b, hua)
  await b.goto(entryUrl())
  await enterWithLobby(b, hua)

  // 4. 阿明開房，小花與訪客加入；房內名單標出大廳帳號
  const code = await lobbyCreateRoom(a)
  const aUid = await roomUid(a)
  expect(aUid).toMatch(/^lobby-[0-9a-f-]{36}$/)
  await lobbyJoinRoom(b, code)
  const bUid = await roomUid(b)
  expect(bUid).toMatch(/^lobby-[0-9a-f-]{36}$/)
  const g = await newPlayer(browser)
  await joinRoom(g, '訪客小海', code)
  const gUid = await roomUid(g)
  expect(gUid).not.toMatch(/^lobby-/)
  await expect(g.getByTestId('room-player')).toHaveCount(3)
  const row = (name: string) => g.getByTestId('room-player').filter({ hasText: name })
  await expect(row(ming.name).getByTestId('lobby-badge')).toBeVisible()
  await expect(row(hua.name).getByTestId('lobby-badge')).toBeVisible()
  await expect(row('訪客小海').getByTestId('lobby-badge')).toHaveCount(0)
  await shot(g, '05-room-lobby-badges')
  const waiting = await readRoom(code)
  expect((waiting.meta as { creatorUid: string }).creatorUid).toBe(aUid)
  expect(Object.keys(waiting.players as object).sort()).toEqual([aUid, bUid, gUid].sort())

  // 5. 房主開賽：整備 → 倒數 → 騎行，三人依序騎完全部檢查點，看到同一張成績表
  await a.getByTestId('race-ai-count').selectOption('0')
  await a.getByTestId('race-start').click()
  for (const p of [a, b, g]) await expect(p.getByTestId('race-workshop')).toBeVisible()
  await shot(b, '06-race-workshop-lobby-player')
  for (const p of [a, b, g]) await expect.poll(() => racePhase(p), { timeout: TO_RACING_MS }).toBe('racing')
  await shot(a, '07-racing-lobby-host')
  await finish(a)
  await finish(b)
  await finish(g)
  for (const p of [a, b, g]) await expect(p.getByTestId('race-results')).toBeVisible({ timeout: 20_000 })
  const rows = (p: Page) => p.getByTestId('race-result-row').allInnerTexts()
  await expect
    .poll(async () => {
      const [x, y, z] = await Promise.all([rows(a), rows(b), rows(g)])
      return x.length === 3 && x.join('\n') === y.join('\n') && x.join('\n') === z.join('\n')
    }, { timeout: 20_000 })
    .toBe(true)
  const results = await rows(a)
  expect(results[0]).toContain(ming.name)
  expect(results[1]).toContain(hua.name)
  expect(results[2]).toContain('訪客小海')
  await shot(a, '08-race-results-lobby-host')
  await shot(g, '09-race-results-guest')
  const finished = await readRoom(code)
  const race = finished.race as { meta: { n: number; entrants: Record<string, number> }; progress: Record<string, { cp: number; fin?: number }> }
  evidence.race = { code, n: race.meta.n, entrants: race.meta.entrants, progress: race.progress, results }
  expect(Object.keys(race.progress).sort()).toEqual([aUid, bUid, gUid].sort())
  for (const uid of [aUid, bUid, gUid]) expect(race.progress[uid]!.fin).toBeGreaterThan(0)

  // 6. 伺服器權限：小花（大廳帳號）用自己的 ID token 直接打資料庫
  const hToken = await lobbyIdToken(b)
  expect(hToken.uid).toBe(bUid)
  const room = `taipeiBike/rooms/${code}`
  const stateOf = { x: 1, z: 2, h: 0, mode: 'walk', cx: 3, cz: 4, ch: 0, loc: 'outdoor', t: { '.sv': 'timestamp' } }
  const permissions = {
    anonymousRead: await rtdb('GET', room, null),
    overwriteHostPlayer: await rtdb('PUT', `${room}/players/${aUid}`, hToken.idToken, { name: '冒名阿明', joinedAt: { '.sv': 'timestamp' } }),
    overwriteHostState: await rtdb('PUT', `${room}/states/${aUid}`, hToken.idToken, stateOf),
    takeHostSlot: await rtdb('PUT', `${room}/slots/0`, hToken.idToken, bUid),
    forgeHostProgress: await rtdb('PUT', `${room}/race/progress/${aUid}`, hToken.idToken, { n: race.meta.n, cp: 1 }),
    rewriteMeta: await rtdb('PUT', `${room}/meta`, hToken.idToken, { seed: 1, creatorUid: bUid, createdAt: { '.sv': 'timestamp' } }),
    memberRead: await rtdb('GET', room, hToken.idToken),
    writeOwnState: await rtdb('PUT', `${room}/states/${bUid}`, hToken.idToken, stateOf),
  }
  evidence.permissions = permissions
  expect(permissions.anonymousRead.status).toBe(401)
  for (const denied of ['overwriteHostPlayer', 'overwriteHostState', 'takeHostSlot', 'forgeHostProgress', 'rewriteMeta'] as const) {
    expect(permissions[denied].status, denied).toBe(401)
  }
  expect(permissions.memberRead.status).toBe(200)
  expect(permissions.writeOwnState.status).toBe(200)
  const afterAttack = await readRoom(code)
  expect((afterAttack.players as Record<string, { name: string }>)[aUid]!.name).toBe(ming.name)
  expect((afterAttack.slots as Record<string, string>)['0']).toBe(aUid)
  // 玩家關掉頁面後房間會被清掉，所以趁三人都還在房裡時拍資料庫截圖
  await shotRoom(browser, code, afterAttack)

  // 7. 錯誤票證：已登入大廳、但交給遊戲的票證被換掉
  const w = await newPlayer(browser)
  await w.goto(`${LOBBY}/login.html`)
  await registerOnLobby(w, mallory)
  await w.goto(entryUrl())
  await expect(w.getByTestId('lobby-enter')).toBeVisible()
  const ticketFor = async (aud: string): Promise<string> => {
    const res = await w.context().request.get(`${LOBBY}/api/ticket?aud=${aud}`)
    expect(res.ok()).toBe(true)
    return ((await res.json()) as { ticket: string }).ticket
  }
  const forgeSub = (ticket: string, sub: string): string => {
    const [header, payload, signature] = ticket.split('.') as [string, string, string]
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>
    return [header, Buffer.from(JSON.stringify({ ...claims, sub })).toString('base64url'), signature].join('.')
  }
  const wrongTickets: { name: string; ticket: () => Promise<string>; message: string }[] = [
    { name: '10-wrong-ticket-other-game', ticket: () => ticketFor('chess'), message: '票證不是給這款遊戲的' },
    { name: '11-wrong-ticket-forged-account', ticket: async () => forgeSub(await ticketFor('taipei-bike'), aUid.replace(/^lobby-/, '')), message: '票證簽章無效' },
    { name: '12-wrong-ticket-garbage', ticket: async () => 'not-a-ticket', message: '票證格式錯誤' },
  ]
  const ticketResults: Record<string, string> = {}
  for (const wrong of wrongTickets) {
    const ticket = await wrong.ticket()
    await w.route(TICKET_URL, (route: Route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': new URL(w.url()).origin, 'access-control-allow-credentials': 'true' },
        body: JSON.stringify({ ticket }),
      }),
    )
    await w.getByTestId('lobby-enter').click()
    await expect(w.getByTestId('account-error')).toHaveText(`大廳帳號登入失敗：${wrong.message}`)
    await expect(w.getByTestId('account-guest')).toBeVisible()
    await shot(w, wrong.name)
    ticketResults[wrong.name] = (await w.getByTestId('account-error').textContent()) ?? ''
    await w.unroute(TICKET_URL)
  }
  evidence.wrongTickets = ticketResults

  // 換回真的票證就能進入，證明前面失敗不是環境問題；建房後是大廳 uid，不是阿明的
  await enterWithLobby(w, mallory)
  await lobbyCreateRoom(w)
  const wUid = await roomUid(w)
  expect(wUid).toMatch(/^lobby-/)
  expect(wUid).not.toBe(aUid)

  // 8. 登出：遊戲回到訪客、大廳 session 也清掉；再登入拿回同一個大廳帳號
  const a2 = await a.context().newPage()
  await a2.goto(ENTRY)
  await enterWithLobby(a2, ming)
  await a2.getByTestId('lobby-logout').click()
  await expect(a2.getByTestId('account-guest')).toBeVisible()
  await expect(a2.getByTestId('lobby-login')).toBeVisible()
  await shot(a2, '13-logged-out-guest')
  const session = await a2.context().request.get(`${LOBBY}/api/session`)
  evidence.sessionAfterLogout = await session.json()
  expect((evidence.sessionAfterLogout as { user: unknown }).user).toBeNull()

  await a2.getByTestId('lobby-login').click()
  await loginOnLobby(a2, ming)
  await a2.goto(entryUrl())
  await enterWithLobby(a2, ming)
  await shot(a2, '14-relogin-same-account')
  await lobbyCreateRoom(a2)
  expect(await roomUid(a2)).toBe(aUid)

  // 9. 登出後的訪客仍可照常開房（另一頁，不帶大廳登入）
  const a3 = await a.context().newPage()
  await a3.goto(ENTRY)
  await a3.getByTestId('name-input').fill('登出後訪客')
  await lobbyCreateRoom(a3)
  expect(await roomUid(a3)).not.toMatch(/^lobby-/)

  Object.assign(evidence, { uids: { ming: aUid, hua: bUid, guest: gUid, mallory: wUid }, accounts: { ming, hua, mallory }, code })
  writeFileSync(`${OUT}/roundtrip.json`, `${JSON.stringify(evidence, null, 2)}\n`)
})
