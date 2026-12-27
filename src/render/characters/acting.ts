import * as THREE from 'three'
import type { MonsterState, MonsterView } from '../../../shared/game/state.ts'
import type { ClipName } from '../engine/assets.ts'
import { VISIBLE_DISTANCE, isStill, place } from './motion.ts'
import type { Grafted } from '../monster/forms/grafted.ts'
import type { Pantemannen } from '../monster/pantemannen.ts'
import type { Pose } from '../engine/track.ts'

const NEAR = 7
const SPRINT_SPEED = 4.2
const LONG_STRIDE_FROM = 3
const gape: Partial<Record<MonsterState, number>> = { attack: 1, drag: 1, chase: 0.55 }

function chooseClip(state: MonsterState, isRiding: boolean, speed: number): ClipName {
  if (isRiding) return 'sit'
  if (state === 'attack') return 'rage'
  if (state === 'stunned') return 'crouch'
  if (isStill(speed)) return state === 'search' || state === 'investigate' ? 'look' : 'idle'
  if (state === 'bolt') return 'run'
  if (state === 'chase' || state === 'retreat') return speed < SPRINT_SPEED ? 'hunt' : 'run'
  return state === 'patrol' ? 'shamble' : 'walk'
}

export const strideAt = (speed: number) => (speed > LONG_STRIDE_FROM ? 1.4 : 0.72)

export function perform(monster: Pantemannen | Grafted, { state, riding, berserk }: Pick<MonsterView, 'state' | 'riding' | 'berserk'>, pose: Pose, dt: number, eye: THREE.Vector3, isSeen: boolean) {
  place(monster.root, pose)
  const distance = monster.root.position.distanceTo(eye)
  const opening = berserk ? 1 : gape[state] ?? 0
  monster.haul(state === 'drag')
  monster.play(chooseClip(state, riding, pose.speed))
  monster.glint(opening > 0 ? 1 : 0.45)
  monster.watch(isSeen || distance < NEAR ? eye : null)
  monster.frenzy += ((berserk ? 1 : 0) - monster.frenzy) * Math.min(1, dt * 5)
  monster.mouth += (opening - monster.mouth) * Math.min(1, dt * 5)
  const isNear = distance < VISIBLE_DISTANCE.monster
  if (isNear) monster.update(dt, pose.speed)
  return isNear
}
