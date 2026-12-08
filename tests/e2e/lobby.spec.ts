import { expect, test, type Page } from '@playwright/test'
import { ENTRY, doors, standAtDoor } from './helpers'
import { API, GAME_ORIGIN, LOBBY, fakeCloud, serveSdk, type FakeUser } from './lobbyFake'

const AMING: FakeUser = { id: 'lobby-aming', name: '阿明' }

async function open(page: Page): Promise<void> {
  await page.goto(ENTRY)
  await expect(page.getByTestId('account')).toBeVisible()
}

test.describe('L1 大廳登入', () => {
  test('[L1-4] 已登入大廳：顯示大廳暱稱、雲端已同步，暱稱欄帶入大廳暱稱', async ({ context, page }) => {
    await serveSdk(context, AMING)
    await fakeCloud()(context)
    await open(page)
    await expect(page.getByTestId('account-name')).toContainText('阿明')
    await expect(page.getByTestId('cloud-status')).toHaveText('雲端存檔已同步')
    await expect(page.getByTestId('name-input')).toHaveValue('阿明')
    await expect(page.getByTestId('lobby-logout')).toBeVisible()
    await expect(page.getByTestId('start-solo')).toBeEnabled()
  })

  test('[L1-4] 沒登入大廳：顯示登入按鈕，仍可用本機存檔開始', async ({ context, page }) => {
    await serveSdk(context, null)
    await open(page)
    await expect(page.getByTestId('lobby-login')).toBeVisible()
    await page.getByTestId('name-input').fill('訪客')
    await page.getByTestId('start-solo').click()
    await expect(page.getByTestId('clock')).toBeVisible()
  })

  test('[L1-4] 大廳連不上：顯示原因，仍可開始', async ({ context, page }) => {
    await context.route(`${LOBBY}/**`, (route) => route.abort('connectionrefused'))
    await open(page)
    await expect(page.getByTestId('account-unavailable')).toContainText('可以先用這台裝置的存檔玩')
    await page.getByTestId('name-input').fill('訪客')
    await page.getByTestId('start-solo').click()
    await expect(page.getByTestId('clock')).toBeVisible()
  })

  test('[L1-4] 存檔 API 失敗：標題頁顯示無法同步，仍可開始，遊戲中出現提示', async ({ context, page }) => {
    await serveSdk(context, AMING)
    await context.route(`${API}/**`, (route) =>
      route.fulfill({ status: 500, contentType: 'application/json', headers: { 'access-control-allow-origin': GAME_ORIGIN }, body: '{"error":"伺服器錯誤"}' }),
    )
    await open(page)
    await expect(page.getByTestId('cloud-status')).toContainText('雲端存檔暫時無法同步')
    await page.getByTestId('start-solo').click()
    await expect(page.getByTestId('cloud-error')).toBeVisible()
  })
})

test.describe('L2 雲端存檔', () => {
  test('[L2-4] 在 A 瀏覽器拜訪一戶，換 B 瀏覽器登入同一帳號，手冊顯示已拜訪', async ({ browser }) => {
    const cloud = fakeCloud()
    const a = await browser.newContext()
    await serveSdk(a, AMING)
    await cloud(a)
    const pageA = await a.newPage()
    await open(pageA)
    await expect(pageA.getByTestId('cloud-status')).toHaveText('雲端存檔已同步')
    await pageA.getByTestId('start-solo').click()
    await expect(pageA.getByTestId('clock')).toBeVisible()
    await pageA.waitForFunction(() => window.__taipei !== undefined)
    const all = await doors(pageA)
    const home = all[0]!
    const uploaded = pageA.waitForRequest((r) => r.url() === `${API}/api/save` && r.method() === 'PUT')
    await standAtDoor(pageA, home)
    await pageA.keyboard.press('e')
    await expect(pageA.getByTestId('visited')).toHaveText('已拜訪 1 戶')
    await (await uploaded).response()
    await a.close()

    const b = await browser.newContext()
    await serveSdk(b, AMING)
    await cloud(b)
    const pageB = await b.newPage()
    await open(pageB)
    await expect(pageB.getByTestId('cloud-status')).toHaveText('雲端存檔已同步')
    await pageB.getByTestId('start-solo').click()
    await expect(pageB.getByTestId('clock')).toBeVisible()
    await pageB.keyboard.press('m')
    await expect(pageB.getByTestId('book-count')).toHaveText(`已拜訪 1 / ${all.length}`)
    await expect(pageB.getByTestId('book-entry').filter({ hasText: home.address })).toHaveAttribute('data-visited', 'true')
    await b.close()
  })
})
