import { useFrame } from '@react-three/fiber'
import { memo, useRef } from 'react'
import type * as THREE from 'three'
import { BikeModel, BikeRider } from '../../render/BikeModel'
import { useNearCameraFade } from '../../render/nearFade'
import { CHECKPOINT_RADIUS, checkpointPos, type Course } from '../../sim/course'
import type { RaceController } from './controller'
import { CHECKPOINT_COLOR, FINISH_COLOR, aiColor } from './palette'
import { useRaceField } from './useRaceView'

const BEAM_HEIGHT = 30
/** 光柱淡淡的就好：遠處找得到，穿過時不會把整條街染成一片 */
const BEAM_OPACITY = 0.22
/** 充氣拱門跨過整條路 */
const ARCH_RADIUS = 8.5

/** 從上一個路口進入這個路口的方向 */
function arrivalHeading(course: Course, node: number): number {
  const from = course.nodes[node - 1]!
  const to = course.nodes[node]!
  return Math.atan2(to.x - from.x, to.z - from.z)
}

const AiBike = memo(function AiBike({ controller, k }: { controller: RaceController; k: number }) {
  const group = useRef<THREE.Group>(null)
  useFrame(() => {
    const ai = controller.aiRiders()[k]
    const g = group.current
    if (!g) return
    g.visible = ai !== undefined
    if (!ai) return
    g.position.set(ai.pos.x, 0, ai.pos.z)
    g.rotation.set(0, ai.heading, ai.lean ?? 0)
  })
  useNearCameraFade(group)
  return (
    <group ref={group} name={`race-ai-${k}`}>
      <BikeModel color={aiColor(k)} />
      <BikeRider color={aiColor(k)} />
    </group>
  )
})

/** 下一個檢查點的光柱與地面圈（終點為紅色），以及 AI 腳踏車 */
export function RaceScene({ controller }: { controller: RaceController }) {
  const cp = useRaceField(controller, 'cp')
  const cps = useRaceField(controller, 'cps')
  const finished = useRaceField(controller, 'finished')
  const ais = useRaceField(controller, 'ais')
  const n = useRaceField(controller, 'n')
  const course = controller.course()
  const next = course && !finished && cp < course.checkpoints.length ? checkpointPos(course, cp) : null
  const color = cp === cps - 1 ? FINISH_COLOR : CHECKPOINT_COLOR
  const heading = next && course ? arrivalHeading(course, course.checkpoints[cp]!) : 0
  return (
    <group name="race-scene">
      {next && (
        <group name="race-checkpoint" position={[next.x, 0, next.z]}>
          <mesh position={[0, BEAM_HEIGHT / 2, 0]}>
            <cylinderGeometry args={[1.2, 1.2, BEAM_HEIGHT, 16, 1, true]} />
            <meshBasicMaterial color={color} transparent opacity={BEAM_OPACITY} depthWrite={false} />
          </mesh>
          <mesh position={[0, 0.25, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[CHECKPOINT_RADIUS - 0.6, CHECKPOINT_RADIUS, 48]} />
            <meshBasicMaterial color={color} transparent opacity={0.7} depthWrite={false} />
          </mesh>
          <mesh name="race-arch" rotation={[0, heading, 0]}>
            <torusGeometry args={[ARCH_RADIUS, 0.55, 12, 40, Math.PI]} />
            <meshLambertMaterial color={color} emissive={color} emissiveIntensity={0.25} />
          </mesh>
        </group>
      )}
      {Array.from({ length: ais }, (_, k) => (
        <AiBike key={`${n}-${k}`} controller={controller} k={k} />
      ))}
    </group>
  )
}
