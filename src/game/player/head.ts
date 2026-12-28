import * as THREE from 'three'
import { headroomAt } from '../../../shared/map/building.ts'
import { lockers } from '../../../shared/map/furniture/furniture.ts'
import { approach, bearing, clamp, distance, TAU, wrapAngle } from '../../../shared/common/math.ts'
import { CONCUSSED_SECONDS, EYE_STANDING, SWIM, measureDrunkenness } from '../../../shared/game/rules.ts'
import { type PlayerStatus, type PlayerView, type Snapshot, isUnharmed } from '../../../shared/game/state.ts'
import { isInPond } from '../../../shared/map/pond.ts'
import { type Body, groundAt } from '../../../shared/map/world.ts'
import type { Walker } from './walker.ts'

type Pose = { x: number; z: number; yaw: number; pitch: number; height: number; lean: number }

const LOCKER = { lean: 0.3, height: 1.58, yaw: 0.7, pitch: 0.4 }
const FLOORED = { height: 0.35, lean: 0.5 }
const HAULED = { height: 0.34, lean: 0.12, jolt: 0.025, joltsPerSecond: 1.7 }
const EYE_SEATED = 1.2
const ENTRANCED = { lean: 0.16, swaysPerSecond: 0.11, bob: 0.05, stridesPerSecond: 1.7, run: 5 }
const SEIZED = { turn: 9, sink: 1.1, floor: 0.5 }
const LIFTED = { lean: 0.14, swaysPerSecond: 0.45 }
const AFLOAT = { lean: 0.035, swaysPerSecond: 0.13, lying: 0.45 }
const DIZZY = { lean: 0.13, swaysPerSecond: 0.17 }
const TIPSY = { lean: 0.15, swaysPerSecond: 0.13, nod: 0.05, turn: 0.045 }
const REELING = { lean: 0.42, swaysPerSecond: 0.8 }
const BLAST = { reach: 45, seconds: 2.2, turn: 0.17, push: 0.09 }
const JUMP_CUT_DISTANCE = 6
const HEAD_SIZE = 0.14
const WATCHING: ReadonlySet<PlayerStatus> = new Set<PlayerStatus>(['dead', 'left', 'waiting'])
const LYING: ReadonlySet<PlayerStatus> = new Set<PlayerStatus>(['downed', 'dead'])

const position = new THREE.Vector3()

export const listWalkers = (players: readonly PlayerView[]) => players.filter((player) => isUnharmed(player) && player.taken !== 'possessed')

export function watchedPlayer({ players }: Pick<Snapshot, 'players'>, self: PlayerView, chosen: string | null = null) {
  const walkers = listWalkers(players)
  return walkers.find(({ id }) => id === chosen) ?? (WATCHING.has(self.status) ? walkers[0] : undefined) ?? self
}

function createPeek(locker: (typeof lockers)[number], walker: Walker): Pose {
  walker.yaw = locker.yaw + clamp(wrapAngle(walker.yaw - locker.yaw), -LOCKER.yaw, LOCKER.yaw)
  walker.pitch = clamp(walker.pitch, -LOCKER.pitch, LOCKER.pitch)
  return { x: locker.x + Math.sin(locker.yaw) * LOCKER.lean, z: locker.z + Math.cos(locker.yaw) * LOCKER.lean, yaw: walker.yaw, pitch: walker.pitch, height: LOCKER.height, lean: 0 }
}

const sway = (time: number, { lean, swaysPerSecond }: typeof DIZZY) => Math.sin(time * TAU * swaysPerSecond) * lean

function dizziness({ stench, concussed }: PlayerView) {
  return Math.max(stench ** 2, Math.min(1, (2 * concussed) / CONCUSSED_SECONDS))
}

function entrancedPose({ body: { x, z }, yaw, pitch }: Walker, speed: number, isCalm: boolean, time: number): Pose {
  const stride = isCalm ? 0 : Math.abs(Math.sin(time * TAU * ENTRANCED.stridesPerSecond)) * Math.min(1, speed / ENTRANCED.run)
  return { x, z, yaw, pitch, height: EYE_STANDING + stride * ENTRANCED.bob, lean: isCalm ? 0 : sway(time, ENTRANCED) }
}

function afloatPose({ body: { x, z }, yaw, pitch, height }: Walker, { status }: PlayerView, isCalm: boolean, time: number): Pose {
  const drift = isCalm ? 0 : sway(time, AFLOAT)
  return { x, z, yaw, pitch, height: height + SWIM.eye, lean: LYING.has(status) ? AFLOAT.lying : drift }
}

