import { describe, expect, test } from 'vitest'
import { measureFeel, selfPlay, summarize, type SelfPlaySummary } from './selfplay'

/** 12 局：seed 101、202 … 1212，賽道第 1、2、3 局輪流；區間的理由見 docs/acceptance.md「玩法代理指標」 */
function run(): SelfPlaySummary {
  return summarize(Array.from({ length: 12 }, (_, i) => selfPlay((i + 1) * 101, (i % 3) + 1)))
}

describe('Q1 AI 自我對戰', () => {
  const s = run()

  test('[Q1-1] 5 台 AI 同場 12 局全部在 5 分鐘時限內完賽', () => {
    expect(s.completion).toBe(1)
  })

  test('[Q1-2] 冠軍秒數的中位數在 60–150 秒', () => {
    expect(s.winnerMedian).toBeGreaterThanOrEqual(60)
    expect(s.winnerMedian).toBeLessThanOrEqual(150)
  })

  test('[Q1-3] 冠軍完成後 30 秒內完成的人次 ≥ 80%，最後一名不超過冠軍的 2 倍', () => {
    expect(s.withinGrace).toBeGreaterThanOrEqual(0.8)
    expect(s.spreadMax).toBeLessThanOrEqual(2)
  })

  test('[Q1-4] 每人每局摔車 ≤ 2 次、卡住移回 ≤ 0.3 次', () => {
    expect(s.crashesPerRider).toBeLessThanOrEqual(2)
    expect(s.respawnsPerRider).toBeLessThanOrEqual(0.3)
  })

  test('[Q1-5] 沒有一個起跑位置拿超過一半的冠軍', () => {
    expect(s.winShareMax).toBeLessThanOrEqual(0.5)
  })
})

describe('Q2 操控手感', () => {
  const f = measureFeel()

  test('[Q2-1] 從靜止踩到 90% 極速 2–6 秒', () => {
    expect(f.toCruise).toBeGreaterThanOrEqual(2)
    expect(f.toCruise).toBeLessThanOrEqual(6)
  })

  test('[Q2-2] 從極速煞到停 8–20 公尺', () => {
    expect(f.stopDistance).toBeGreaterThanOrEqual(8)
    expect(f.stopDistance).toBeLessThanOrEqual(20)
  })

  test('[Q2-3] 極速時轉彎半徑 6–20 公尺，一半極速時 1.5–6 公尺且比極速時小', () => {
    expect(f.turnRadiusFast).toBeGreaterThanOrEqual(6)
    expect(f.turnRadiusFast).toBeLessThanOrEqual(20)
    expect(f.turnRadiusHalf).toBeGreaterThanOrEqual(1.5)
    expect(f.turnRadiusHalf).toBeLessThanOrEqual(6)
    expect(f.turnRadiusHalf).toBeLessThan(f.turnRadiusFast)
  })

  test('[Q2-4] 從滿體力一直踩約 8 秒耗光（6–10 秒）', () => {
    expect(f.pedalUntilSpent).toBeGreaterThanOrEqual(6)
    expect(f.pedalUntilSpent).toBeLessThanOrEqual(10)
  })
})
