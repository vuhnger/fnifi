import { type Wall, doors, stairAt, walls } from '../map/building.ts'
import { wrongnessOf } from './distortion.ts'
import { props } from '../map/furniture/furniture.ts'
import { bearing, clamp, distance, wrapAngle } from '../common/math.ts'
import { clingable } from '../monster/monster.ts'
import { type Rng, between, createRng, pick, shuffled } from '../common/rng.ts'
import { EYE_STANDING, MISHAPS } from '../game/rules.ts'
import type { Simulation } from '../game/simulation.ts'
import type { Body, Point } from '../map/world.ts'

type Site = Point & { yaw: number }
type Viewer = Body & { yaw: number }
type Finder = (viewer: Viewer) => Site | null

export const mishapPlans = {
  fallingTile: { fromNight: 1, finds: 'ceiling' },
  burstPipe: { fromNight: 1, finds: 'ceiling' },
  rollingPaper: { fromNight: 1, finds: 'floor' },
  struckWindow: { fromNight: 1, finds: 'window' },
  wetFeet: { fromNight: 2, finds: 'floor' },
  wetHands: { fromNight: 2, finds: 'wall' },
  roaches: { fromNight: 2, finds: 'floor' },
  ceilingArm: { fromNight: 3, finds: 'ceiling' },
  risingBlood: { fromNight: 4, finds: 'floor' },
} as const

export type Mishap = keyof typeof mishapPlans
export type MishapEvent = Body & { type: 'mishap'; kind: Mishap; yaw: number }

const TRIES = 14
const ANKLE = 0.12
const WALL_CLEARANCE = 1
const mishapNames = Object.keys(mishapPlans) as Mishap[]

export class Mishaps {
  private readonly sim: Simulation
  private rng: Rng = createRng(0)
  private deck: Mishap[] = []
  private wait = 0
  private readonly finders: Record<(typeof mishapPlans)[Mishap]['finds'], Finder> = {
    ceiling: (viewer) => this.findCeiling(viewer),
    floor: (viewer) => this.findFloor(viewer),
    wall: (viewer) => this.findWall(viewer, ['plaster'], MISHAPS.handsWidth),
    window: (viewer) => this.findWall(viewer, ['window', 'glass'], MISHAPS.markWidth),
  }

  constructor(sim: Simulation) {
    this.sim = sim
  }

  reset(seed: number) {
    this.rng = createRng(seed)
    this.deck = []
    this.wait = between(this.rng, ...MISHAPS.firstSeconds)
  }

  update(dt: number, viewers: readonly Viewer[]) {
    this.wait -= dt
    if (this.wait > 0 || viewers.length === 0 || this.sim.monster.state === 'chase') return
    const kind = this.draw()
    const viewer = pick(this.rng, viewers)
    const site = this.finders[mishapPlans[kind].finds](viewer)
    this.wait = site ? between(this.rng, ...MISHAPS.restSeconds) / (1 + wrongnessOf(this.sim.night)) : MISHAPS.retrySeconds
    if (site) this.sim.emit({ type: 'mishap', kind, floor: viewer.floor, ...site })
  }

  private draw() {
    if (this.deck.length === 0) this.deck = shuffled(this.rng, mishapNames.filter((name) => mishapPlans[name].fromNight <= this.sim.night))
    return this.deck.pop()!
  }

  private ahead({ x, z, yaw }: Viewer, [near, far]: readonly [number, number]) {
    const [angle, gap] = [yaw + between(this.rng, -MISHAPS.spread, MISHAPS.spread), between(this.rng, near, far)]
    return { x: x + Math.sin(angle) * gap, z: z + Math.cos(angle) * gap }
  }

  private findCeiling(viewer: Viewer) {
    for (let i = 0; i < TRIES; i++) {
      const spot = this.ahead(viewer, MISHAPS.ceilingReach)
      if (clingable({ floor: viewer.floor, ...spot }) && this.sim.world.clear(viewer.floor, viewer, spot, EYE_STANDING)) return { ...spot, yaw: between(this.rng, 0, 1) }
    }
    return null
  }

  private findFloor(viewer: Viewer) {
    for (let i = 0; i < TRIES; i++) {
      const spot = this.ahead(viewer, MISHAPS.floorReach)
      const isFlat = [spot, viewer].every(({ x, z }) => !stairAt(viewer.floor, x, z))
      if (isFlat && clingable({ floor: viewer.floor, ...spot }) && this.sim.world.clear(viewer.floor, viewer, spot, ANKLE)) return { ...spot, yaw: bearing(spot, viewer) }
    }
    return null
  }

  private findWall(viewer: Viewer, kinds: Wall['kind'][], width: number) {
    const sites = walls
      .filter((wall) => wall.floor === viewer.floor && kinds.includes(wall.kind))
      .flatMap((wall) => placeOnWall(wall, viewer, width))
      .filter((site) => this.isInView(viewer, site))
    return sites.length > 0 ? pick(this.rng, sites) : null
  }

  private isInView(viewer: Viewer, site: Site) {
    const before = { x: site.x + Math.sin(site.yaw) * 0.3, z: site.z + Math.cos(site.yaw) * 0.3 }
    const gap = distance(viewer, before)
    return gap > MISHAPS.wallReach[0] && gap < MISHAPS.wallReach[1] && Math.abs(wrapAngle(bearing(viewer, before) - viewer.yaw)) < MISHAPS.spread && this.sim.world.clear(viewer.floor, viewer, before, EYE_STANDING)
  }
}

function placeOnWall({ floor, x1, z1, x2, z2 }: Wall, viewer: Viewer, width: number): Site[] {
  const length = distance({ x: x1, z: z1 }, { x: x2, z: z2 })
  if (length < width) return []
  const [dx, dz] = [(x2 - x1) / length, (z2 - z1) / length]
  const eye = { x: viewer.x + Math.sin(viewer.yaw) * 2, z: viewer.z + Math.cos(viewer.yaw) * 2 }
  const along = clamp((eye.x - x1) * dx + (eye.z - z1) * dz, width / 2, length - width / 2)
  const spot = { x: x1 + dx * along, z: z1 + dz * along }
  const isBusy = doors.some((door) => door.floor === floor && distance(door, spot) < (door.width + width) / 2) || props.some((prop) => prop.floor === floor && prop.height > 1 && distance(prop, spot) < WALL_CLEARANCE)
  const side = Math.sign((viewer.x - x1) * dz - (viewer.z - z1) * dx)
  return isBusy ? [] : [{ ...spot, yaw: Math.atan2(dz * side, -dx * side) }]
}
