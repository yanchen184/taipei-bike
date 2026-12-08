import { AI_STEP, aiDriver, createAi, riderCircles, stepAi, type AiRider } from './ai'
import { NO_AID, catchupStrength, draftStrength, makeAid, routeProgress } from './aid'
import { aiBuild } from './balance'
import { isDown, restingBike, stepBike, type BikeState } from './bike'
import type { Circle } from './collide'
import { generateCity } from './city'
import { generateCourse } from './course'
import { FINISH_GRACE_MS, MAX_AI, RACE_LIMIT_MS } from './race'
import { BIKE_SPEC, type VehicleSpec } from './vehicle'
import { advanceTraffic, buildRoutes, initTraffic, writeVehicleCircles } from './traffic'

/** 一步內位移超過這個距離視為卡住後被送回路線（騎車極速 12 m/s × 1/30 s 遠小於此） */
const RESPAWN_JUMP = 3

export interface RiderStats {
  /** 完賽秒數；沒完賽為 null */
  finish: number | null
  /** 從騎著變成倒地的次數 */
  crashes: number
  /** 被送回路線的次數 */
  respawns: number
}

export interface SelfPlayResult {
  seed: number
  round: number
  riders: RiderStats[]
}

/** 與比賽中的 AI 迴圈相同：MAX_AI 台 AI 同場、NPC 交通、破風、後追，固定時間步推進到全部完賽或時限 */
export function selfPlay(seed: number, round: number, count = MAX_AI): SelfPlayResult {
  const city = generateCity(seed)
  const course = generateCourse(city, round)
  const ks = Array.from({ length: count }, (_, k) => k)
  const drivers = ks.map((k) => aiDriver(k, aiBuild(course, seed, k)))
  const routes = buildRoutes(city)
  let traffic = initTraffic(city)
  const npc: Circle[] = []
  let ais: AiRider[] = ks.map((k) => createAi(course, k))
  const stats: RiderStats[] = ks.map(() => ({ finish: null, crashes: 0, respawns: 0 }))
  const limit = Math.round(RACE_LIMIT_MS / 1000 / AI_STEP)
  for (let step = 1; step <= limit && stats.some((s) => s.finish === null); step++) {
    traffic = advanceTraffic(traffic, routes, step * AI_STEP)
    npc.length = writeVehicleCircles(routes, traffic.vehicles, npc)
    const leader = Math.max(...ais.map((a) => routeProgress(course, a.cp, a.bike.pos)))
    const prev = ais
    ais = ais.map((ai, k) => {
      const others = ais.filter((_, j) => j !== k).map((o) => ({ pos: o.bike.pos, fin: o.fin, heading: o.bike.heading, speed: o.bike.speed }))
      const ahead = others.filter((o) => !o.fin).map((o) => o.pos)
      const aid = ai.fin ? NO_AID : makeAid(draftStrength(ai.bike, ahead), catchupStrength(leader - routeProgress(course, ai.cp, ai.bike.pos)))
      const riders = riderCircles(others)
      return stepAi(ai, drivers[k]!, course, AI_STEP, city.colliders, [...riders, ...npc], aid, riders)
    })
    ais.forEach((ai, k) => {
      const before = prev[k]!
      const s = stats[k]!
      if (!isDown(before.bike) && isDown(ai.bike)) s.crashes += 1
      if (!ai.fin && Math.hypot(ai.bike.pos.x - before.bike.pos.x, ai.bike.pos.z - before.bike.pos.z) > RESPAWN_JUMP) s.respawns += 1
      if (ai.fin && s.finish === null) s.finish = step * AI_STEP
    })
  }
  return { seed, round, riders: stats }
}

export interface SelfPlaySummary {
  races: number
  /** 完賽人次 ÷ 參賽人次 */
  completion: number
  /** 各局冠軍秒數的中位數 */
  winnerMedian: number
  /** 各局「最後完賽 ÷ 冠軍」的最大值 */
  spreadMax: number
  /** 每位騎士每局平均摔車次數 */
  crashesPerRider: number
  /** 每位騎士每局平均重生次數 */
  respawnsPerRider: number
  /** 在冠軍完成後 FINISH_GRACE_MS 內完成的人次 ÷ 參賽人次（比賽在那一刻結束） */
  withinGrace: number
  /** 拿最多冠軍的那個起跑位置，冠軍數 ÷ 局數 */
  winShareMax: number
}

