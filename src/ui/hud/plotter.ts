import type { RunView, Snapshot } from '../../../shared/game/state.ts'
import { TAU } from '../../../shared/common/math.ts'
import { type Fixture, type Layout, type Replica, CELL, findCenter } from '../../../shared/map/replica.ts'
import { ROOM_DIGITS, isInReplica } from '../../../shared/map/terminals.ts'
import type { World } from '../../../shared/map/world.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h, text } from '../dom.ts'
import { findName } from './names.ts'

type PlotterView = { world: World; snapshot: Pick<Snapshot, 'descent' | 'players'>; self: { id: string }; digits: string }
type Plan = NonNullable<RunView['plan']>

const { plotter } = strings.descent
const PIXELS_PER_METRE = 26
const MARGIN = 1.1
const REDRAW_SECONDS = 1 / 12
const INK = '#23262e'
const FAINT = '#23262e59'
const RED = '#b3261e'
const LIGHT = '#f6cf5c'
const PAPER = '#dbd8c4'

function traceWalls({ walls }: Layout) {
  const path = new Path2D()
  for (const { x1, z1, x2, z2 } of walls) {
    path.moveTo(x1, z1)
    path.lineTo(x2, z2)
  }
  return path
}

export class Plotter {
  private readonly sheet = h('canvas')
  private readonly pen = this.sheet.getContext('2d')!
  private readonly typed = h('b')
  private readonly answer = h('span')
  private readonly orders = h('ol', {}, h('li', {}, h('kbd', {}, '1'), plotter.doors), h('li', {}, h('kbd', {}, '2'), plotter.lamp))
  readonly root = h('section', { class: 'plotter' }, this.sheet, h('p', {}, plotter.room, this.typed, this.answer, this.orders))
  private walls: { seed: number; path: Path2D } | null = null
  private wait = 0

  update(dt: number, { world: { replica }, snapshot, self, digits }: PlotterView) {
    const { run, operator } = snapshot.descent
    const plan = operator === self.id ? run?.plan : null
    this.root.classList.toggle('on', Boolean(plan && replica))
    this.wait -= dt
    if (!run || !plan || !replica) return
    this.type(replica, plan, digits)
    if (this.wait > 0) return
    this.wait = REDRAW_SECONDS
    this.draw(replica, run, plan, snapshot.players)
  }

  private type({ layout }: Replica, { shutRest }: Plan, digits: string) {
    const number = digits.slice(0, ROOM_DIGITS)
    const isComplete = number.length === ROOM_DIGITS
    const isKnown = layout.rooms.some((room) => room.number === number)
    text(this.typed, number.padEnd(ROOM_DIGITS, '_'))
    this.orders.hidden = !isComplete || !isKnown
    text(this.answer, isComplete && !isKnown ? plotter.unknown : shutRest > 0 ? fill(plotter.rest, { seconds: Math.ceil(shutRest) }) : '')
  }

  private draw(replica: Replica, run: RunView, plan: Plan, players: Snapshot['players']) {
    const { pen, sheet } = this
    const { layout } = replica
    const corner = layout.rooms[0].area
    const [width, height] = [layout.columns * CELL + MARGIN * 2, layout.rows * CELL + MARGIN * 2]
    if (this.walls?.seed !== layout.seed) {
      this.walls = { seed: layout.seed, path: traceWalls(layout) }
      sheet.width = width * PIXELS_PER_METRE
      sheet.height = height * PIXELS_PER_METRE
    }
    pen.setTransform(1, 0, 0, 1, 0, 0)
    pen.clearRect(0, 0, sheet.width, sheet.height)
    pen.setTransform(PIXELS_PER_METRE, 0, 0, PIXELS_PER_METRE, (MARGIN - corner.x0) * PIXELS_PER_METRE, (MARGIN - corner.z0) * PIXELS_PER_METRE)
    pen.lineCap = 'round'
    pen.textAlign = 'center'
    this.drawRooms(layout, run)
    this.drawDoors(replica)
    this.drawFixtures(layout, run, plan)
    const visitors = players.filter(isInReplica)
    for (const visitor of visitors) this.drawVisitor(visitor)
    run.processes.forEach((process, index) => {
      const bound = plan.bound[index]
      this.drawProcess(process, bound.length < visitors.length ? bound.map((id) => findName(players, id)) : [], plan.untilWake[index])
    })
  }

