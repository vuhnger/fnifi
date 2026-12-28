import { TAU } from '../../../shared/common/math.ts'
import { isWalledUp } from '../../../shared/map/breaches.ts'
import { type Floor, passages, walls } from '../../../shared/map/building.ts'
import { POND_FLOOR, pondVolumes } from '../../../shared/map/pond.ts'
import { getWrongness } from '../../../shared/oddities/distortion.ts'
import type { SiteView } from '../../../shared/game/state.ts'
import type { Body, World } from '../../../shared/map/world.ts'
import type { Guide } from '../../game/player/guide.ts'
import { h } from '../dom.ts'

type PlanView = { night: number; world: World; body: Body; yaw: number; guide: Guide | null; sites: readonly Pick<SiteView, 'floor' | 'x' | 'z' | 'state'>[] }
type Point = { x: number; z: number }

const SIZE = 176
const RADIUS = 14
const NEAR = 30
const REDRAW_SECONDS = 1 / 15
export const LIT = '#d9d6c6'
const FIRST_SHAKY_NIGHT = 2
const SHAKY_HANDS = [0.5, -0.6]
const LONGEST_STRAIGHT = 0.9
const WARP = 0.42
const drawings = new Map<string, Path2D>()

export const isNearGoal = ({ body, guide }: Pick<PlanView, 'body' | 'guide'>) => guide?.kind === 'objective' && guide.place.floor === body.floor && guide.distance <= NEAR

export function placeOnPlan(from: Point, yaw: number, { x, z }: Point) {
  const [east, south] = [x - from.x, z - from.z]
  const across = Math.sin(yaw) * south - Math.cos(yaw) * east
  const down = -Math.sin(yaw) * east - Math.cos(yaw) * south
  const share = Math.min(1, (RADIUS * 0.85) / Math.hypot(across, down))
  return { across: across * share, down: down * share }
}

export function warp({ x, z }: Point, night: number, hand = 0): Point {
  const strength = getWrongness(night) * WARP
  return { x: x + strength * Math.sin(z * 0.9 + night + hand) * Math.sin(x * 0.23), z: z + strength * Math.sin(x * 0.7 + night * 2 - hand) * Math.sin(z * 0.31 + 1) }
}

function drawLine(drawing: Path2D, from: Point, to: Point, night: number, hand = 0) {
  const pieces = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / LONGEST_STRAIGHT))
  for (let i = 0; i <= pieces; i++) {
    const { x, z } = warp({ x: from.x + ((to.x - from.x) * i) / pieces, z: from.z + ((to.z - from.z) * i) / pieces }, night, hand)
    if (i) drawing.lineTo(x, z)
    else drawing.moveTo(x, z)
  }
}

export function drawFloor(floor: Floor, night: number, hand = 0) {
  const key = [floor, night, hand].join()
  const drawing = drawings.get(key) ?? new Path2D()
  if (!drawings.has(key) && floor === POND_FLOOR) for (const { x0, x1, z0, z1 } of pondVolumes) drawing.rect(x0, z0, x1 - x0, z1 - z0)
  else if (!drawings.has(key)) for (const { x1, z1, x2, z2 } of walls.filter((wall) => wall.floor === floor)) drawLine(drawing, { x: x1, z: z1 }, { x: x2, z: z2 }, night, hand)
  drawings.set(key, drawing)
  return drawing
}

export function drawOpenings(floor: Floor, world: World, night: number) {
  const drawing = new Path2D()
  for (const { id, x, z, alongX, width } of passages.filter((passage) => passage.floor === floor)) {
    if (isWalledUp(world, id)) continue
    const [dx, dz] = alongX ? [width / 2, 0] : [0, width / 2]
    drawLine(drawing, { x: x - dx, z: z - dz }, { x: x + dx, z: z + dz }, night)
  }
  return drawing
}

export class FloorPlan {
  readonly root = h('canvas', { class: 'plan', width: SIZE * 2, height: SIZE * 2, hidden: true })
  private readonly pen = this.root.getContext('2d')!
  private readonly goal = getComputedStyle(document.documentElement).getPropertyValue('--goal')
  private wait = 0

  update(dt: number, view: PlanView) {
    this.root.hidden = !isNearGoal(view)
    this.wait -= dt
    if (this.root.hidden || this.wait > 0) return
    this.wait = REDRAW_SECONDS
    this.draw(view)
  }

  private draw({ night, world, body, yaw, guide, sites }: PlanView) {
    const { pen } = this
    const scale = SIZE / RADIUS
    pen.setTransform(scale, 0, 0, scale, SIZE, SIZE)
    pen.clearRect(-RADIUS, -RADIUS, RADIUS * 2, RADIUS * 2)
    this.drawWalls(world, body, yaw, night)
    for (const site of sites) {
      if (site.floor !== body.floor || site.state === 'done') continue
      const { across, down } = placeOnPlan(warp(body, night), yaw, warp(site, night))
      const isGoal = site.x === guide?.place.x && site.z === guide.place.z
      pen.beginPath()
      pen.arc(across, down, isGoal ? 0.95 : 0.6, 0, TAU)
      pen.fillStyle = pen.strokeStyle = this.goal
      if (isGoal) pen.fill()
      else pen.stroke()
    }
    pen.fillStyle = LIT
    pen.fill(new Path2D('M0-1.1L.8.9L0 .45L-.8.9Z'))
  }

  private drawWalls(world: World, { floor, x, z }: Body, yaw: number, night: number) {
    const { pen } = this
    pen.save()
    pen.transform(-Math.cos(yaw), -Math.sin(yaw), Math.sin(yaw), -Math.cos(yaw), 0, 0)
    const here = warp({ x, z }, night)
    pen.translate(-here.x, -here.z)
    pen.strokeStyle = LIT
    pen.lineWidth = 0.28
    pen.stroke(drawFloor(floor, night))
    if (night > FIRST_SHAKY_NIGHT) this.scratch(floor, night)
    pen.globalCompositeOperation = 'destination-out'
    pen.lineWidth = 0.6
    pen.stroke(drawOpenings(floor, world, night))
    pen.restore()
    pen.lineWidth = 0.22
  }

  private scratch(floor: Floor, night: number) {
    const { pen } = this
    pen.lineWidth = 0.09
    for (const hand of SHAKY_HANDS) pen.stroke(drawFloor(floor, night, hand))
  }
}
