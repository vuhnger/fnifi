import * as THREE from 'three'
import { heightAt } from '../../../shared/map/building.ts'
import { approach, clamp, wrapAngle } from '../../../shared/common/math.ts'
import type { DroneState, GameEvent, Snapshot } from '../../../shared/game/state.ts'
import { place } from '../characters/motion.ts'
import { Cloud } from '../engine/cloud.ts'
import { Track } from '../engine/track.ts'
import { Drone } from './drone.ts'

type Spot = Pick<Extract<GameEvent, { type: 'drone' }>, 'floor' | 'x' | 'z'>

const VISIBLE_DISTANCE = 60
const CRUISE_HEIGHT = 1.62
const DIVE_HEIGHT = 1.2
const FULL_SPEED = 7
const LEAN = { ahead: 0.5, side: 0.09, most: 0.7 }
const FOLLOW = 7
const SPIN = 47
const BLINKS: Record<DroneState, number> = { absent: 0, hunt: 2.5, aim: 9, dive: 9 }
const BLINKS_WHEN_CALM = 2
const FLASH = { power: 70, seconds: 0.45, reach: 14 }
const FIRE = { color: [1, 0.36, 0.07], density: 0.34, radius: 1.2, seconds: 1.6, height: 1.9, haste: 9, size: 0.2 } as const
const SMOKE = { color: [0.03, 0.028, 0.025], density: 0.36, radius: 2.3, seconds: 7, height: 2.5, haste: 2.6, size: 0.6 } as const

export class DroneActor {
  readonly root = new THREE.Group()
  isCalm = false
  private readonly drone = new Drone()
  private readonly flash = new THREE.PointLight(0xffa14d, 0, FLASH.reach, 1.4)
  private readonly clouds = [new Cloud(FIRE), new Cloud(SMOKE)]
  private readonly track = new Track()
  private sinceBlast = Infinity
  private height = CRUISE_HEIGHT
  private yaw = 0

  constructor() {
    this.root.add(this.drone.root, this.flash, ...this.clouds.map(({ points }) => points))
    this.clear()
  }

  clear() {
    this.ground()
    this.flash.intensity = 0
    this.sinceBlast = Infinity
    for (const cloud of this.clouds) cloud.clear()
  }

  push({ time, drone }: Snapshot) {
    if (drone) this.track.push(time, drone)
  }

  burst({ floor, x, z }: Spot) {
    const spot = new THREE.Vector3(x, heightAt(floor, x, z), z)
    this.sinceBlast = 0
    this.flash.position.copy(spot).setY(spot.y + DIVE_HEIGHT)
    for (const cloud of this.clouds) cloud.start(spot)
  }

  update(dt: number, { drone }: Snapshot, time: number, eye: THREE.Vector3) {
    this.fade(dt)
    const pose = drone && this.track.at(time)
    if (!drone || !pose) return this.ground()
    const { root } = this.drone
    place(root, pose)
    this.height += ((drone.state === 'dive' ? DIVE_HEIGHT : CRUISE_HEIGHT) - this.height) * approach(dt, FOLLOW)
    root.position.y += this.height + Math.sin(time * 5.1) * 0.03 + Math.sin(time * 13.7) * 0.012
    root.visible = root.position.distanceTo(eye) < VISIBLE_DISTANCE
    this.lean(dt, pose.yaw, pose.speed, time)
    this.drone.turn(SPIN * dt)
    const blinks = this.isCalm ? BLINKS_WHEN_CALM : BLINKS[drone.state]
    this.drone.blink(root.visible && (time * blinks) % 1 < 0.5)
  }

  private lean(dt: number, yaw: number, speed: number, time: number) {
    const { rotation } = this.drone.root
    const turn = wrapAngle(yaw - this.yaw) / Math.max(dt, 0.008)
    this.yaw = yaw
    const share = approach(dt, FOLLOW)
    rotation.order = 'YXZ'
    rotation.x += (clamp(speed / FULL_SPEED, 0, 1.3) * LEAN.ahead - rotation.x) * share
    rotation.z += (clamp(-turn * LEAN.side, -LEAN.most, LEAN.most) + Math.sin(time * 9.3) * 0.03 - rotation.z) * share
  }

  private ground() {
    this.drone.root.visible = false
    this.drone.blink(false)
  }

  private fade(dt: number) {
    this.sinceBlast += dt
    this.flash.intensity = this.isCalm ? 0 : FLASH.power * Math.max(0, 1 - this.sinceBlast / FLASH.seconds) ** 2
    for (const cloud of this.clouds) cloud.update(dt)
  }
}