function ownPose(walker: Walker, self: PlayerView, isCalm: boolean, time: number): Pose {
  const { status, locker, taken, seat, speed } = self
  if (status === 'hidden' && locker !== null) return createPeek(lockers[locker], walker)
  const { body: { x, z }, yaw, pitch } = walker
  if (LYING.has(status)) return { x, z, yaw, pitch, ...FLOORED }
  if (taken === 'possessed') return entrancedPose(walker, speed, isCalm, time)
  if (taken === 'lifted') return { x, z, yaw, pitch, height: EYE_STANDING + self.height, lean: isCalm ? 0 : sway(time, LIFTED) }
  if (taken) {
    const jolt = isCalm ? 0 : Math.sin(time * TAU * HAULED.joltsPerSecond)
    return { x, z, yaw, pitch, height: HAULED.height + Math.abs(jolt) * HAULED.jolt, lean: isCalm ? 0 : jolt * HAULED.lean }
  }
  if (seat !== null) return { x, z, yaw, pitch, height: EYE_SEATED, lean: 0 }
  const swing = isCalm ? 0 : Math.sin(walker.phase * Math.PI) * walker.sway
  return { x, z, yaw, pitch, height: walker.eye + walker.height + Math.abs(swing) * 0.055, lean: swing * 0.006 }
}

export class Head {
  vertigo = 0
  private roll = 0
  private quake = 0
  private time = 0

  follow(dt: number, camera: THREE.Camera, walker: Walker, self: PlayerView, watched: PlayerView, isCalm: boolean) {
    const isOwn = watched === self
    const pose = isOwn ? (isInPond(walker.body) ? afloatPose : ownPose)(walker, self, isCalm, this.time) : { ...watched, height: isInPond(watched) ? watched.height + SWIM.eye : EYE_STANDING, lean: 0 }
    this.time += dt
    const tipsy = isOwn && !isCalm ? measureDrunkenness(self) : 0
    const stagger = isOwn && !isCalm ? sway(this.time, DIZZY) * dizziness(self) + sway(this.time, REELING) * this.vertigo + sway(this.time, TIPSY) * tipsy : 0
    this.roll += (pose.lean + stagger - this.roll) * approach(dt, 9)
    position.set(pose.x, groundAt(watched.floor, pose.x, pose.z) + Math.min(pose.height, headroomAt(watched.floor, pose.x, pose.z) - HEAD_SIZE), pose.z)
    const heading = pose.yaw + Math.PI
    if (isOwn) camera.position.copy(position)
    else camera.position.lerp(position, camera.position.distanceTo(position) > JUMP_CUT_DISTANCE ? 1 : approach(dt, 12))
    const turned = isOwn ? heading : camera.rotation.y + wrapAngle(heading - camera.rotation.y) * approach(dt, 9)
    camera.rotation.set(pose.pitch + Math.sin(this.time * 0.61) * TIPSY.nod * tipsy, turned + Math.sin(this.time * 0.47 + 1) * TIPSY.turn * tipsy, this.roll, 'YXZ')
    this.quake = Math.max(0, this.quake - dt / BLAST.seconds)
    if (!isCalm) this.rock(camera, this.quake ** 2)
  }

  feelBlast(distance: number) {
    this.quake = Math.max(this.quake, clamp(1 - distance / BLAST.reach, 0, 1))
  }

  private rock(camera: THREE.Camera, strength: number) {
    const wave = (speed: number, offset: number) => (Math.sin(this.time * speed + offset) + Math.sin(this.time * speed * 1.7 + offset * 2)) * 0.5 * strength
    camera.position.x += wave(57, 1) * BLAST.push
    camera.position.y += wave(63, 4) * BLAST.push
    camera.rotation.x += wave(49, 2) * BLAST.turn
    camera.rotation.y += wave(43, 5) * BLAST.turn
    camera.rotation.z += wave(53, 3) * BLAST.turn
  }

  face(dt: number, camera: THREE.Camera, foe: Body, height: number) {
    const level = groundAt(foe.floor, foe.x, foe.z)
    camera.position.y += (level + SEIZED.floor - camera.position.y) * approach(dt, SEIZED.sink)
    const yaw = bearing(camera.position, foe) + Math.PI
    const pitch = Math.atan2(level + height - camera.position.y, distance(camera.position, foe))
    const turn = approach(dt, SEIZED.turn)
    camera.rotation.set(camera.rotation.x + (pitch - camera.rotation.x) * turn, camera.rotation.y + wrapAngle(yaw - camera.rotation.y) * turn, this.roll, 'YXZ')
  }
}
