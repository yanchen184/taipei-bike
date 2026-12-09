import { useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from 'react'
import { useEngine, useHudField } from '../game/EngineContext'
import type { Action } from '../game/engine'
import { NO_TOUCH, stickAxes, type Keyboard } from '../game/input'

/** 搖桿底座半徑（px） */
const STICK_RADIUS = 56

const COARSE = '(pointer: coarse)'

function subscribeCoarse(onChange: () => void): () => void {
  const query = window.matchMedia(COARSE)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

/** 觸控裝置才顯示觸控操作（規則 §7 觸控） */
export function useCoarsePointer(): boolean {
  return useSyncExternalStore(subscribeCoarse, () => window.matchMedia(COARSE).matches, () => false)
}

type ButtonSpec = { label: string; testId: string } & ({ action: Action } | { hold: 'handbrake' })

const WALK: ButtonSpec[] = [
  { label: '互動', testId: 'touch-interact', action: 'interact' },
  { label: '叫車', testId: 'touch-call-car', action: 'callCar' },
  { label: '視角', testId: 'touch-camera', action: 'camera' },
  { label: '手冊', testId: 'touch-menu', action: 'menu' },
]
const DRIVE: ButtonSpec[] = [
  { label: '下車', testId: 'touch-interact', action: 'interact' },
  { label: '手煞', testId: 'touch-handbrake', hold: 'handbrake' },
  { label: '喇叭', testId: 'touch-horn', action: 'horn' },
  { label: '擺正', testId: 'touch-reset', action: 'reset' },
]
const BIKE: ButtonSpec[] = [
  { label: '下車', testId: 'touch-interact', action: 'interact' },
  { label: '召喚', testId: 'touch-summon', action: 'summonBike' },
  { label: '視角', testId: 'touch-camera', action: 'camera' },
  { label: '手冊', testId: 'touch-menu', action: 'menu' },
]
const RACE: ButtonSpec[] = [
  { label: '回檢查點', testId: 'touch-reset', action: 'reset' },
  { label: '視角', testId: 'touch-camera', action: 'camera' },
  { label: '選單', testId: 'touch-menu', action: 'menu' },
]

function buttonsFor(racing: boolean, mode: 'walk' | 'drive' | 'bike'): ButtonSpec[] {
  if (racing) return RACE
  return mode === 'drive' ? DRIVE : mode === 'bike' ? BIKE : WALK
}

interface Stick {
  pointerId: number
  originX: number
  originY: number
  dx: number
  dy: number
}

function Joystick({ keyboard }: { keyboard: Keyboard }) {
  const [stick, setStick] = useState<Stick | null>(null)
  const zone = useRef<HTMLDivElement>(null)

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (stick) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const box = e.currentTarget.getBoundingClientRect()
    setStick({ pointerId: e.pointerId, originX: e.clientX - box.left, originY: e.clientY - box.top, dx: 0, dy: 0 })
  }
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!stick || e.pointerId !== stick.pointerId) return
    const box = e.currentTarget.getBoundingClientRect()
    const dx = e.clientX - box.left - stick.originX
    const dy = e.clientY - box.top - stick.originY
    keyboard.setTouch({ ...stickAxes(dx, dy, STICK_RADIUS), handbrake: false })
    setStick({ ...stick, dx, dy })
  }
  const end = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!stick || e.pointerId !== stick.pointerId) return
    keyboard.setTouch(NO_TOUCH)
    setStick(null)
  }

  const len = stick ? Math.hypot(stick.dx, stick.dy) : 0
  const k = len > STICK_RADIUS ? STICK_RADIUS / len : 1
  return (
    <div
      ref={zone}
      data-testid="touch-stick-zone"
      className="absolute bottom-0 left-0 h-3/5 w-1/2 touch-none"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      {stick && (
        <div
          data-testid="touch-stick"
          className="pointer-events-none absolute rounded-full border-2 border-white/50 bg-black/30"
          style={{ width: STICK_RADIUS * 2, height: STICK_RADIUS * 2, left: stick.originX - STICK_RADIUS, top: stick.originY - STICK_RADIUS }}
        >
          <div
            className="absolute left-1/2 top-1/2 h-14 w-14 rounded-full bg-white/80 shadow-lg"
            style={{ transform: `translate(calc(-50% + ${stick.dx * k}px), calc(-50% + ${stick.dy * k}px))` }}
          />
        </div>
      )}
    </div>
  )
}

function ActionButton({ spec, keyboard }: { spec: ButtonSpec; keyboard: Keyboard }) {
  const engine = useEngine()
  const press = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    if ('action' in spec) engine.action(spec.action)
    else keyboard.setTouch({ ...NO_TOUCH, handbrake: true })
  }
  const release = () => {
    if ('hold' in spec) keyboard.setTouch(NO_TOUCH)
  }
  return (
    <button
      type="button"
      data-testid={spec.testId}
      className="flex h-14 w-14 touch-none items-center justify-center rounded-full border border-white/30 bg-black/55 text-xs font-bold leading-tight text-white shadow-lg transition-transform duration-100 active:scale-95 active:bg-white/30"
      onPointerDown={press}
      onPointerUp={release}
      onPointerCancel={release}
      onPointerLeave={release}
      onContextMenu={(e) => e.preventDefault()}
    >
      {spec.label}
    </button>
  )
}

/** 觸控裝置的搖桿與動作按鈕；桌機不渲染 */
export function TouchControls({ keyboard, racing }: { keyboard: Keyboard; racing: boolean }) {
  const coarse = useCoarsePointer()
  const mode = useHudField('mode')
  if (!coarse) return null
  return (
    <div data-testid="touch-controls" className="pointer-events-none absolute inset-0">
      <div className="pointer-events-auto">
        <Joystick keyboard={keyboard} />
      </div>
      <div className="pointer-events-auto absolute right-3 top-[5.5rem] flex flex-col gap-2">
        {buttonsFor(racing, mode).map((spec) => (
          <ActionButton key={spec.testId} spec={spec} keyboard={keyboard} />
        ))}
      </div>
    </div>
  )
}
