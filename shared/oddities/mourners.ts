import { isWalledUp } from '../map/breaches.ts'
import { roomAt, roomById } from '../map/building.ts'
import { bearing, clamp, distance, roundToHundredths } from '../common/math.ts'
import { findPath } from '../map/nav.ts'
import type { OddityPlayer } from './oddity.ts'
import { type Surroundings, isFacing } from './oddityBehaviours.ts'
import { createRng, shuffled } from '../common/rng.ts'
import { MOURNERS } from '../game/rules.ts'
import type { Body, World } from '../map/world.ts'

export type MournerView = Body & { yaw: number; reveal: number }
export type MournerTouch = Body & { type: 'mourner'; player: string }

type Mourner = MournerView & { path: Body[]; untilPath: number; rest: number }

export const WEEPING_SPOT: Body = { floor: -1, x: 53.2, z: 11.3 }
const ARCHIVE = roomById(WEEPING_SPOT.floor, 'archive')
const PLACES: Body[] = [[60.6, 11.4], [71.9, 11.5], [66.2, 6.3], [54, 6.4], [63.6, 16.5], [51, 16.5], [71.6, 16.4]].map(([x, z]) => ({ floor: WEEPING_SPOT.floor, x, z }))
const VIEW_RANGE = 40
const VIEW_CONE = 1.1
const HALF_WIDTH = 0.35
const RADIUS = 0.3
const PATH_EVERY = 0.6
const REVEAL_RANGE = 7

export const revealAt = (away: number) => 1 - clamp((away - MOURNERS.reach) / (REVEAL_RANGE - MOURNERS.reach), 0, 1)


export class Mourners {
  private readonly mourners: Mourner[]
  private readonly world: Surroundings & Pick<World, 'move' | 'doorOpen'>
  private touches: MournerTouch[] = []

  constructor(seed: number, night: number, world: Surroundings & Pick<World, 'move' | 'doorOpen'>) {
    const rng = createRng(seed * 17 + night * 7919)
    this.world = world
    this.mourners = [WEEPING_SPOT, ...shuffled(rng, PLACES)]
      .slice(0, MOURNERS.perNight[night - 1])
      .map((place) => ({ ...place, yaw: rng() * Math.PI * 2, reveal: 0, path: [], untilPath: 0, rest: 0 }))
  }

  view(): MournerView[] {
    return this.mourners.map(({ floor, x, z, yaw, reveal }) => ({ floor, x: roundToHundredths(x), z: roundToHundredths(z), yaw: roundToHundredths(yaw), reveal: roundToHundredths(reveal) }))
  }

  drain(): MournerTouch[] {
    const touches = this.touches
    this.touches = []
    return touches
  }

  update(dt: number, watchers: readonly OddityPlayer[], prey: readonly OddityPlayer[]) {
    const intruders = prey.filter((player) => roomAt(player.floor, player.x, player.z) === ARCHIVE)
    for (const mourner of this.mourners) {
      mourner.rest = Math.max(0, mourner.rest - dt)
      if (intruders.length === 0 || mourner.rest > 0) continue
      const nearest = intruders.reduce((best, player) => (distance(player, mourner) < distance(best, mourner) ? player : best))
      if (!watchers.some((player) => this.isSeen(mourner, player))) this.approach(mourner, nearest, dt)
      if (distance(mourner, nearest) < MOURNERS.reach) this.touch(mourner, nearest)
    }
  }

  private isSeen(mourner: Mourner, player: OddityPlayer) {
    const across = bearing(player, mourner) + Math.PI / 2
    return [-HALF_WIDTH, 0, HALF_WIDTH].some((offset) => {
      const edge = { floor: mourner.floor, x: mourner.x + Math.sin(across) * offset, z: mourner.z + Math.cos(across) * offset }
      return isFacing(this.world, player, edge, VIEW_RANGE, VIEW_CONE)
    })
  }

  private approach(mourner: Mourner, player: OddityPlayer, dt: number) {
    mourner.untilPath -= dt
    if (mourner.untilPath <= 0) {
      mourner.untilPath = PATH_EVERY
      mourner.path = findPath(mourner, player, { doorPenalty: (door) => (isWalledUp(this.world, door) ? Infinity : 0) })?.slice(1) ?? []
    }
    while (mourner.path.length > 1 && distance(mourner, mourner.path[0]) < RADIUS) mourner.path.shift()
    if (mourner.path.length > 0) this.step(mourner, mourner.path[0], MOURNERS.speed * dt)
    mourner.yaw = bearing(mourner, player)
    mourner.reveal = revealAt(distance(mourner, player))
  }

  private step(mourner: Mourner, target: Body, length: number) {
    const heading = bearing(mourner, target)
    const next = this.world.move(mourner, Math.sin(heading) * length, Math.cos(heading) * length, RADIUS)
    const isBlocked = this.mourners.some((other) => other !== mourner && distance(other, next) < MOURNERS.reach && distance(other, next) < distance(other, mourner))
    if (isBlocked || roomAt(next.floor, next.x, next.z) !== ARCHIVE) return
    mourner.x = next.x
    mourner.z = next.z
  }

  private touch(mourner: Mourner, { id }: OddityPlayer) {
    mourner.rest = MOURNERS.restSeconds
    this.touches.push({ type: 'mourner', player: id, floor: mourner.floor, x: mourner.x, z: mourner.z })
  }
}
