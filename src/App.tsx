import { useEffect, useMemo, useState } from 'react'
import type * as THREE from 'three'
import { playHorn } from './game/audio'
import { debugEnabled, installDebug } from './game/debug'
import { GameEngine } from './game/engine'
import { EngineContext } from './game/EngineContext'
import { createKeyboard } from './game/input'
import { OnlineSession } from './game/online'
import { OnlineContext } from './game/OnlineContext'
import { freeRoam } from './modes/freeRoam'
import { createModeManager } from './modes/manager'
import { createRace } from './modes/race'
import { localRaceLink, onlineRaceLink } from './modes/race/link'
import { RaceLobby } from './modes/race/RaceLobby'
import { useActiveMode } from './modes/useActiveMode'
import { World } from './render/World'
import { SAVE_KEY, loadSave } from './sim/save'
import type { CloudSync } from './net/cloudSave'
import { syncedStorage } from './net/cloudSave'
import { CloudBanner } from './ui/CloudBanner'
import { Hud } from './ui/Hud'
import { RoomPanel } from './ui/RoomPanel'
import { SceneErrorBoundary } from './ui/SceneErrorBoundary'
import { StampBook } from './ui/StampBook'
import { TouchControls } from './ui/TouchControls'
import { Title } from './ui/Title'
import { useLobbyAccount } from './ui/useLobbyAccount'

/** 單人模式的城市 seed；連線時改用房間的 seed */
const SOLO_SEED = 20261009

interface Session {
  engine: GameEngine
  online: OnlineSession | null
  /** 登入大廳的玩家才有；比賽仍是匿名 */
  cloud: CloudSync | null
}

function Game({ engine, online, cloud }: Session) {
  const [keyboard] = useState(createKeyboard)
  const [scene, setScene] = useState<THREE.Scene | null>(null)
  const modes = useMemo(() => createModeManager({ engine }), [engine])
  const race = useMemo(
    () =>
      online
        ? createRace(engine, onlineRaceLink(online), modes, {
            positionOf: online.bikePositionOf,
            onError: (e) => online.store.setError(e.message),
          })
        : createRace(engine, localRaceLink('solo', engine.state.save.name), modes),
    [engine, online, modes],
  )
  const mode = useActiveMode(modes)

  useEffect(() => keyboard.attach(window, (action) => engine.action(action)), [keyboard, engine])
  useEffect(() => race.connect(), [race])
  useEffect(
    () => (debugEnabled(window.location) ? installDebug(window, engine, online, scene, race) : undefined),
    [engine, online, scene, race],
  )
  useEffect(() => online?.start(() => engine.state.player), [online, engine])

  return (
    <EngineContext.Provider value={engine}>
      <OnlineContext.Provider value={online}>
        <div data-mode={mode.id} className="relative h-screen w-screen overflow-hidden bg-black select-none">
          <SceneErrorBoundary>
            <World keyboard={keyboard} ModeScene={mode.Scene} onScene={setScene} />
          </SceneErrorBoundary>
          <TouchControls keyboard={keyboard} racing={mode !== freeRoam} />
          <Hud racing={mode !== freeRoam} />
          <RoomPanel />
          <mode.Hud />
          {mode === freeRoam && <RaceLobby controller={race} />}
          <StampBook />
          {cloud && <CloudBanner cloud={cloud} />}
        </div>
      </OnlineContext.Provider>
    </EngineContext.Provider>
  )
}

function newEngine(seed: number, name: string, cloud: CloudSync | null, worldTime?: () => number): GameEngine {
  const storage = cloud ? syncedStorage(localStorage, (save) => cloud.offer(save)) : localStorage
  return new GameEngine({ seed, name, storage, now: () => Date.now(), onHorn: playHorn, worldTime })
}

export default function App() {
  const initial = useMemo(() => loadSave(localStorage.getItem(SAVE_KEY)), [])
  const [session, setSession] = useState<Session | null>(null)
  const account = useLobbyAccount()
  const cloud = account.kind === 'user' ? account.cloud : null

  const startSolo = (name: string) => setSession({ engine: newEngine(SOLO_SEED, name, cloud), online: null, cloud })

  const startOnline = async (name: string, code: string | null) => {
    const { openRoom } = await import('./net/app')
    const online = new OnlineSession(await openRoom(name, code))
    setSession({ engine: newEngine(online.link.meta.seed, name, cloud, online.worldTime), online, cloud })
  }

  if (!session) return <Title initialName={initial.save.name} saveWasReset={initial.reset} account={account} onStart={startSolo} onOnline={startOnline} />
  return <Game engine={session.engine} online={session.online} cloud={session.cloud} />
}
