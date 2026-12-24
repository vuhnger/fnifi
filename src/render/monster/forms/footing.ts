import * as THREE from 'three'
import type { Floor } from '../../../../shared/map/building.ts'
import { World, groundAt } from '../../../../shared/map/world.ts'

export type Home = { x: number; z: number; isHand: boolean }
type Hold = { x: number; z: number; rise: number; towards: number; isWall: boolean }
type Foot = { hold: Hold; from: Hold; swing: number; seconds: number }

const SNAP = 2.6
const STRAY = { patient: 0.34, hasty: 0.75 }
const SWING_SECONDS = { slow: 0.17, fast: 0.075 }
const LIFT = 0.24
const LEAD_SECONDS = 0.16
const WALL_GAP = 0.25
const WALL_HEIGHTS = [0.55, 1.35] as const

const open = new World()
open.doorOpen.fill(true)

const turned = ({ x, z }: { x: number; z: number }, yaw: number) => ({ x: x * Math.cos(yaw) + z * Math.sin(yaw), z: z * Math.cos(yaw) - x * Math.sin(yaw) })

export class Footing {
  private readonly homes: readonly Home[]
  private readonly stride: number
  private feet: Foot[] = []
  private last: THREE.Vector3 | null = null
  private readonly velocity = new THREE.Vector3()
  private turn = 0

  constructor(homes: readonly Home[], stride = 1) {
    this.homes = homes
    this.stride = stride
  }

  private grasp(floor: Floor, body: THREE.Vector3, yaw: number, { x, z }: Home, lead: number): Hold {
    const reach = turned({ x, z }, yaw)
    const [dx, dz] = [reach.x + this.velocity.x * lead, reach.z + this.velocity.z * lead]
    const towards = Math.atan2(dx, dz)
    const wanted = Math.hypot(dx, dz)
    const spot = open.reach(floor, body, towards, wanted)
    const reached = Math.hypot(spot.x - body.x, spot.z - body.z)
    const isWall = wanted - reached > WALL_GAP
    const share = (Math.sin(this.turn++ * 2.4) + 1) / 2
    return { ...spot, rise: isWall ? THREE.MathUtils.lerp(...WALL_HEIGHTS, share) : 0, towards, isWall }
  }

  update(dt: number, floor: Floor, body: THREE.Vector3, yaw: number) {
    if (!this.last || this.last.distanceTo(body) > SNAP) {
      this.velocity.set(0, 0, 0)
      this.feet = this.homes.map((home) => {
        const hold = this.grasp(floor, body, yaw, home, 0)
        return { hold, from: hold, swing: 1, seconds: 1 }
      })
    } else if (dt > 0) this.velocity.lerp(new THREE.Vector3().subVectors(body, this.last).divideScalar(dt), 0.5)
    this.last = (this.last ?? new THREE.Vector3()).copy(body)
    const pace = Math.min(1, this.velocity.length() / 5)
    this.feet.forEach((foot, i) => {
      foot.swing = Math.min(1, foot.swing + dt / foot.seconds)
      if (foot.swing < 1) return
      const home = turned(this.homes[i], yaw)
      const stray = Math.hypot(body.x + home.x - foot.hold.x, body.z + home.z - foot.hold.z) - (foot.hold.isWall ? WALL_GAP * 2 : 0)
      const beside = [i - 2, i + 2, i ^ 1].some((other) => (this.feet[other]?.swing ?? 1) < 0.6)
      if (stray < (beside ? STRAY.hasty : STRAY.patient) * this.stride + (i % 3) * 0.05 * this.stride) return
      foot.from = foot.hold
      foot.hold = this.grasp(floor, body, yaw, this.homes[i], LEAD_SECONDS * this.stride)
      foot.seconds = THREE.MathUtils.lerp(SWING_SECONDS.slow, SWING_SECONDS.fast, pace) * this.stride
      foot.swing = 0
    })
  }

  hold(index: number, floor: Floor, height: number, bent: number, out: THREE.Vector3) {
    const { hold, from, swing } = this.feet[index]
    const share = 1 - (1 - swing) ** 2
    const [x, z] = [THREE.MathUtils.lerp(from.x, hold.x, share), THREE.MathUtils.lerp(from.z, hold.z, share)]
    const rise = THREE.MathUtils.lerp(from.rise, hold.rise, share) + Math.sin(share * Math.PI) * LIFT
    out.set(x, bent > 0 ? groundAt(floor, x, z) + height + rise : height + groundAt(floor, this.last!.x, this.last!.z) - rise, z)
    return hold
  }
}
