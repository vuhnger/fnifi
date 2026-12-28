import { TAU } from '../../../shared/common/math.ts'
import { type Floor, floors } from '../../../shared/map/building.ts'
import { nameFloor } from '../../../shared/map/shapes.ts'
import type { World, Body } from '../../../shared/map/world.ts'
import { type PlayerView, type Snapshot, isUnharmed } from '../../../shared/game/state.ts'
import { markAt } from '../../../shared/player/lookout.ts'
import { type Bindings, nameKey } from '../../game/player/bindings.ts'
import { listFigures } from '../../game/player/figures.ts'
import { listWalkers } from '../../game/player/head.ts'
import { floorOutlines } from '../../game/player/lookout.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h, text } from '../dom.ts'
import { LIT, drawFloor, drawOpenings, warp } from './floorPlan.ts'

type PlanState = { snapshot: Snapshot; self: PlayerView; world: World; aim: Body; watched: string }
type Turned = Body & { yaw: number }
type Point = { x: number; z: number }

const SIZE = { width: 1120, height: 400 }
const SHARPNESS = 2
const FLOOR_LIST = { width: 64, step: SIZE.height / floors.length }
const MARGIN = 14
const MOST_SCALE = 16
const LINE = 19
const REDRAW_SECONDS = 1 / 15
const FALLEN: ReadonlySet<PlayerView['status']> = new Set<PlayerView['status']>(['downed', 'dead'])
const { hud } = strings

const readColor = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name)

export class LookoutPlan {
  private readonly canvas = h('canvas', { width: SIZE.width * SHARPNESS, height: SIZE.height * SHARPNESS })
  private readonly pen = this.canvas.getContext('2d')!
  private readonly keys = h('p')
  readonly root = h('div', { class: 'lookout', hidden: true }, this.canvas, this.keys)
  private readonly colors = { goal: readColor('--goal'), danger: readColor('--danger'), mark: readColor('--mark') }
  private wait = 0
  private scale = 1
  private middle: Point = { x: 0, z: 0 }
  private night = 1

  update(dt: number, state: PlanState, bindings: Bindings) {
    const { lookout } = state.snapshot
    this.root.hidden = lookout === null
    this.wait -= dt
    if (!lookout || this.wait > 0) return
    this.wait = REDRAW_SECONDS
    const name = (...actions: (keyof Bindings)[]) => actions.map((action) => nameKey(bindings[action])).join(' ')
    const mark = lookout.restSeconds > 0 ? fill(hud.lookout.rest, { seconds: lookout.restSeconds }) : fill(hud.lookout.mark, { key: name('use') })
    text(this.keys, [mark, fill(hud.lookout.mate, { keys: name('left', 'right') }), fill(hud.lookout.floor, { keys: name('forward', 'back') })].join('   '))
    this.draw(state, lookout)
  }

  private draw({ snapshot, self, world, aim, watched }: PlanState, { hunters, restSeconds }: NonNullable<Snapshot['lookout']>) {
    const { pen } = this
    const { night, players, marks, objective, elapsed, finale } = snapshot
    const walkers = listWalkers(players)
    const isHere = ({ floor }: Body) => floor === aim.floor
    pen.setTransform(SHARPNESS, 0, 0, SHARPNESS, 0, 0)
    pen.clearRect(0, 0, SIZE.width, SIZE.height)
    pen.font = `700 ${LINE - 3}px 'Sometype Mono Variable', monospace`
    this.listFloors(aim.floor, walkers, hunters)
    this.fit(aim.floor, night)
    this.drawWalls(aim.floor, world, night)
    for (const site of (objective?.sites ?? []).filter(isHere)) if (site.state !== 'done') this.ring(site, 6, this.colors.goal)
    for (const fallen of players.filter((player) => FALLEN.has(player.status) && isHere(player))) this.cross(fallen)
    for (const walker of walkers.filter(isHere)) this.arrow(walker, LIT, walker.id === watched ? 11 : 8)
    for (const hunter of hunters.filter(isHere)) this.hunter(hunter, elapsed)
    for (const { x, y } of listFigures(finale).filter(isHere).map((figure) => this.at(figure))) this.dot(x, y, 3.5, this.colors.danger)
    for (const mark of marks.filter(isHere)) this.ring(mark, 9 + 4 * Math.sin(elapsed * 6), this.colors.mark)
    this.label(players.filter((player) => isHere(player) && (isUnharmed(player) || FALLEN.has(player.status))), self.id, watched)
    this.aim(aim, restSeconds === 0 && markAt(aim) !== null)
  }

