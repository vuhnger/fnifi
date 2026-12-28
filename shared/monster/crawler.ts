import { FLOOR_HEIGHT, heightAt, roomAt, stairAt } from '../map/building.ts'
import { type Liking, type Perch, bodyOn, findCrawlway, roundCorners } from '../map/crawlways.ts'
import type { PathCost } from '../map/grid.ts'
import type { Side, Spot } from '../map/surfaces.ts'
import type { Body } from '../map/world.ts'

export type Mood = { liking: Liking; isHanging: boolean }

const ON_WALLS: Mood = { liking: { up: 2, down: 1.2, wall: 1 }, isHanging: false }
const ON_CEILINGS: Mood = { liking: { up: 2.2, down: 1, wall: 1.2 }, isHanging: false }
const ON_FLOORS: Mood = { liking: { up: 1, down: 1.5, wall: 1.3 }, isHanging: false }
export const HANGING: Mood = { ...ON_CEILINGS, isHanging: true }
export const ROAMING: readonly Mood[] = [ON_WALLS, ON_WALLS, ON_CEILINGS, HANGING, ON_FLOORS]
export const HUNTING: Mood = { liking: { up: 1.3, down: 1, wall: 1 }, isHanging: false }
export const SEARCHING = ON_WALLS

const FLAT = 0.05

export const getSpot = (body: Body, cling: number): Spot => ({ x: body.x, y: heightAt(body.floor, body.x, body.z) + Math.max(0, cling), z: body.z })

export function measureCling(spot: Spot, side: Side) {
  const body = bodyOn(spot)
  const height = spot.y - heightAt(body.floor, body.x, body.z)
  return side === 'up' && height < FLAT ? -1 : Math.max(0, height)
}

export function landingUnder(body: Body, cling: number) {
  const { x, z } = body
  let { floor } = body
  while (roomAt(floor, x, z)?.kind === 'void' && !stairAt(floor, x, z)) floor--
  return { body: { floor, x, z }, fall: cling + (body.floor - floor) * FLOOR_HEIGHT }
}

export class Crawler {
  side: Side = 'up'
  mood = SEARCHING
  private source: readonly Body[] | null = null
  private route: Perch[] = []
  private covered = 0
  private leg = 0

  rest() {
    this.side = 'up'
    this.source = null
  }

  isOn(path: readonly Body[]) {
    return this.source === path
  }

  plan(from: Spot, path: readonly Body[], step: number, options: PathCost) {
    const { liking, isHanging } = this.mood
    const start = { ...from, side: this.side }
    const way = findCrawlway(start, path.slice(step), liking, { ...options, isHanging })
    if (!way) return false
    this.source = path
    this.covered = step + way.covered
    this.route = roundCorners(start, way.perches.length > 1 && way.perches[0].side === this.side ? way.perches.slice(1) : way.perches)
    this.leg = lengthBetween(from, this.route[0])
    return true
  }

  get ahead() {
    return this.route[0]
  }

  advance(from: Spot, stride: number) {
    let spot = from
    for (let left = stride; left > 0 && this.route.length > 0;) {
      const [next, after] = this.route
      const away = lengthBetween(spot, next)
      if (away - left < this.leg / 2) this.side = next.side
      if (away > left) return { ...spot, x: spot.x + ((next.x - spot.x) * left) / away, y: spot.y + ((next.y - spot.y) * left) / away, z: spot.z + ((next.z - spot.z) * left) / away }
      left -= away
      spot = { x: next.x, y: next.y, z: next.z }
      this.route.shift()
      if (after) this.leg = lengthBetween(spot, after)
    }
    return spot
  }

  finish() {
    if (this.route.length > 0) return null
    this.source = null
    return this.covered
  }
}

const lengthBetween = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
