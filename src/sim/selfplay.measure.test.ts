import { test } from 'vitest'
import { selfPlay, summarize } from './selfplay'

test.skipIf(!import.meta.env.SELFPLAY_MEASURE)('measure', () => {
  const results = []
  for (let seed = 1; seed <= 12; seed++) for (const round of [1, 2, 3]) {
    const r = selfPlay(seed * 101, round)
    results.push(r)
    console.log(JSON.stringify(r))
  }
  console.log('SUMMARY', JSON.stringify(summarize(results)))
}, 1_800_000)

test.skipIf(!import.meta.env.SELFPLAY_MEASURE)('feel', async () => {
  const { measureFeel } = await import('./selfplay')
  console.log('FEEL', JSON.stringify(measureFeel()))
})