  private fit(floor: Floor, night: number) {
    const { x0, x1, z0, z1 } = floorOutlines.get(floor)!
    this.night = night
    this.scale = Math.min(MOST_SCALE, (SIZE.width - FLOOR_LIST.width - MARGIN * 2) / (x1 - x0), (SIZE.height - MARGIN * 2) / (z1 - z0))
    this.middle = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 }
  }

  private at(place: Point) {
    const { x, z } = warp(place, this.night)
    return { x: (SIZE.width + FLOOR_LIST.width) / 2 + (x - this.middle.x) * this.scale, y: SIZE.height / 2 + (z - this.middle.z) * this.scale }
  }

  private listFloors(shown: Floor, walkers: readonly Body[], hunters: readonly Body[]) {
    const { pen } = this
    pen.textAlign = 'right'
    pen.textBaseline = 'middle'
    for (const [index, floor] of floors.entries()) {
      const y = SIZE.height - (index + 0.5) * FLOOR_LIST.step
      pen.globalAlpha = floor === shown ? 1 : 0.5
      pen.fillStyle = LIT
      pen.fillText(nameFloor(floor), 26, y)
      pen.globalAlpha = 1
      const dots = [...hunters.filter((body) => body.floor === floor).map(() => this.colors.danger), ...walkers.filter((body) => body.floor === floor).map(() => LIT)]
      dots.forEach((color, dot) => this.dot(36 + dot * 9, y, 3.5, color))
      if (floor === shown) pen.fillRect(0, y - FLOOR_LIST.step / 2 + 2, 3, FLOOR_LIST.step - 4)
    }
  }

  private drawWalls(floor: Floor, world: World, night: number) {
    const { pen, scale, middle } = this
    pen.save()
    pen.translate((SIZE.width + FLOOR_LIST.width) / 2, SIZE.height / 2)
    pen.scale(scale, scale)
    pen.translate(-middle.x, -middle.z)
    pen.beginPath()
    pen.globalAlpha = 0.7
    pen.strokeStyle = LIT
    pen.lineWidth = 1.4 / scale
    pen.stroke(drawFloor(floor, night))
    pen.globalAlpha = 1
    pen.globalCompositeOperation = 'destination-out'
    pen.lineWidth = 3 / scale
    pen.stroke(drawOpenings(floor, world, night))
    pen.restore()
  }

  private dot(x: number, y: number, radius: number, color: string) {
    const { pen } = this
    pen.beginPath()
    pen.arc(x, y, radius, 0, TAU)
    pen.fillStyle = color
    pen.fill()
  }

  private ring(place: Point, radius: number, color: string) {
    const { pen } = this
    const { x, y } = this.at(place)
    pen.beginPath()
    pen.arc(x, y, radius, 0, TAU)
    pen.lineWidth = 3
    pen.strokeStyle = color
    pen.stroke()
  }

  private arrow(body: Turned, color: string, size: number) {
    const { pen } = this
    const { x, y } = this.at(body)
    pen.save()
    pen.translate(x, y)
    pen.rotate(-body.yaw)
    pen.scale(size, size)
    pen.fillStyle = color
    pen.fill(new Path2D('M0 1.1L.8-.9L0-.45L-.8-.9Z'))
    pen.restore()
  }

  private hunter(hunter: Turned, elapsed: number) {
    this.arrow(hunter, this.colors.danger, 15)
    this.ring(hunter, 15 + 2 * Math.sin(elapsed * 5), this.colors.danger)
  }

  private cross(body: Point) {
    const { pen } = this
    const { x, y } = this.at(body)
    pen.lineWidth = 3
    pen.strokeStyle = LIT
    pen.stroke(new Path2D(`M${x - 6} ${y - 6}l12 12M${x + 6} ${y - 6}l-12 12`))
  }

  private label(players: readonly PlayerView[], self: string, watched: string) {
    const { pen } = this
    pen.textAlign = 'left'
    pen.fillStyle = LIT
    const taken: { x: number; y: number; width: number }[] = []
    for (const player of players) {
      const name = player.id === self ? strings.room.player : player.name
      const spot = this.at(player)
      const width = pen.measureText(name).width
      const x = Math.min(spot.x + 13, SIZE.width - width)
      let { y } = spot
      while (taken.some((other) => Math.abs(other.y - y) < LINE && x < other.x + other.width && other.x < x + width)) y += LINE
      taken.push({ x, y, width })
      pen.globalAlpha = player.id === watched ? 1 : 0.75
      pen.fillText(name, x, y)
    }
    pen.globalAlpha = 1
  }

  private aim(place: Body, isReady: boolean) {
    const { pen } = this
    const { x, y } = this.at(place)
    pen.globalAlpha = isReady ? 1 : 0.4
    pen.lineWidth = 2
    pen.strokeStyle = this.colors.mark
    pen.stroke(new Path2D(`M${x - 20} ${y}h13M${x + 7} ${y}h13M${x} ${y - 20}v13M${x} ${y + 7}v13`))
    pen.globalAlpha = 1
  }
}
