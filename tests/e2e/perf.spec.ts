import { expect, test, type Page } from '@playwright/test'
import { startSolo } from './helpers'

/** 量測時間長度 */
const SAMPLE_MS = 4_000

/** 用 requestAnimationFrame 數 SAMPLE_MS 內畫了幾幀，回傳平均 FPS */
function measureFps(page: Page): Promise<number> {
  return page.evaluate(
    (ms) =>
      new Promise<number>((resolve) => {
        let frames = 0
        const start = performance.now()
        const tick = (now: number) => {
          frames++
          if (now - start < ms) requestAnimationFrame(tick)
          else resolve((frames * 1000) / (now - start))
        }
        requestAnimationFrame(tick)
      }),
    SAMPLE_MS,
  )
}

/** WebGL 實際用的繪圖器；SwiftShader 是 CPU 軟體繪圖，量到的是 CPU 不是遊戲 */
function renderer(page: Page): Promise<string> {
  return page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')
    const ext = gl?.getExtension('WEBGL_debug_renderer_info')
    return ext && gl ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown'
  })
}

/** 自由逛街騎車前進時與比賽中各量一次，回傳兩者 */
async function playAndMeasure(page: Page): Promise<{ roam: number; race: number }> {
  await startSolo(page)
  await page.keyboard.down('w')
  const roam = await measureFps(page)
  await page.keyboard.up('w')

  await page.getByTestId('race-ai-count').selectOption('5')
  await page.getByTestId('race-start').click()
  await page.getByTestId('race-go').click()
  await expect.poll(() => page.evaluate(() => window.__taipei!.race()?.view.phase), { timeout: 10_000 }).toBe('racing')
  await page.keyboard.down('w')
  const race = await measureFps(page)
  await page.keyboard.up('w')
  return { roam, race }
}

/** 預設無頭模式用 SwiftShader；改走 ANGLE 讓 WebGL 用到實體 GPU */
test.use({ launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] } })

test.describe('Q3 畫面效能', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('about:blank')
    const gpu = await renderer(page)
    test.info().annotations.push({ type: 'renderer', description: gpu })
    test.skip(/SwiftShader|unknown/.test(gpu), `沒有 GPU（${gpu}），FPS 只反映軟體繪圖`)
  })

  test('[Q3-1] 桌機 1440×900 自由逛街與比賽中平均 FPS ≥ 45', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const fps = await playAndMeasure(page)
    test.info().annotations.push({ type: 'fps', description: JSON.stringify(fps) })
    expect(fps.roam).toBeGreaterThanOrEqual(45)
    expect(fps.race).toBeGreaterThanOrEqual(45)
  })

  test('[Q3-2] 手機 390×844、CPU 降速 4 倍時平均 FPS ≥ 20', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
    const fps = await playAndMeasure(page)
    test.info().annotations.push({ type: 'fps', description: JSON.stringify(fps) })
    expect(fps.roam).toBeGreaterThanOrEqual(20)
    expect(fps.race).toBeGreaterThanOrEqual(20)
  })
})
