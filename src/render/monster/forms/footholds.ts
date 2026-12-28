import * as THREE from 'three'
import { type Side, facings, strike } from '../../../../shared/map/surfaces.ts'
import type { Home } from './footing.ts'

type Hold = { at: THREE.Vector3; normal: THREE.Vector3 }
type Foot = { hold: Hold; from: Hold; swing: number; seconds: number }
export type Tread = { stride: readonly [slow: number, fast: number]; swing: readonly [slow: number, fast: number]; lift: number }

const SNAP = 2.6
const HASTE = 4
const PROBE_HEIGHT = 0.42
const FALL = 1.3
const TUCK = 0.3
const PLANTED = 0.7
const STRAGGLING = 1.7
const FIDGET = 0.32
const STAGGER = 0.05

const { lerp, smoothstep } = THREE.MathUtils
const createUp = (side: Side) => new THREE.Vector3(...facings[side])

export const getGroup = (index: number) => ((index >> 1) + index) % 2

export class Footholds {
  readonly center = new THREE.Vector3()
  private readonly homes: readonly Home[]
  private readonly tread: Tread
  private readonly velocity = new THREE.Vector3()
  private feet: Foot[] = []
  private last: THREE.Vector3 | null = null

  constructor(homes: readonly Home[], tread: Tread) {
    this.homes = homes
    this.tread = tread
  }

  private grasp(body: THREE.Vector3, frame: THREE.Quaternion, { x, z }: Home, lead: number): Hold {
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(frame)
    const reach = new THREE.Vector3(x, 0, z).applyQuaternion(frame).addScaledVector(this.velocity, lead)
    const start = body.clone().addScaledVector(up, PROBE_HEIGHT)
    const length = reach.length()
    const out = reach.clone().divideScalar(length)
    const wanted = start.clone().add(reach)
    const hit =
      strike(start, out, length) ??
      strike(wanted, up.clone().negate(), PROBE_HEIGHT + FALL) ??
      strike(wanted.addScaledVector(up, -PROBE_HEIGHT - TUCK), out.negate(), length)
    return hit ? { at: new THREE.Vector3(hit.at.x, hit.at.y, hit.at.z), normal: createUp(hit.side) } : { at: body.clone().add(reach), normal: up }
  }

  update(dt: number, body: THREE.Vector3, frame: THREE.Quaternion) {
    if (!this.last || this.last.distanceTo(body) > SNAP) {
      this.velocity.set(0, 0, 0)
      this.feet = this.homes.map((home) => {
        const hold = this.grasp(body, frame, home, 0)
        return { hold, from: hold, swing: 1, seconds: 1 }
      })
    } else if (dt > 0) this.velocity.lerp(new THREE.Vector3().subVectors(body, this.last).divideScalar(dt), Math.min(1, dt * 18))
    this.last = (this.last ?? new THREE.Vector3()).copy(body)
    for (const foot of this.feet) foot.swing = Math.min(1, foot.swing + dt / foot.seconds)
    this.lift(body, frame)
    this.center.set(0, 0, 0)
    const planted = this.feet.filter(({ swing }) => swing === 1)
    for (const { hold } of planted) this.center.addScaledVector(hold.at, 1 / planted.length)
    if (planted.length === 0) this.center.copy(body)
  }

  private lift(body: THREE.Vector3, frame: THREE.Quaternion) {
    const speed = this.velocity.length()
    const pace = Math.min(1, speed / HASTE)
    const stride = lerp(...this.tread.stride, pace)
    const seconds = lerp(...this.tread.swing, pace)
    const home = new THREE.Vector3()
    this.feet.forEach((foot, i) => {
      if (foot.swing < 1) return
      const { x, z } = this.homes[i]
      const stray = home.set(x, 0, z).applyQuaternion(frame).add(body).distanceTo(foot.hold.at)
      const isSupported = this.feet.every((other, index) => getGroup(index) === getGroup(i) || other.swing > PLANTED)
      const limit = Math.max(FIDGET, stride / 2) + (i >> 1) * STAGGER
      if (stray < (isSupported ? limit : limit * STRAGGLING)) return
      foot.from = foot.hold
      foot.hold = this.grasp(body, frame, this.homes[i], speed > 0.1 ? seconds + stride / 2 / speed : 0)
      foot.seconds = seconds
      foot.swing = 0
    })
  }

  hold(index: number, at: THREE.Vector3, normal: THREE.Vector3) {
    const { hold, from, swing } = this.feet[index]
    normal.lerpVectors(from.normal, hold.normal, smoothstep(swing, 0.2, 0.9)).normalize()
    at.lerpVectors(from.at, hold.at, smoothstep(swing, 0, 0.85)).addScaledVector(normal, Math.sin(Math.PI * swing ** 0.65) * this.tread.lift)
    return swing
  }
}
