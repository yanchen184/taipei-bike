import { readFileSync } from 'node:fs'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { ENTRY, doors, standAtDoor } from '../e2e/helpers'

const LOBBY = process.env.LOBBY_URL ?? 'https://game.yanchen.app'
const API = process.env.SAVE_API_URL ?? 'https://bike-api.yanchen.app'
const GAME_ORIGIN = new URL(process.env.LIVE_URL ?? 'https://bike.yanchen.app/').origin

interface Account {
  name: string
  email: string
  password: string
}

/** 既有的大廳帳號；路徑由 LOBBY_ACCOUNTS 指定，檔案不在 repo 內 */
function account(): Account {
  const file = process.env.LOBBY_ACCOUNTS
  if (!file) throw new Error('請設定 LOBBY_ACCOUNTS（大廳帳號 JSON 檔的路徑）')
  const all = JSON.parse(readFileSync(file, 'utf8')) as Record<string, Account>
  const a = all.a
  if (!a?.email || !a.password || !a.name) throw new Error('帳號檔缺少 a 帳號')
  return a
}

/** 在大廳登入後開台北狂騎，等到雲端存檔同步完成 */
async function signInAndOpen(browser: Browser, who: Account): Promise<Page> {
  const context = await browser.newContext({ locale: 'zh-TW' })
  const page = await context.newPage()
  await page.goto(`${LOBBY}/login.html`)
  const form = page.locator('#form-login')
  await form.locator('input[name=email]').fill(who.email)
  await form.locator('input[name=password]').fill(who.password)
  await form.locator('button[type=submit]').click()
  await page.waitForURL((url) => !url.pathname.startsWith('/login'))
  await page.goto(new URL(ENTRY, `${GAME_ORIGIN}/`).href)
  await expect(page.getByTestId('account-name')).toContainText(who.name)
  await expect(page.getByTestId('cloud-status')).toHaveText('雲端存檔已同步')
  return page
}

test.describe('S3 線上大廳與雲端存檔', () => {
  test('[S3-1] 存檔 API 未帶票證回 401、外來來源回 403、遊戲來源的預檢回 204', async ({ request }) => {
    const missing = await request.get(`${API}/api/me`, { headers: { origin: GAME_ORIGIN } })
    expect(missing.status()).toBe(401)
    expect(missing.headers()['access-control-allow-origin']).toBe(GAME_ORIGIN)

    const foreign = await request.get(`${API}/api/me`, { headers: { origin: 'https://evil.example' } })
    expect(foreign.status()).toBe(403)
    expect(foreign.headers()['access-control-allow-origin']).toBeUndefined()

    const preflight = await request.fetch(`${API}/api/save`, {
      method: 'OPTIONS',
      headers: { origin: GAME_ORIGIN, 'access-control-request-method': 'PUT', 'access-control-request-headers': 'authorization,content-type' },
    })
    expect(preflight.status()).toBe(204)
    expect(preflight.headers()['access-control-allow-methods']).toContain('PUT')
  })

  test('[S3-2] 大廳登入後標題顯示大廳暱稱，蓋章後換一個瀏覽器登入同一帳號仍看得到', async ({ browser }, testInfo) => {
    const who = account()
    const pageA = await signInAndOpen(browser, who)
    await pageA.screenshot({ path: testInfo.outputPath('title.png') })
    await pageA.getByTestId('start-solo').click()
    await expect(pageA.getByTestId('clock')).toBeVisible()
    await pageA.waitForFunction(() => window.__taipei !== undefined)

    await pageA.keyboard.press('m')
    const fresh = await pageA.getByTestId('book-entry').evaluateAll((els) =>
      els.filter((el) => el.getAttribute('data-visited') === 'false').map((el) => el.textContent ?? ''),
    )
    await pageA.keyboard.press('m')
    const all = await doors(pageA)
    const target = all.find((d) => fresh.some((text) => text.includes(d.address)))
    test.skip(!target, '這個帳號已經拜訪過所有住家')

    const uploaded = pageA.waitForRequest((r) => r.url() === `${API}/api/save` && r.method() === 'PUT')
    await standAtDoor(pageA, target!)
    await pageA.keyboard.press('e')
    const response = await (await uploaded).response()
    expect(response?.status()).toBe(200)
    await pageA.context().close()

    const pageB = await signInAndOpen(browser, who)
    await pageB.getByTestId('start-solo').click()
    await expect(pageB.getByTestId('clock')).toBeVisible()
    await pageB.keyboard.press('m')
    await expect(pageB.getByTestId('book-entry').filter({ hasText: target!.address })).toHaveAttribute('data-visited', 'true')
    await pageB.screenshot({ path: testInfo.outputPath('book.png') })
    await pageB.context().close()
  })
})
