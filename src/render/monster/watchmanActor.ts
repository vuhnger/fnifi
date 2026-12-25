import * as THREE from 'three'
import type { Snapshot, WatchmanState } from '../../../shared/game/state.ts'
import type { Assets } from '../engine/assets.ts'
import { place } from '../characters/motion.ts'
import { Track } from '../engine/track.ts'
import { Watchman } from './watchman.ts'

const VISIBLE_DISTANCE = 60
const LAMP_REACH = 6
const LAMP_POWER: Record<WatchmanState, number> = { absent: 0, round: 13, lock: 13, search: 16, approach: 24, receipt: 24 }

export class WatchmanActor {
  readonly body: Watchman
  readonly light = new THREE.SpotLight(0xffd59a, 0, 15, 0.55, 0.8, 1.5)
  private readonly track = new Track()

  constructor(assets: Assets) {
    this.body = new Watchman(assets)
    this.body.root.traverse((part) => (part.castShadow = true))
    this.clear()
  }

  clear() {
    this.body.root.visible = false
    this.light.intensity = 0
  }

  push({ time, watchman }: Snapshot) {
    if (watchman) this.track.push(time, watchman)
  }

  update(dt: number, { watchman, players }: Snapshot, time: number, eye: THREE.Vector3, selfId: string) {
    const { body, light } = this
    const pose = watchman && this.track.at(time)
    this.clear()
    if (!watchman || !pose) return
    place(body.root, pose)
    body.act(watchman.state)
    light.intensity = LAMP_POWER[watchman.state]
    body.root.visible = body.root.position.distanceTo(eye) < VISIBLE_DISTANCE
    if (!body.root.visible) return
    body.watch(watchman.target === selfId && players.some(({ id }) => id === selfId) ? eye : null)
    body.update(dt, pose.speed)
    body.lensPosition(light.position)
    const [x, z] = [Math.sin(pose.yaw), Math.cos(pose.yaw)]
    light.target.position.set(light.position.x + x * LAMP_REACH, light.position.y - 1.1, light.position.z + z * LAMP_REACH)
  }
}
