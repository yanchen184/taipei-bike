import { expect, test, type Page } from '@playwright/test'
import { ENTRY } from '../e2e/helpers'
import { API, GAME_ORIGIN, LOBBY, fakeCloud, serveSdk, type FakeUser } from '../e2e/lobbyFake'

const OUT = 'docs/images/session'
const AMING: FakeUser = { id: 'lobby-aming', name: '阿明' }
const VIEWPORTS = [
  { label: '1440', width: 1440, height: 900 },
  { label: '390', width: 390, height: 844 },
] as const

interface SmallTarget {
  id: string
  width: number
  height: number
}

/** 畫面上看得到、可以按的元素裡，寬或高小於 44 px 的 */
function smallTargets(page: Page): Promise<SmallTarget[]> {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('button, input, select, a[href]')]
      .filter((el) => el.offsetParent !== null && !(el as HTMLButtonElement).disabled)
      .map((el) => {
        const r = el.getBoundingClientRect()
        return { id: el.dataset.testid ?? el.textContent?.trim() ?? el.tagName, width: Math.round(r.width), height: Math.round(r.height) }
      })
      .filter((t) => t.width < 44 || t.height < 44),
  )
}

/** 截圖並記下不到 44 px 的觸控目標，最後整批斷言 */
function recorder(page: Page, label: string) {
  const issues: string[] = []
  return {
    issues,
    async shot(name: string): Promise<void> {
      await page.waitForTimeout(500)
      await page.screenshot({ path: `${OUT}/${label}-${name}.png` })
      for (const t of await smallTargets(page)) issues.push(`${name}: ${t.id} ${t.width}×${t.height}`)
    },
  }
}

async function finishRace(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => window.__taipei!.race()?.view.phase), { timeout: 10_000 }).toBe('racing')
  const checkpoints = await page.evaluate(() => window.__taipei!.race()!.checkpoints)
  for (const [k, c] of checkpoints.entries()) {
    await page.evaluate(([x, z]) => window.__taipei!.teleport(x!, z!), [c.x, c.z])
    await expect.poll(() => page.evaluate(() => window.__taipei!.race()!.view.cp)).toBe(k + 1)
  }
  await expect(page.getByTestId('race-results')).toBeVisible({ timeout: 45_000 })
}

for (const vp of VIEWPORTS) {
  test.describe(`完整一輪 ${vp.label}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } })

    test(`大廳登入 → 開賽 → 成績 → 再來一局 → 回到城市（${vp.label}）`, async ({ context, page }) => {
      test.setTimeout(240_000)
      const r = recorder(page, vp.label)
      await serveSdk(context, AMING)
      await fakeCloud()(context)
      await page.goto(ENTRY)
      await expect(page.getByTestId('cloud-status')).toHaveText('雲端存檔已同步')
      await r.shot('01-title-signed-in')

      await page.getByTestId('start-solo').click()
      await expect(page.getByTestId('race-lobby')).toBeVisible()
      await r.shot('02-city-race-lobby')

      await page.getByTestId('race-start').click()
      await expect(page.getByTestId('race-workshop')).toBeVisible()
      await r.shot('03-workshop')
      await page.getByTestId('race-go').click()
      await expect(page.getByTestId('race-countdown')).toBeVisible()
      await r.shot('04-countdown')
      await expect.poll(() => page.evaluate(() => window.__taipei!.race()?.view.phase), { timeout: 10_000 }).toBe('racing')
      await page.keyboard.down('w')
      await page.waitForTimeout(2000)
      await page.keyboard.up('w')
      await r.shot('05-riding')

      await finishRace(page)
      await r.shot('06-results')

      await page.getByTestId('race-again').click()
      await expect(page.getByTestId('race-workshop')).toBeVisible()
      await page.getByTestId('race-go').click()
      await finishRace(page)
      await r.shot('07-results-again')

      await page.getByTestId('race-back').click()
      await expect(page.getByTestId('race-lobby')).toBeVisible()
      await r.shot('08-back-to-city')

      expect(r.issues, r.issues.join('\n')).toEqual([])
    })

    test(`錯誤狀態：大廳連不上、存檔 API 失敗（${vp.label}）`, async ({ browser }) => {
      const down = await browser.newContext({ viewport: { width: vp.width, height: vp.height } })
      await down.route(`${LOBBY}/**`, (route) => route.abort('connectionrefused'))
      const p1 = await down.newPage()
      const r1 = recorder(p1, vp.label)
      await p1.goto(ENTRY)
      await expect(p1.getByTestId('account-unavailable')).toBeVisible()
      await r1.shot('09-lobby-unavailable')
      await down.close()

      const broken = await browser.newContext({ viewport: { width: vp.width, height: vp.height } })
      await serveSdk(broken, AMING)
      await broken.route(`${API}/**`, (route) =>
        route.fulfill({ status: 500, contentType: 'application/json', headers: { 'access-control-allow-origin': GAME_ORIGIN }, body: '{"error":"伺服器錯誤"}' }),
      )
      const p2 = await broken.newPage()
      const r2 = recorder(p2, vp.label)
      await p2.goto(ENTRY)
      await expect(p2.getByTestId('cloud-status')).toContainText('暫時無法同步')
      await r2.shot('10-cloud-error-title')
      await p2.getByTestId('start-solo').click()
      await expect(p2.getByTestId('cloud-error')).toBeVisible()
      await r2.shot('11-cloud-error-game')
      await broken.close()

      expect([...r1.issues, ...r2.issues]).toEqual([])
    })
  })
}
