import { useSyncExternalStore } from 'react'
import type { RaceController, RaceView } from './controller'

export function useRaceView(controller: RaceController): RaceView {
  return useSyncExternalStore(controller.subscribe, controller.view)
}

/** 只訂閱比賽畫面的一個欄位：計時（每幀變）變動時不重新 render */
export function useRaceField<K extends keyof RaceView>(controller: RaceController, key: K): RaceView[K] {
  return useSyncExternalStore(controller.subscribe, () => controller.view()[key])
}
