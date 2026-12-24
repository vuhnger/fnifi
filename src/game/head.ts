import * as THREE from 'three'
import { headroomAt } from '../../shared/building.ts'
import { lockers } from '../../shared/furniture.ts'
import { approach, clamp, TAU, wrapAngle } from '../../shared/math.ts'
import { EYE_STANDING } from '../../shared/rules.ts'
import { type PlayerStatus, type PlayerView, type Snapshot, isUnharmed } from '../../shared/state.ts'
import { groundAt } from '../../shared/world.ts'
import type { Walker } from './walker.ts'

type Pose = { x: number; z: number; yaw: number; pitch: number; height: number; lean: number }

const LOCKER = { lean: 0.3, height: 1.58, yaw: 0.7, pitch: 0.4 }
const FLOORED = { height: 0.35, lean: 0.5 }
const DIZZY = { lean: 0.13, swaysPerSecond: 0.17 }
const JUMP_CUT_DISTANCE = 6
const HEAD_SIZE = 0.14
const WATCHING: ReadonlySet<PlayerStatus> = new Set<PlayerStatus>(['dead', 'left', 'waiting'])
const LYING: ReadonlySet<PlayerStatus> = new Set<PlayerStatus>(['downed', 'dead'])

const position = new THREE.Vector3()

export function watchedPlayer({ players }: Pick<Snapshot, 'players'>, self: PlayerView) {
  if (!WATCHING.has(self.status)) return self
  return players.find(isUnharmed) ?? self
}

function peekFrom(locker: (typeof lockers)[number], walker: Walker): Pose {
  walker.yaw = locker.yaw + clamp(wrapAngle(walker.yaw - locker.yaw), -LOCKER.yaw, LOCKER.yaw)
  walker.pitch = clamp(walker.pitch, -LOCKER.pitch, LOCKER.pitch)
  return { x: locker.x + Math.sin(locker.yaw) * LOCKER.lean, z: locker.z + Math.cos(locker.yaw) * LOCKER.lean, yaw: walker.yaw, pitch: walker.pitch, height: LOCKER.height, lean: 0 }
}

function ownPose(walker: Walker, { status, locker }: PlayerView, isCalm: boolean): Pose {
  if (status === 'hidden' && locker !== null) return peekFrom(lockers[locker], walker)
  const { body: { x, z }, yaw, pitch } = walker
  if (LYING.has(status)) return { x, z, yaw, pitch, ...FLOORED }
  const swing = isCalm ? 0 : Math.sin(walker.phase * Math.PI) * walker.sway
  return { x, z, yaw, pitch, height: walker.eye + walker.height + Math.abs(swing) * 0.055, lean: swing * 0.006 }
}

export class Head {
  private roll = 0
  private time = 0

  follow(dt: number, camera: THREE.Camera, walker: Walker, self: PlayerView, watched: PlayerView, isCalm: boolean) {
    const isOwn = watched === self
    const pose = isOwn ? ownPose(walker, self, isCalm) : { ...watched, height: EYE_STANDING, lean: 0 }
    this.time += dt
    const stagger = isOwn && !isCalm ? Math.sin(this.time * TAU * DIZZY.swaysPerSecond) * DIZZY.lean * self.stench ** 2 : 0
    this.roll += (pose.lean + stagger - this.roll) * approach(dt, 9)
    position.set(pose.x, groundAt(watched.floor, pose.x, pose.z) + Math.min(pose.height, headroomAt(watched.floor, pose.x, pose.z) - HEAD_SIZE), pose.z)
    const heading = pose.yaw + Math.PI
    if (isOwn) camera.position.copy(position)
    else camera.position.lerp(position, camera.position.distanceTo(position) > JUMP_CUT_DISTANCE ? 1 : approach(dt, 12))
    const turned = isOwn ? heading : camera.rotation.y + wrapAngle(heading - camera.rotation.y) * approach(dt, 9)
    camera.rotation.set(pose.pitch, turned, this.roll, 'YXZ')
  }

  shake(camera: THREE.Camera, strength: number) {
    camera.rotation.z = (Math.random() - 0.5) * 0.05 * strength
  }
}
