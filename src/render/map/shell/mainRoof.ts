import * as THREE from 'three'
import { FLOOR_HEIGHT, type Floor, type Rect, type Wall, rooms, walls } from '../../../../shared/map/building.ts'
import { createRng } from '../../../../shared/common/rng.ts'
import { isInTower } from '../../../../shared/map/tower.ts'
import { Batch } from '../../engine/batch.ts'
import type { Materials } from '../../engine/materials.ts'
import { cutOut } from '../../engine/rects.ts'
import { skyAbove } from './structure.ts'
import { type ShellPaint, createShellPaints } from './tower.ts'

type Paint = ShellPaint | 'snow'

const TOP = 2
const EAVE = 3.3
const SNOW = FLOOR_HEIGHT - 0.06
const MODULE = 1.5
const MULLION = 0.07
const HALF_DEPTH = 0.12
const LIT = 0.1

const roomsOn = (floor: Floor) => rooms.filter((room) => room.floor === floor && !isInTower(room) && room.kind !== 'outdoor')
const rectsOn = (floor: Floor) => roomsOn(floor).flatMap(({ rects }) => rects)
const topRooms = new Set(roomsOn(TOP).map(({ id }) => id))
const isFacade = ({ floor, rooms: sides }: Wall) => floor === TOP && sides.includes('') && sides.some((id) => topRooms.has(id))

function cover(batch: Batch<Paint>, floor: Floor, holes: Rect[]) {
  const base = floor * FLOOR_HEIGHT
  for (const { x0, x1, z0, z1 } of cutOut(rectsOn(floor), holes)) {
    batch.box('facade', '', x0, base + EAVE, z0, x1, base + SNOW - 0.04, z1)
    batch.quad('snow', '', [x0, base + SNOW, z1], [x1, base + SNOW, z1], [x1, base + SNOW, z0], [x0, base + SNOW, z0])
  }
}

function glaze(batch: Batch<Paint>, { x1, z1, x2, z2 }: Wall, rng: () => number) {
  const base = TOP * FLOOR_HEIGHT
  const isAlongX = x2 > x1
  const length = x2 - x1 + z2 - z1
  const count = Math.max(1, Math.round(length / MODULE))
  const slab = (from: number, to: number, y0: number, y1: number) => {
    if (isAlongX) batch.box('facade', '', x1 + from, y0, z1 - HALF_DEPTH, x1 + to, y1, z1 + HALF_DEPTH)
    else batch.box('facade', '', x1 - HALF_DEPTH, y0, z1 + from, x1 + HALF_DEPTH, y1, z1 + to)
  }
  const pane = (paint: Paint, from: number, to: number) => {
    const at = (along: number, y: number): [number, number, number] => (isAlongX ? [x1 + along, y, z1] : [x1, y, z1 + along])
    batch.quad(paint, '', at(from, base), at(to, base), at(to, base + EAVE), at(from, base + EAVE))
  }
  slab(0, length, base - FLOOR_HEIGHT + EAVE, base + 0.1)
  slab(0, length, base + EAVE, base + FLOOR_HEIGHT)
  for (let i = 0; i < count; i++) {
    const [from, to] = [(i * length) / count, ((i + 1) * length) / count]
    const paint = rng() < LIT ? 'lamp' : 'pane'
    slab(from, from + MULLION, base, base + EAVE)
    pane(paint, from, to)
    pane(paint, to, from)
  }
}

export class MainRoof {
  readonly root = new THREE.Group()
  private readonly storey = new THREE.Group()

  constructor(materials: Materials) {
    const paints = { ...createShellPaints(materials), snow: materials.snow }
    const roof = new Batch<Paint>(() => 4)
    cover(roof, TOP, [])
    cover(roof, TOP - 1, [...rectsOn(TOP), ...skyAbove(TOP - 1)])
    const facade = new Batch<Paint>(() => 1.2)
    const rng = createRng(TOP)
    for (const wall of walls.filter(isFacade)) glaze(facade, wall, rng)
    this.storey.add(...facade.meshes(paints).map(({ mesh }) => mesh))
    this.root.add(this.storey, ...roof.meshes(paints).map(({ mesh }) => mesh))
  }

  show(floor: Floor) {
    this.storey.visible = floor !== TOP
  }
}
