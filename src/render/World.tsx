import { Canvas, useFrame } from '@react-three/fiber'
import { Suspense, use, useMemo, type ComponentType, type ReactNode } from 'react'
import type * as THREE from 'three'
import { useEngine, useHudField } from '../game/EngineContext'
import type { Keyboard } from '../game/input'
import { Atmosphere, skyBackground } from './Atmosphere'
import { CameraRig } from './CameraRig'
import { CityStatic } from './city/CityStatic'
import { InteriorView } from './InteriorView'
import { PlayerView } from './PlayerView'
import { RemotePlayers } from './RemotePlayers'
import { Signals } from './Signals'
import { loadTextures } from './textures'
import { TrafficCars } from './TrafficCars'

/** 每幀先推進遊戲狀態，再由其他元件讀 state 畫面 */
function GameLoop({ keyboard }: { keyboard: Keyboard }) {
  const engine = useEngine()
  useFrame((_, delta) => engine.update(delta, keyboard.axes()), -1)
  return null
}

/** 貼圖載入完成前不畫場景物件 */
function TexturesReady({ children }: { children: ReactNode }) {
  use(loadTextures())
  return children
}

function Outdoors() {
  const engine = useEngine()
  return (
    <>
      <CityStatic city={engine.city} />
      <Signals city={engine.city} />
      <TrafficCars />
    </>
  )
}

function Indoors() {
  const engine = useEngine()
  const inside = engine.interior()
  return inside ? <InteriorView room={inside.room} /> : null
}

interface WorldProps {
  keyboard: Keyboard
  ModeScene: ComponentType
  onScene: (scene: THREE.Scene) => void
}

export function World({ keyboard, ModeScene, onScene }: WorldProps) {
  const engine = useEngine()
  const homeId = useHudField('homeId')
  // WebGL 畫出第一幀前，畫布底下先顯示同一個天空色
  const initialSky = useMemo(() => `#${skyBackground(engine).getHexString()}`, [engine])
  return (
    // isolate：名牌的 z-index 只在畫面內比較，不會蓋住介面
    <Canvas className="isolate" camera={{ fov: 60, near: 0.1, far: 1500 }} dpr={[1, 2]} style={{ background: initialSky }} data-testid="world" onCreated={({ scene }) => onScene(scene)}>
      <GameLoop keyboard={keyboard} />
      <Atmosphere />
      <CameraRig />
      {/* 其他玩家與模式場景（AI、拱門）不用貼圖，不等貼圖載完：線上貼圖可能要 20 秒以上 */}
      <RemotePlayers />
      {!homeId && <ModeScene />}
      <Suspense fallback={null}>
        <TexturesReady>
          {homeId ? <Indoors key={homeId} /> : <Outdoors />}
          <PlayerView />
        </TexturesReady>
      </Suspense>
    </Canvas>
  )
}
