import { readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { ENTRY } from '../e2e/helpers'
import { fakeCloud, serveSdk, type FakeUser } from '../e2e/lobbyFake'

const OUT = 'docs/images/pixel-match'
const TARGET = readFileSync('tests/manual/pixel-target-title.html', 'utf8')
const AMING: FakeUser = { id: 'lobby-aming', name: '阿明' }
/** 位置與尺寸的容差（px） */
const TOLERANCE = 4

/** 目標稿的 data-pm → 實作的選擇器 */
const PARTS: Record<string, string> = {
  card: 'form',
  title: 'h1',
  subtitle: '[data-testid=subtitle]',
  account: '[data-testid=account]',
  logout: '[data-testid=lobby-logout]',
  'lobby-home': '[data-testid=lobby-home]',
  name: '[data-testid=name-input]',
  solo: '[data-testid=start-solo]',
  create: '[data-testid=create-room]',
  code: '[data-testid=room-code-input]',
  join: '[data-testid=join-room]',
}

interface Box {
  x: number
  y: number
  w: number
  h: number
  font: number
  lines: number
}

function measure(page: Page, selectors: Record<string, string>): Promise<Record<string, Box>> {
  return page.evaluate((sel) => {
    const out: Record<string, Box> = {}
    for (const [key, s] of Object.entries(sel)) {
      const el = document.querySelector<HTMLElement>(s)
      if (!el) continue
      const r = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5
      const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom)
      out[key] = {
        x: Math.round(r.x),
        y: Math.round(r.y),
        w: Math.round(r.width),
        h: Math.round(r.height),
        font: parseFloat(style.fontSize),
        lines: el.tagName === 'P' || el.tagName === 'H1' ? Math.round((r.height - padding) / lineHeight) : 1,
      }
    }
    return out
  }, selectors)
}

const VIEWPORTS = [
  { label: '390', width: 390, height: 844 },
  { label: '1440', width: 1440, height: 900 },
] as const

for (const vp of VIEWPORTS) {
  test(`標題頁對齊目標稿（${vp.label}）`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, locale: 'zh-TW' })
    const target = await context.newPage()
    await target.setContent(TARGET)
    await target.screenshot({ path: `${OUT}/target-${vp.label}-title.png` })
    const want = await measure(target, Object.fromEntries(Object.keys(PARTS).map((k) => [k, `[data-pm="${k}"]`])))

    await serveSdk(context, AMING)
    await fakeCloud()(context)
    const page = await context.newPage()
    await page.goto(ENTRY)
    await expect(page.getByTestId('cloud-status')).toHaveText('雲端存檔已同步')
    await page.locator('input:focus').evaluate((el) => (el as HTMLInputElement).blur())
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${OUT}/actual-${vp.label}-title.png` })
    const got = await measure(page, PARTS)

    const rows: string[] = []
    const misses: string[] = []
    for (const key of Object.keys(PARTS)) {
      const a = want[key]!
      const b = got[key]
      if (!b) {
        misses.push(`${key} 不存在`)
        continue
      }
      const d = { x: b.x - a.x, y: b.y - a.y, w: b.w - a.w, h: b.h - a.h }
      const ok = Object.values(d).every((v) => Math.abs(v) <= TOLERANCE) && a.font === b.font && a.lines === b.lines
      if (!ok) misses.push(key)
      rows.push(
        `| ${key} | ${a.x},${a.y} ${a.w}×${a.h} ${a.font}px ${a.lines} 行 | ${b.x},${b.y} ${b.w}×${b.h} ${b.font}px ${b.lines} 行 | ${d.x},${d.y} ${d.w}×${d.h} | ${ok ? '✅' : '❌'} |`,
      )
    }
    writeFileSync(
      `${OUT}/diff-${vp.label}-title.md`,
      [
        `# 標題頁 ${vp.label}：目標稿 vs 實作`,
        '',
        `容差：位置與尺寸 ±${TOLERANCE} px，字級與行數要相同。`,
        '',
        '| 元素 | 目標（x,y 寬×高 字級 行數） | 實作 | 差 | 結果 |',
        '|---|---|---|---|---|',
        ...rows,
        '',
      ].join('\n'),
    )

    const sideBySide = await context.newPage()
    await sideBySide.setViewportSize({ width: vp.width * 2 + 24, height: vp.height + 40 })
    const img = (file: string) => `data:image/png;base64,${readFileSync(file).toString('base64')}`
    await sideBySide.setContent(
      `<body style="margin:0;display:flex;gap:24px;font:14px sans-serif;background:#fff">` +
        `<figure style="margin:0"><figcaption style="height:40px;line-height:40px">目標稿</figcaption><img src="${img(`${OUT}/target-${vp.label}-title.png`)}"></figure>` +
        `<figure style="margin:0"><figcaption style="height:40px;line-height:40px">實作</figcaption><img src="${img(`${OUT}/actual-${vp.label}-title.png`)}"></figure></body>`,
    )
    await sideBySide.screenshot({ path: `${OUT}/compare-${vp.label}-title.png` })
    await context.close()
    expect(misses).toEqual([])
  })
}