  private write(words: string, x: number, z: number, size: number, color = INK) {
    const { pen } = this
    const spot = pen.getTransform().transformPoint({ x, y: z })
    pen.save()
    pen.resetTransform()
    pen.fillStyle = color
    pen.font = `700 ${size * PIXELS_PER_METRE}px "Sometype Mono Variable", monospace`
    pen.lineJoin = 'round'
    pen.lineWidth = 0.3 * PIXELS_PER_METRE
    pen.strokeStyle = PAPER
    if (color !== FAINT) pen.strokeText(words, spot.x, spot.y)
    pen.fillText(words, spot.x, spot.y)
    pen.restore()
  }

  private drawRooms(layout: Layout, { lit }: RunView) {
    const { pen } = this
    for (const { id, number, area } of layout.rooms) {
      if (id === 0) continue
      if (lit.includes(id)) {
        pen.fillStyle = LIGHT
        pen.fillRect(area.x0, area.z0, area.x1 - area.x0, area.z1 - area.z0)
      }
      this.write(number, (area.x0 + area.x1) / 2, (area.z0 + area.z1) / 2 + 0.45, 1.3, FAINT)
    }
    pen.strokeStyle = INK
    pen.lineWidth = 0.14
    pen.stroke(this.walls!.path)
    const { x, z } = findCenter(layout, layout.well)
    pen.lineWidth = 0.05
    pen.beginPath()
    for (let step = -4; step <= 4; step++) {
      pen.moveTo(x - 1.4, z + step * 0.34)
      pen.lineTo(x + 1.4, z + step * 0.34)
    }
    pen.stroke()
  }

  private drawDoors(replica: Replica) {
    const { pen } = this
    pen.strokeStyle = RED
    pen.lineWidth = 0.3
    pen.beginPath()
    for (const door of replica.layout.doorways) {
      if (!replica.isShut(door)) continue
      pen.moveTo(door.x1, door.z1)
      pen.lineTo(door.x2, door.z2)
    }
    pen.stroke()
  }

  private drawFixtures({ punches, reader, stairs, terminal }: Layout, run: RunView, { live }: Plan) {
    const { pen } = this
    const label = (words: string, { x, z, yaw }: Fixture) => this.write(words, x, z + (Math.cos(yaw) > -0.5 ? 1.15 : -0.5), 0.95)
    pen.strokeStyle = pen.fillStyle = INK
    pen.lineWidth = 0.09
    punches.forEach((punch, index) => {
      const isWanted = live.includes(index) && run.punches[index] < 1
      pen.beginPath()
      pen.rect(punch.x - 0.42, punch.z - 0.26, 0.84, 0.52)
      pen.fillStyle = INK
      if (isWanted) pen.fill()
      pen.stroke()
      if (isWanted) label(plotter.card, punch)
    })
    pen.beginPath()
    pen.rect(reader.x - 0.42, reader.z - 0.26, 0.84, 0.52)
    pen.stroke()
    label(plotter.reader, reader)
    label(plotter.stairs, { ...stairs, z: stairs.z - 0.7 })
    label(plotter.teletype, terminal)
  }

  private drawVisitor({ x, z, yaw, name }: Snapshot['players'][number]) {
    const { pen } = this
    pen.fillStyle = pen.strokeStyle = INK
    pen.beginPath()
    pen.arc(x, z, 0.36, 0, TAU)
    pen.fill()
    pen.lineWidth = 0.12
    pen.beginPath()
    pen.moveTo(x, z)
    pen.lineTo(x + Math.sin(yaw) * 0.95, z + Math.cos(yaw) * 0.95)
    pen.stroke()
    this.write(name, x, z - 0.65, 1.05)
  }

  private drawProcess({ x, z, speed }: RunView['processes'][number], bound: readonly string[], untilWake: number | null) {
    const { pen } = this
    const reach = speed > 0 ? 0.8 : 0.6
    pen.strokeStyle = RED
    pen.lineWidth = speed > 0 ? 0.34 : 0.18
    pen.beginPath()
    pen.moveTo(x - reach, z - reach)
    pen.lineTo(x + reach, z + reach)
    pen.moveTo(x + reach, z - reach)
    pen.lineTo(x - reach, z + reach)
    pen.stroke()
    if (untilWake) this.write(String(Math.ceil(untilWake)), x, z - 0.9, 1.05, RED)
    bound.forEach((name, line) => this.write(name, x, z + 1.6 + line * 0.95, 0.95, RED))
  }
}
