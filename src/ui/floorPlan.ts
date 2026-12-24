import { isWalledUp } from '../../shared/breaches.ts'
import { type Floor, passages, walls } from '../../shared/building.ts'
import type { SiteView } from '../../shared/state.ts'
import type { Body, World } from '../../shared/world.ts'
import type { Guide } from '../game/guide.ts'
import { h } from './dom.ts'

type PlanView = { world: World; body: Body; yaw: number; guide: Guide | null; sites: readonly Pick<SiteView, 'floor' | 'x' | 'z' | 'state'>[] }
type Point = { x: number; z: number }

const SIZE = 176
const RADIUS = 14
const NEAR = 30
const REDRAW_SECONDS = 1 / 15
const LIT = '#d9d6c6'
const GOAL = '#f2b84b'
const drawings = new Map<Floor, Path2D>()

export const isNearGoal = ({ body, guide }: Pick<PlanView, 'body' | 'guide'>) => guide?.kind === 'objective' && guide.place.floor === body.floor && guide.distance <= NEAR

export function placeOnPlan(from: Point, yaw: number, { x, z }: Point) {
  const [east, south] = [x - from.x, z - from.z]
  const across = Math.sin(yaw) * south - Math.cos(yaw) * east
  const down = -Math.sin(yaw) * east - Math.cos(yaw) * south
  const share = Math.min(1, (RADIUS * 0.85) / Math.hypot(across, down))
  return { across: across * share, down: down * share }
}

function drawFloor(floor: Floor) {
  const drawing = new Path2D()
  for (const { x1, z1, x2, z2 } of walls.filter((wall) => wall.floor === floor)) {
    drawing.moveTo(x1, z1)
    drawing.lineTo(x2, z2)
  }
  drawings.set(floor, drawing)
  return drawing
}

function drawOpenings(floor: Floor, world: World) {
  const drawing = new Path2D()
  for (const { id, x, z, alongX, width } of passages.filter((passage) => passage.floor === floor)) {
    if (isWalledUp(world, id)) continue
    const [dx, dz] = alongX ? [width / 2, 0] : [0, width / 2]
    drawing.moveTo(x - dx, z - dz)
    drawing.lineTo(x + dx, z + dz)
  }
  return drawing
}

export class FloorPlan {
  readonly root = h('canvas', { class: 'plan', width: SIZE * 2, height: SIZE * 2, hidden: true })
  private readonly pen = this.root.getContext('2d')!
  private wait = 0

  update(dt: number, view: PlanView) {
    this.root.hidden = !isNearGoal(view)
    this.wait -= dt
    if (this.root.hidden || this.wait > 0) return
    this.wait = REDRAW_SECONDS
    this.draw(view)
  }

  private draw({ world, body, yaw, guide, sites }: PlanView) {
    const { pen } = this
    const scale = SIZE / RADIUS
    pen.setTransform(scale, 0, 0, scale, SIZE, SIZE)
    pen.clearRect(-RADIUS, -RADIUS, RADIUS * 2, RADIUS * 2)
    this.drawWalls(world, body, yaw)
    for (const site of sites) {
      if (site.floor !== body.floor || site.state === 'done') continue
      const { across, down } = placeOnPlan(body, yaw, site)
      const isGoal = site.x === guide?.place.x && site.z === guide.place.z
      pen.beginPath()
      pen.arc(across, down, isGoal ? 0.95 : 0.6, 0, Math.PI * 2)
      pen.fillStyle = pen.strokeStyle = GOAL
      if (isGoal) pen.fill()
      else pen.stroke()
    }
    pen.fillStyle = LIT
    pen.fill(new Path2D('M0-1.1L.8.9L0 .45L-.8.9Z'))
  }

  private drawWalls(world: World, { floor, x, z }: Body, yaw: number) {
    const { pen } = this
    pen.save()
    pen.transform(-Math.cos(yaw), -Math.sin(yaw), Math.sin(yaw), -Math.cos(yaw), 0, 0)
    pen.translate(-x, -z)
    pen.strokeStyle = LIT
    pen.lineWidth = 0.28
    pen.stroke(drawings.get(floor) ?? drawFloor(floor))
    pen.globalCompositeOperation = 'destination-out'
    pen.lineWidth = 0.6
    pen.stroke(drawOpenings(floor, world))
    pen.restore()
    pen.lineWidth = 0.22
  }
}
