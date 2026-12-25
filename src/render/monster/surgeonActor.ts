import * as THREE from 'three'
import type { Snapshot, SurgeonState } from '../../../shared/game/state.ts'
import type { Assets } from '../engine/assets.ts'
import { type Footfall, place, Stride } from '../characters/motion.ts'
import { Surgeon } from './surgeon.ts'
import { type Pose, Track } from '../engine/track.ts'

const LAMP_POWER = 30
const LAMP_REACH = 6
const VISIBLE_DISTANCE = 60
const WATCH_DISTANCE = 14
const HEAD_LAMP = new THREE.Vector3(0, 0.12, 0.2)
const dark: SurgeonState[] = ['stalk', 'vanish']

export class SurgeonActor {
  readonly body: Surgeon
  private readonly track = new Track()
  private readonly stride = new Stride()
  private readonly light: THREE.SpotLight
  private readonly onStep: (footfall: Footfall) => void
  private readonly head = new THREE.Vector3()

  constructor(assets: Assets, light: THREE.SpotLight, onStep: (footfall: Footfall) => void) {
    this.body = new Surgeon(assets)
    this.body.root.visible = false
    this.light = light
    this.onStep = onStep
  }

  push({ time, surgeon }: Snapshot) {
    if (surgeon) this.track.push(time, surgeon)
  }

  update(dt: number, { surgeon }: Snapshot, time: number, eye: THREE.Vector3, seen: boolean) {
    const { body } = this
    const pose = surgeon && surgeon.state !== 'absent' ? this.track.at(time) : null
    body.root.visible = pose !== null
    if (!surgeon || !pose) return
    place(body.root, pose)
    const distance = body.root.position.distanceTo(eye)
    body.root.visible = distance < VISIBLE_DISTANCE
    body.act(surgeon.state, surgeon.weapon)
    body.glint(dark.includes(surgeon.state) ? 0.35 : 1)
    body.watch(seen || distance < WATCH_DISTANCE ? eye : null)
    body.lamp.value = dark.includes(surgeon.state) ? 0 : 1
    if (body.root.visible) body.update(dt, pose.speed)
    if (body.lamp.value > 0 && (this.light.intensity === 0 || distance < this.light.position.distanceTo(eye))) this.shine(pose)
    if (this.stride.step(pose.speed * dt, pose.speed > 3 ? 1.3 : 0.7)) this.onStep({ monster: true, isSurgeon: true, x: pose.x, y: body.root.position.y, z: pose.z, speed: pose.speed })
  }

  private shine({ yaw }: Pose) {
    const { light, head } = this
    this.body.headPosition(head)
    const [x, z] = [Math.sin(yaw), Math.cos(yaw)]
    light.intensity = LAMP_POWER
    light.position.set(head.x + x * HEAD_LAMP.z, head.y + HEAD_LAMP.y, head.z + z * HEAD_LAMP.z)
    light.target.position.set(light.position.x + x * LAMP_REACH, light.position.y - 1.2, light.position.z + z * LAMP_REACH)
  }
}
