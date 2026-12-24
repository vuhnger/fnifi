import * as THREE from 'three'
import { type Floor, FLOOR_HEIGHT, roomAt } from '../../../../shared/map/building.ts'
import { isLookingAt, type Watcher } from '../../../../shared/oddities/glimpse.ts'
import { clamp } from '../../../../shared/common/math.ts'
import { createHalos } from '../outside/halos.ts'

const FLOOR: Floor = 1
const PANES = [[15.7, 27.3], [39, 95.7]]
const GLASS_Z = 19.5
const GAP = 4.2
const SPEED = 2.1
const LONE_WALK = 14
const REST_SECONDS = 50
const SIGHT = 60
const SIGHT_CONE = 0.16
const HAND_HEIGHT = 1.32
const PALE = new THREE.Color(0.9, 0.86, 0.72)

export class Follower {
  x: number | null = null
  private last: number | null = null
  private side = 0
  private walked = 0
  private rest = 0

  update(dt: number, x: number | null, isCaught: boolean) {
    this.rest -= dt
    const step = x === null || this.last === null ? 0 : x - this.last
    this.last = x
    if (x === null || isCaught) return this.leave(isCaught)
    if (step !== 0) this.side = -Math.sign(step)
    this.walked += Math.abs(step)
    const place = x + this.side * GAP
    if (this.x !== null) this.x += clamp(place - this.x, -SPEED * dt, SPEED * dt)
    else if (this.walked > LONE_WALK && this.rest <= 0) this.x = place
  }

  private leave(isCaught: boolean) {
    if (isCaught && this.x !== null) this.rest = REST_SECONDS
    this.x = null
    this.walked = 0
  }
}

const isBeforeGlass = (x: number) => PANES.some(([x0, x1]) => x > x0 && x < x1)

export class SecondTorch {
  readonly root = new THREE.Group()
  private readonly follower = new Follower()
  private readonly own = createHalos([new THREE.Vector3()], 0.9, PALE)
  private readonly other = createHalos([new THREE.Vector3()], 0.8, PALE)

  constructor() {
    for (const light of [this.own, this.other]) light.frustumCulled = false
    this.root.add(this.own, this.other)
  }

  update(dt: number, watched: Watcher, isLit: boolean) {
    const isHere = watched.floor === FLOOR && isBeforeGlass(watched.x) && roomAt(FLOOR, watched.x, watched.z)?.id === 'corridor1'
    const mirrored = 2 * GLASS_Z - watched.z
    const { follower } = this
    const isCaught = follower.x !== null && isLookingAt(watched, FLOOR, { x: follower.x, z: mirrored }, SIGHT, SIGHT_CONE)
    follower.update(dt, isHere ? watched.x : null, isCaught)
    this.place(this.own, isHere && isLit ? watched.x : null, mirrored)
    this.place(this.other, follower.x, mirrored)
  }

  private place(light: THREE.Object3D, x: number | null, z: number) {
    light.visible = x !== null && isBeforeGlass(x)
    if (x !== null) light.position.set(x, FLOOR * FLOOR_HEIGHT + HAND_HEIGHT + Math.sin(x * 4.4) * 0.025, z)
  }
}
