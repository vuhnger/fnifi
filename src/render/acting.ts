import * as THREE from 'three'
import type { MonsterState, MonsterView } from '../../shared/state.ts'
import type { ClipName } from './assets.ts'
import { place } from './motion.ts'
import type { Grafted } from './forms/grafted.ts'
import { Pantemannen } from './pantemannen.ts'
import type { Pose } from './track.ts'

const NEAR = 7
const ANIMATED_DISTANCE = 60
const RUN_SPEED = 4.2
const LONG_STRIDE_FROM = 3
const gape: Partial<Record<MonsterState, number>> = { attack: 1, drag: 1, chase: 0.55 }

function chooseClip(state: MonsterState, isRiding: boolean, speed: number): ClipName {
  if (isRiding) return 'sit'
  if (state === 'attack') return 'rage'
  if (state === 'stunned') return 'crouch'
  if (speed < 0.12) return state === 'search' || state === 'investigate' ? 'look' : 'idle'
  if (state === 'chase' || state === 'retreat') return speed < RUN_SPEED ? 'hunt' : 'run'
  return state === 'patrol' ? 'shamble' : 'walk'
}

export const strideAt = (speed: number) => (speed > LONG_STRIDE_FROM ? 1.4 : 0.72)

export function perform(monster: Pantemannen | Grafted, { state, riding, berserk }: Pick<MonsterView, 'state' | 'riding' | 'berserk'>, pose: Pose, dt: number, eye: THREE.Vector3, isSeen: boolean) {
  place(monster.root, pose)
  const distance = monster.root.position.distanceTo(eye)
  const opening = berserk ? 1 : gape[state] ?? 0
  if (monster instanceof Pantemannen) monster.haul(state === 'drag')
  monster.play(chooseClip(state, riding, pose.speed))
  monster.glint(opening > 0 ? 1 : 0.45)
  monster.watch(isSeen || distance < NEAR ? eye : null)
  monster.frenzy += ((berserk ? 1 : 0) - monster.frenzy) * Math.min(1, dt * 5)
  monster.mouth += (opening - monster.mouth) * Math.min(1, dt * 5)
  const isNear = distance < ANIMATED_DISTANCE
  if (isNear) monster.update(dt, pose.speed)
  return isNear
}
