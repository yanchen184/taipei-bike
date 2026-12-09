import { devices, expect, test, type CDPSession, type Page } from '@playwright/test'
import { snapshot, startSolo } from './helpers'

type Point = { x: number; y: number }

/** 用 CDP 送真的觸控事件（touchStart → touchMove → 按住 → touchEnd） */
async function swipeAndHold(cdp: CDPSession, from: Point, to: Point, holdMs: number, page: Page): Promise<void> {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
  const steps = 6
  for (let i = 1; i <= steps; i++) {
    const p = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] })
  }
  await page.waitForTimeout(holdMs)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

async function tap(cdp: CDPSession, page: Page, testId: string): Promise<void> {
  const box = await page.getByTestId(testId).boundingBox()
  if (!box) throw new Error(`${testId} 不在畫面上`)
  const p = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

test.describe('D8 觸控操作（桌機）', () => {
  test('[D8-3] 桌機（滑鼠）畫面沒有觸控搖桿與按鈕（E2E）', async ({ page }) => {
    await startSolo(page)
    await expect(page.getByTestId('touch-controls')).toHaveCount(0)
  })
})

test.describe('D8 觸控操作（手機）', () => {
  const { defaultBrowserType: _ignored, ...pixel } = devices['Pixel 5']
  test.use(pixel)

  test('[D8-3] 觸控裝置的畫面有左半邊搖桿與右側按鈕（E2E）', async ({ page }, testInfo) => {
    await startSolo(page)
    await expect(page.getByTestId('touch-controls')).toBeVisible()
    const zone = await page.getByTestId('touch-stick-zone').boundingBox()
    const viewport = page.viewportSize()!
    expect(zone!.x).toBe(0)
    expect(zone!.width).toBeCloseTo(viewport.width / 2, 0)
    await expect(page.getByTestId('touch-interact')).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('d8-3-walk.png') })
  })

  test('[D8-4] 手機上拖曳搖桿往上，角色往前走；按右側「互動」按鈕等同按 E（E2E）', async ({ page }, testInfo) => {
    await startSolo(page)
    const cdp = await page.context().newCDPSession(page)
    const start = (await snapshot(page)).player
    expect(start.mode).toBe('walk')

    const zone = (await page.getByTestId('touch-stick-zone').boundingBox())!
    const origin = { x: zone.x + zone.width / 2, y: zone.y + zone.height / 2 }
    const swipe = swipeAndHold(cdp, origin, { x: origin.x, y: origin.y - 60 }, 1500, page)
    await expect(page.getByTestId('touch-stick')).toBeVisible()
    await page.screenshot({ path: testInfo.outputPath('d8-4-stick.png') })
    await swipe
    await expect(page.getByTestId('touch-stick')).toHaveCount(0)
    const walked = (await snapshot(page)).player
    expect(Math.hypot(walked.pos.x - start.pos.x, walked.pos.z - start.pos.z)).toBeGreaterThan(1)

    await page.evaluate(([x, z, h]) => window.__taipei!.teleport(x!, z!, h), [start.pos.x, start.pos.z, start.heading])
    await tap(cdp, page, 'touch-interact')
    await expect.poll(async () => (await snapshot(page)).player.mode).toBe('drive')
  })

  test('[D8-5] 按鈕依狀態不同：步行、開車、騎車各自一組（E2E）', async ({ page }, testInfo) => {
    await startSolo(page)
    const cdp = await page.context().newCDPSession(page)
    await expect(page.getByTestId('touch-call-car')).toBeVisible()

    await tap(cdp, page, 'touch-interact')
    await expect.poll(async () => (await snapshot(page)).player.mode).toBe('drive')
    await expect(page.getByTestId('touch-handbrake')).toBeVisible()
    await expect(page.getByTestId('touch-horn')).toBeVisible()
    const before = await page.evaluate(() => window.__taipei!.hornPlays())
    await tap(cdp, page, 'touch-horn')
    await expect.poll(() => page.evaluate(() => window.__taipei!.hornPlays())).toBe(before + 1)
    await page.screenshot({ path: testInfo.outputPath('d8-5-drive.png') })

    await tap(cdp, page, 'touch-interact')
    await expect.poll(async () => (await snapshot(page)).player.mode).toBe('walk')
    await page.getByTestId('summon-bike').click()
    await expect.poll(async () => (await snapshot(page)).player.mode).toBe('bike')
    await expect(page.getByTestId('touch-summon')).toBeVisible()
    await expect(page.getByTestId('touch-handbrake')).toHaveCount(0)
    await page.screenshot({ path: testInfo.outputPath('d8-5-bike.png') })
  })
})