export function summarize(results: readonly SelfPlayResult[]): SelfPlaySummary {
  const all = results.flatMap((r) => r.riders)
  const winners: number[] = []
  const wins = new Map<number, number>()
  let spreadMax = 0
  let withinGrace = 0
  for (const r of results) {
    const times = r.riders.map((s) => s.finish).filter((t): t is number => t !== null)
    if (times.length === 0) continue
    const best = Math.min(...times)
    winners.push(best)
    spreadMax = Math.max(spreadMax, Math.max(...times) / best)
    withinGrace += times.filter((t) => t <= best + FINISH_GRACE_MS / 1000).length
    const k = r.riders.findIndex((s) => s.finish === best)
    wins.set(k, (wins.get(k) ?? 0) + 1)
  }
  winners.sort((a, b) => a - b)
  return {
    races: results.length,
    completion: all.filter((s) => s.finish !== null).length / all.length,
    winnerMedian: winners.length ? winners[Math.floor(winners.length / 2)]! : NaN,
    spreadMax,
    crashesPerRider: all.reduce((n, s) => n + s.crashes, 0) / all.length,
    respawnsPerRider: all.reduce((n, s) => n + s.respawns, 0) / all.length,
    withinGrace: withinGrace / all.length,
    winShareMax: Math.max(0, ...wins.values()) / results.length,
  }
}

export interface FeelStats {
  /** 從靜止按住踩到 90% 極速的秒數 */
  toCruise: number
  /** 從極速按住煞車到停下的距離（公尺） */
  stopDistance: number
  /** 極速時方向鍵按滿的轉彎半徑（公尺） */
  turnRadiusFast: number
  /** 一半極速時方向鍵按滿的轉彎半徑（公尺） */
  turnRadiusHalf: number
  /** 從滿體力一直按住踩到體力耗盡的秒數 */
  pedalUntilSpent: number
}

const FEEL_DT = 1 / 60
const FEEL_LIMIT = 120 / FEEL_DT
const START = { pos: { x: 0, z: 0 }, heading: 0 }

/** 以 speed 起步、方向鍵按滿滑行 0.25 秒：轉彎半徑 = 走過的弧長 ÷ 轉過的角度 */
function turnRadius(spec: VehicleSpec, speed: number): number {
  let b: BikeState = { ...restingBike(START), speed }
  let arc = 0
  for (let i = 0; i < 15; i++) {
    const next = stepBike(b, spec, { forward: 0, right: 1, handbrake: false }, FEEL_DT, [], [])
    arc += Math.hypot(next.pos.x - b.pos.x, next.pos.z - b.pos.z)
    b = next
  }
  return arc / Math.abs(b.heading)
}

/** 用 stepBike 在空地上量操控手感：沒有碰撞物、沒有加成 */
export function measureFeel(spec: VehicleSpec = BIKE_SPEC): FeelStats {
  let b: BikeState = restingBike(START)
  let t = 0
  for (let i = 0; i < FEEL_LIMIT && b.speed < spec.maxSpeed * 0.9; i++) {
    b = stepBike(b, spec, { forward: 1, right: 0, handbrake: false }, FEEL_DT, [], [])
    t += FEEL_DT
  }
  const toCruise = t
  let s: BikeState = { ...restingBike(START), speed: spec.maxSpeed }
  for (let i = 0; i < FEEL_LIMIT && s.speed > 0; i++) s = stepBike(s, spec, { forward: -1, right: 0, handbrake: false }, FEEL_DT, [], [])
  const stopDistance = Math.hypot(s.pos.x, s.pos.z)
  let p: BikeState = restingBike(START)
  let spent = 0
  for (let i = 0; i < FEEL_LIMIT && !p.stamina.spent; i++) {
    p = stepBike(p, spec, { forward: 1, right: 0, handbrake: false }, FEEL_DT, [], [])
    spent += FEEL_DT
  }
  return {
    toCruise,
    stopDistance,
    turnRadiusFast: turnRadius(spec, spec.maxSpeed),
    turnRadiusHalf: turnRadius(spec, spec.maxSpeed / 2),
    pedalUntilSpent: spent,
  }
}
