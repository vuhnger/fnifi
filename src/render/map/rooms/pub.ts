import * as THREE from 'three'
import { DOOR_HEIGHT, type Rect } from '../../../../shared/map/shapes.ts'
import { UNDERGROUND, mirrored } from '../../../../shared/map/underground.ts'
import { TAU } from '../../../../shared/common/math.ts'
import { CEILING_HEIGHT, FLOOR_HEIGHT, WALL_THICKNESS, doors, roomById } from '../../../../shared/map/building.ts'
import { BAR, BAR_HEIGHT, BOOTH, BOOTH_DESK, DECK_SPREAD, DESK_HEIGHT, DJ_DESK, FLIGHT_CASE, HANDRAIL, PIER, PUB_WINDOW, RAIL_HEIGHT, SCREEN, SHELVES, STAGE, STAGE_DOOR, STAGE_HEIGHT, STEPS_EAST, STEPS_SOUTH, STEPS_TOP, STEP_RISE, TABLE_HEIGHT, pubChairs, pubPosts, pubSteps, pubTables } from '../../../../shared/map/pub.ts'
import { Batch } from '../../engine/batch.ts'
import type { Cast } from '../../characters/character.ts'
import { Dj } from './dj.ts'
import { FINISHES, type Finish, type Materials } from '../../engine/materials.ts'
import { Flock } from '../../oddities/penguins.ts'
import { art, beamFade, beamPool, pubSheet } from './pubArt.ts'

type Paint = Extract<Finish, 'frame' | 'steel' | 'step' | 'oak' | 'darkOak' | 'glass' | 'blackCeiling' | 'mullion'> | 'violet' | 'blue' | 'tumbler' | 'cast' | 'canvas' | 'cloth' | 'print' | 'projection'
type Point = [x: number, y: number, z: number]
type Stroke = [x: number, y: number][]

const CHUNK = 'pub'
const NORTH = -13.3 + WALL_THICKNESS / 2
const WEST = 104.3 + WALL_THICKNESS / 2
const EAST = 118.3 - WALL_THICKNESS / 2
const ENTRANCE = -2.3 + WALL_THICKNESS / 2
const TRUSSES = [-10.6, -7.5, STEPS_SOUTH - 0.2]
const TRUSS_HEIGHT = 2.86
const SCREEN_WIDTH = 3.8
const SCREEN_BOTTOM = 0.3
const SCREEN_TOP = 2.48
const SHUTTER_BOTTOM = 2.32
const VISIBLE_RANGE = 34
const HEAD = { x: 111.6, y: 2.56, z: -7.5, tilt: 0.7 }
const HATCH = { z0: -12.93, z1: -11.38, y0: DESK_HEIGHT + 0.02, y1: 2.3 }
const LETTER_HEIGHT = 0.24
const LETTER_STROKE = 0.03
const arc = (x: number, y: number, radius: number, from: number, to: number) =>
  Array.from({ length: 13 }, (_, i): Stroke[number] => {
    const angle = from + ((to - from) * i) / 12
    return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius]
  })
const E = { advance: 0.68, strokes: [[[0.5, 1], [0, 1], [0, 0], [0.5, 0]], [[0, 0.5], [0.46, 0.5]]] satisfies Stroke[] }
const LETTERS: { advance: number; strokes: Stroke[] }[] = [
  E,
  { advance: 0.68, strokes: [[...arc(0.25, 0.75, 0.25, 0.7, Math.PI * 1.5), ...arc(0.25, 0.25, 0.25, Math.PI / 2, -2.4)]] },
  { advance: 1, strokes: [arc(0.5, 0.5, 0.5, 0.85, TAU - 0.85)] },
  { advance: 0.84, strokes: [[[0, 0], [0.34, 1], [0.68, 0]], [[0.12, 0.34], [0.56, 0.34]]] },
  { advance: 0.62, strokes: [[[0, 0], [0, 1], ...arc(0.2, 0.74, 0.26, Math.PI / 2, -Math.PI / 2), [0, 0.48]]] },
  E,
]

export const pubGlows = [
  { floor: -1, x: 105.3, y: 1.75, z: -6.9, color: 0x8a3cff, strength: 5 },
  { floor: -1, x: 105.3, y: 1.75, z: -9, color: 0x5b4aff, strength: 4 },
  { floor: -1, x: SCREEN.x, y: 1.7, z: -11.9, color: 0xbcc6d4, strength: 3 },
  { floor: -1, x: 117.7, y: 1.9, z: (HATCH.z0 + HATCH.z1) / 2, color: 0x8a3cff, strength: 3 },
]

class PubBatch extends Batch<Paint> {
  constructor() {
    super((paint) => (paint in FINISHES ? FINISHES[paint as Finish] : FINISHES.concrete))
  }

  block(paint: Paint, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    this.box(paint, CHUNK, x0, y0, z0, x1, y1, z1)
  }

  sheet(paint: Paint, x0: number, y0: number, x1: number, y1: number, z: number, fit?: [number, number, number, number]) {
    this.quad(paint, CHUNK, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], fit)
  }

  tube(paint: Paint, from: Point, to: Point, radius: number, sides = 6, endRadius = radius) {
    const start = new THREE.Vector3(...from)
    const end = new THREE.Vector3(...to)
    const along = end.clone().sub(start).normalize()
    const across = new THREE.Vector3(Math.abs(along.y) > 0.9 ? 1 : 0, Math.abs(along.y) > 0.9 ? 0 : 1, 0).cross(along).normalize()
    const up = along.clone().cross(across)
    const ring = (centre: THREE.Vector3, size: number) =>
      Array.from({ length: sides }, (_, i) => {
        const angle = ((i + 0.5) * TAU) / sides
        return centre.clone().addScaledVector(across, Math.cos(angle) * size).addScaledVector(up, Math.sin(angle) * size).toArray() as Point
      })
    const near = ring(start, radius)
    const far = ring(end, endRadius)
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides
      this.quad(paint, CHUNK, near[i], near[j], far[j], far[i])
    }
    for (let i = 1; i < sides - 1; i += 2) {
      this.quad(paint, CHUNK, far[0], far[i], far[i + 1], far[i + 2])
      this.quad(paint, CHUNK, near[0], near[i + 2], near[i + 1], near[i])
    }
  }
}

type Gap = { x0: number; x1: number; top: number }

const addNorthWall = ({ x0, x1, top }: Gap) => (batch: PubBatch) => {
  const sheet = (from: number, to: number, low: number) => batch.sheet('cast', from, low, to, CEILING_HEIGHT, NORTH + 0.002)
  sheet(107.6, x0, 0.1)
  sheet(x0, x1, top)
  sheet(x1, EAST, 0.1)
  for (let x = 108.75; x < EAST; x += 1.22) batch.block('blackCeiling', x, x > x0 && x < x1 ? top : 0.1, NORTH, x + 0.014, CEILING_HEIGHT, NORTH + 0.004)
}

function addWalls(batch: PubBatch) {
  for (const [low, high] of [[0.1, PUB_WINDOW.sill], [PUB_WINDOW.head, CEILING_HEIGHT]]) batch.quad('cast', CHUNK, [EAST - 0.002, low, NORTH], [EAST - 0.002, low, ENTRANCE], [EAST - 0.002, high, ENTRANCE], [EAST - 0.002, high, NORTH])
  batch.block('blackCeiling', WEST, 0, NORTH, 107.6, CEILING_HEIGHT, NORTH + 0.012)
  batch.block('blackCeiling', WEST, 0, NORTH, WEST + 0.012, CEILING_HEIGHT, BAR.z1 + 0.3)
  batch.block('blackCeiling', PIER.x0, 0, PIER.z0, PIER.x1, CEILING_HEIGHT, PIER.z1)
  for (let z = -10.9; z < -3; z += 1.22) batch.block('blackCeiling', EAST - 0.004, 0.1, z, EAST, PUB_WINDOW.sill, z + 0.014)
}

function addBar(batch: PubBatch) {
  const { x0, z0, x1, z1 } = BAR
  batch.block('darkOak', x0 + 0.04, 0, z0, x1 - 0.06, BAR_HEIGHT - 0.05, z1)
  batch.block('oak', x0, BAR_HEIGHT - 0.05, z0, x1, BAR_HEIGHT, z1)
  for (let z = z0 + 0.02; z < z1 - 0.1; z += 0.19) batch.block('oak', x1 - 0.06, 0.1, z, x1 - 0.04, BAR_HEIGHT - 0.07, z + 0.175)
  batch.tube('steel', [x1 - 0.01, 0.2, z0], [x1 - 0.01, 0.2, z1], 0.02)
  for (const z of [-8.8, -7]) {
    batch.tube('steel', [x0 + 0.22, BAR_HEIGHT, z], [x0 + 0.22, BAR_HEIGHT + 0.36, z], 0.035, 8)
    batch.tube('steel', [x0 + 0.22, BAR_HEIGHT + 0.36, z - 0.3], [x0 + 0.22, BAR_HEIGHT + 0.36, z + 0.3], 0.045, 8)
    for (const side of [-0.22, -0.07, 0.07, 0.22]) {
      batch.tube('steel', [x0 + 0.22, BAR_HEIGHT + 0.36, z + side], [x0 + 0.1, BAR_HEIGHT + 0.27, z + side], 0.012, 4)
      batch.tube('frame', [x0 + 0.22, BAR_HEIGHT + 0.4, z + side], [x0 + 0.24, BAR_HEIGHT + 0.56, z + side], 0.014, 4, 0.02)
    }
  }
  for (const z of [-10.2, -8.35, -8.2, -6.2]) batch.tube('glass', [x1 - 0.2, BAR_HEIGHT, z], [x1 - 0.2, BAR_HEIGHT + 0.15, z], 0.032, 8, 0.038)
  batch.block('frame', x1 - 0.32, SHUTTER_BOTTOM + 0.55, z0, x1 - 0.02, CEILING_HEIGHT, z1)
  batch.block('mullion', x1 - 0.12, SHUTTER_BOTTOM, z0, x1 - 0.09, SHUTTER_BOTTOM + 0.55, z1)
  for (let y = SHUTTER_BOTTOM; y < SHUTTER_BOTTOM + 0.5; y += 0.11) batch.tube('mullion', [x1 - 0.09, y + 0.05, z0], [x1 - 0.09, y + 0.05, z1], 0.046, 8)
}

function addGlasses(batch: PubBatch, row: number, bay: number, x: number, y: number, z: number) {
  for (let i = 0; i < 8; i++) {
    if ((i * 7 + bay * 5 + row * 3) % 11 === 0) continue
    const tall = (bay + row) % 3 === 0 ? 0.24 : 0.15
    batch.tube('tumbler', [x, y, z + 0.09 + i * 0.155], [x, y + tall, z + 0.09 + i * 0.155], 0.036, 6, tall > 0.2 ? 0.016 : 0.042)
  }
}

function addShelves(batch: PubBatch) {
  const { x0, z0, x1, z1 } = SHELVES
  batch.block('frame', x0, 0, z0, x1, 0.92, z1)
  batch.block('steel', x0, 0.92, z0, x1, 0.95, z1)
  for (const [row, y] of [1.22, 1.56, 1.9].entries()) {
    batch.block('frame', x0, y, z0, x1 - 0.14, y + 0.025, z1)
    for (let bay = 0; bay < 4; bay++) {
      const z = z0 + 0.08 + bay * 1.36
      batch.quad(bay % 2 ? 'blue' : 'violet', CHUNK, [x0 + 0.02, y + 0.03, z + 1.26], [x0 + 0.02, y + 0.03, z], [x0 + 0.02, y + 0.3, z], [x0 + 0.02, y + 0.3, z + 1.26], [0, 1, 1, 0])
      addGlasses(batch, row, bay, x0 + 0.2, y + 0.025, z)
    }
  }
  for (let bay = 0; bay <= 4; bay++) batch.block('frame', x0, 0.95, z0 + bay * 1.36, x1 - 0.14, 2.24, z0 + bay * 1.36 + 0.06)
  batch.block('frame', x0 + 0.1, 2.3, -8.3, x0 + 0.18, 2.86, -7.3)
}

function addDesk(batch: PubBatch, { x0, z0, x1, z1 }: Rect) {
  batch.block('frame', x0 + 0.04, 0, z0 + 0.04, x1 - 0.04, DESK_HEIGHT - 0.05, z1 - 0.04)
  batch.block('oak', x0, DESK_HEIGHT - 0.05, z0, x1, DESK_HEIGHT, z1)
  const x = (x0 + x1) / 2
  const z = (z0 + z1) / 2
  const isWide = x1 - x0 > z1 - z0
  for (const end of [-1, 1]) {
    const deckX = isWide ? x + end * DECK_SPREAD : x
    const deckZ = isWide ? z : z + end * DECK_SPREAD
    batch.block('step', deckX - 0.15, DESK_HEIGHT, deckZ - 0.15, deckX + 0.15, DESK_HEIGHT + 0.06, deckZ + 0.15)
    batch.tube('steel', [deckX, DESK_HEIGHT + 0.06, deckZ], [deckX, DESK_HEIGHT + 0.075, deckZ], 0.1, 12)
  }
}

function addBooth(batch: PubBatch) {
  const { x0, z0, x1, z1 } = BOOTH
  const back = x0 + 0.1
  const { z0: left, z1: right, y0: sill, y1: head } = HATCH
  batch.block('cast', x0, 0, z1 - 0.1, x1, CEILING_HEIGHT, z1)
  batch.block('cast', x0, 0, z0, back, CEILING_HEIGHT, left)
  batch.block('cast', x0, 0, right, back, CEILING_HEIGHT, z1 - 0.1)
  batch.block('cast', x0, 0, left, back, sill, right)
  batch.block('cast', x0, head, left, back, CEILING_HEIGHT, right)
  batch.block('blackCeiling', x1 - 0.02, 0, z0, x1, CEILING_HEIGHT, z1 - 0.1)
  for (const z of [z0, z1 - 0.12]) batch.block('blackCeiling', back, 0, z, x1, CEILING_HEIGHT, z + 0.02)
  batch.block('blackCeiling', back, 2.5, z0, x1, 2.52, z1 - 0.1)
  for (const z of [left - 0.03, right]) batch.block('steel', x0 - 0.03, sill - 0.03, z, back + 0.02, head + 0.03, z + 0.03)
  for (const y of [sill - 0.03, head]) batch.block('steel', x0 - 0.03, y, left, back + 0.02, y + 0.03, right)
  for (const z of [left + 0.02, right - 0.04]) batch.block('violet', back + 0.03, sill + 0.05, z, back + 0.05, head - 0.05, z + 0.02)
  batch.block('blue', x1 - 0.05, 2.44, left + 0.1, x1 - 0.03, 2.46, right - 0.1)
  addDesk(batch, BOOTH_DESK)
}

function addDjCorner(batch: PubBatch) {
  addDesk(batch, DJ_DESK)
  const box = FLIGHT_CASE
  batch.block('frame', box.x0 + 0.01, 0.06, box.z0 + 0.01, box.x1 - 0.01, 0.79, box.z1 - 0.01)
  for (const y of [0.06, 0.5, 0.78]) batch.block('steel', box.x0, y, box.z0, box.x1, y + 0.02, box.z1)
  for (const z of [box.z0, box.z1 - 0.025]) batch.block('steel', box.x1 - 0.025, 0.06, z, box.x1, 0.8, z + 0.025)
  batch.block('frame', 107.0, 2.05, NORTH + 0.05, 107.5, 2.8, NORTH + 0.45)
  for (const [y, radius] of [[2.28, 0.17], [2.6, 0.08]]) batch.tube('step', [107.25, y, NORTH + 0.45], [107.25, y, NORTH + 0.462], radius, 12)
}

function addStage(batch: PubBatch) {
  for (let x = STAGE.x0; x < STAGE.x1; x++) {
    for (const z of [STAGE.z0, STAGE.z0 + 1]) batch.block('step', x + 0.006, STAGE_HEIGHT - 0.03, z + 0.006, x + 0.994, STAGE_HEIGHT, z + 0.994)
    batch.tube('steel', [x + 0.08, 0, STAGE.z1 - 0.08], [x + 0.08, STAGE_HEIGHT - 0.03, STAGE.z1 - 0.08], 0.025)
  }
  batch.block('frame', STAGE.x0 + 0.02, 0, STAGE.z0, STAGE.x1 - 0.02, STAGE_HEIGHT - 0.03, STAGE.z1 - 0.12)
  batch.block('steel', STAGE.x0, STAGE_HEIGHT - 0.05, STAGE.z1 - 0.01, STAGE.x1, STAGE_HEIGHT - 0.005, STAGE.z1)
}

function addScreen(batch: PubBatch) {
  const left = SCREEN.x - SCREEN_WIDTH / 2
  const right = SCREEN.x + SCREEN_WIDTH / 2
  const z = NORTH + 0.09
  batch.block('canvas', left, SCREEN_BOTTOM, z - 0.006, right, SCREEN_TOP, z)
  batch.block('frame', left - 0.12, SCREEN_TOP, NORTH + 0.01, right + 0.12, SCREEN_TOP + 0.16, NORTH + 0.17)
  batch.block('canvas', left - 0.02, SCREEN_BOTTOM - 0.035, z - 0.02, right + 0.02, SCREEN_BOTTOM, z + 0.014)
  batch.sheet('projection', left + 0.22, SCREEN_BOTTOM + 0.12, right - 0.3, SCREEN_TOP - 0.16, z + 0.004)
  batch.block('canvas', SCREEN.x - 0.2, 2.62, -6.6, SCREEN.x + 0.2, 2.78, -6.25)
  batch.tube('steel', [SCREEN.x, 2.78, -6.42], [SCREEN.x, CEILING_HEIGHT, -6.42], 0.02)
  batch.tube('frame', [SCREEN.x + 0.08, 2.7, -6.6], [SCREEN.x + 0.08, 2.7, -6.64], 0.045, 8)
}

function addStageDoor(batch: PubBatch) {
  const notice = STAGE_DOOR.x + 1.45
  batch.block('steel', notice - 0.17, 1.35, NORTH, notice + 0.17, 1.82, NORTH + 0.018)
  batch.sheet('print', notice - 0.15, 1.37, notice + 0.15, 1.8, NORTH + 0.021, art.papers[2])
  batch.tube('steel', [notice, 0, NORTH + 0.22], [notice, 0.58, NORTH + 0.22], 0.15, 12, 0.17)
}

function addPrints(batch: PubBatch) {
  const sheets: [x: number, y: number, z: number, height: number, fit: [number, number, number, number]][] = [
    [112.78, 1.52, NORTH, 0.42, art.posters[0]], [113.08, 1.18, NORTH, 0.42, art.posters[1]], [112.8, 0.98, NORTH, 0.42, art.posters[2]], [113.1, 1.68, NORTH, 0.297, art.papers[0]],
    [107.95, 1.3, NORTH, 0.594, art.posters[1]], [108.4, 1.45, NORTH, 0.297, art.papers[1]],
    [105.55, 1.62, PIER.z1, 0.297, art.papers[0]], [105.9, 1.35, PIER.z1, 0.42, art.posters[2]],
  ]
  for (const [x, y, z, height, fit] of sheets) batch.sheet('print', x, y, x + height * 0.7, y + height, z + 0.005, fit)
  for (const [x, y, wide] of [[112.72, 2.2, 0.2], [113.0, 2.32, 0.09], [108.2, 2.3, 0.16]]) batch.block('frame', x, y, NORTH, x + wide, y + 0.05, NORTH + 0.003)
}

function addTruss(batch: PubBatch, z: number) {
  const from = 106.9
  const to = STEPS_EAST - 0.8
  const chords: [number, number][] = [[TRUSS_HEIGHT, z - 0.13], [TRUSS_HEIGHT, z + 0.13], [TRUSS_HEIGHT + 0.22, z]]
  for (const [y, along] of chords) batch.tube('frame', [from, y, along], [to, y, along], 0.024)
  for (let x = from, i = 0; x < to - 0.5; x += 0.55, i++) {
    const [low, high] = i % 2 ? [x + 0.55, x] : [x, x + 0.55]
    for (const side of [-0.13, 0.13]) batch.tube('frame', [low, TRUSS_HEIGHT, z + side], [high, TRUSS_HEIGHT + 0.22, z], 0.01, 4)
  }
}

function addMovingHead(batch: PubBatch, x: number, z: number, turn: number) {
  batch.block('frame', x - 0.15, 2.7, z - 0.12, x + 0.15, 2.82, z + 0.12)
  for (const side of [-0.15, 0.12]) batch.block('frame', x + side, 2.42, z - 0.04, x + side + 0.03, 2.7, z + 0.04)
  batch.tube('frame', [x, 2.56, z - Math.sin(turn) * 0.13], [x, 2.56 - Math.cos(turn) * 0.16, z + Math.sin(turn) * 0.16], 0.1, 8, 0.085)
  batch.tube('mullion', [x, 2.56 - Math.cos(turn) * 0.16, z + Math.sin(turn) * 0.16], [x, 2.56 - Math.cos(turn) * 0.165, z + Math.sin(turn) * 0.165], 0.07, 8)
}

function addCan(batch: PubBatch, x: number, z: number, lean: number) {
  batch.block('steel', x - 0.015, 2.66, z - 0.015, x + 0.015, TRUSS_HEIGHT, z + 0.015)
  batch.tube('frame', [x, 2.7, z - lean * 0.12], [x, 2.5, z + lean * 0.12], 0.075, 8, 0.095)
  batch.tube('mullion', [x, 2.5, z + lean * 0.12], [x, 2.495, z + lean * 0.126], 0.08, 8)
}

function addLighting(batch: PubBatch) {
  for (const z of TRUSSES) addTruss(batch, z)
  for (const [i, x] of [108, 109.1, 112.8, 113.6, 114.4].entries()) addMovingHead(batch, x, TRUSSES[0], 0.5 + i * 0.35)
  for (const x of [109.2, 114.2]) addMovingHead(batch, x, TRUSSES[1], 0.9)
  for (const [i, x] of [108.55, 110, 110.5, 111.9, 113.2, 114].entries()) addCan(batch, x, TRUSSES[0], i % 2 ? 0.8 : -0.6)
  for (const [i, x] of [108.4, 110.2, 112.2, 113, 113.6].entries()) addCan(batch, x, TRUSSES[1], i % 2 ? -0.7 : 0.7)
  for (const [i, x] of [109, 110.4, 111, 112.2].entries()) addCan(batch, x, TRUSSES[2], i % 2 ? -0.9 : -0.5)
}

function addCeiling(batch: PubBatch) {
  batch.tube('frame', [STEPS_EAST - 2.6, 3.05, NORTH + 0.3], [STEPS_EAST - 2.6, 3.05, STEPS_SOUTH], 0.14, 10)
  batch.block('frame', 106.75, 2.9, -10.3, 107.25, CEILING_HEIGHT, STEPS_SOUTH)
  for (const y of [2.95, 3.06]) batch.tube('steel', [107.6, y, NORTH + 0.1], [EAST, y, NORTH + 0.1], 0.022)
  batch.block('steel', 107.6, 2.78, NORTH + 0.02, EAST, 2.8, NORTH + 0.2)
  for (let i = 0; i < 4; i++) batch.tube('frame', [107.6, 2.815, NORTH + 0.05 + i * 0.035], [EAST, 2.815, NORTH + 0.05 + i * 0.035], 0.012, 4)
  for (const x of [108.1, 108.5]) for (const z of [-9.9, -6.8, -4]) {
    batch.block('frame', x - 0.05, 3.1, z - 0.75, x + 0.05, CEILING_HEIGHT, z + 0.75)
    batch.tube('canvas', [x, 3.08, z - 0.72], [x, 3.08, z + 0.72], 0.014)
  }
  for (const x of [110.2, 112.6, 115]) for (const z of [-9, -5.8]) batch.tube('steel', [x, 3.17, z], [x, CEILING_HEIGHT, z], 0.09, 10)
}

function addFloor(batch: PubBatch) {
  for (const { x, z } of pubPosts) {
    batch.tube('frame', [x, 0, z], [x, CEILING_HEIGHT, z], 0.108, 12)
    for (const side of [-1, 1]) {
      batch.tube('frame', [x + side * 0.1, 2.3, z], [x + side * 0.18, 2.3, z + 0.03], 0.018, 4)
      batch.tube('canvas', [x + side * 0.18, 2.4, z], [x + side * 0.22, 2.22, z + 0.1], 0.045, 8, 0.075)
    }
  }
  for (const [i, { x, z }] of pubTables.entries()) {
    if (i % 3 === 1) continue
    const top = TABLE_HEIGHT
    batch.tube('glass', [x - 0.2, top, z + 0.12 - (i % 2) * 0.2], [x - 0.2, top + 0.15, z + 0.12 - (i % 2) * 0.2], 0.032, 8, 0.038)
  }
  for (const { x, z } of [2, 5, 9].map((index) => pubChairs[index])) {
    batch.tube('cloth', [x - 0.2, 0.86, z + 0.24], [x + 0.2, 0.86, z + 0.24], 0.05)
    batch.block('cloth', x - 0.21, 0.42, z + 0.25, x + 0.2, 0.86, z + 0.3)
    for (const side of [-0.2, 0.2]) batch.tube('cloth', [x + side, 0.84, z + 0.28], [x + side * 1.2, 0.34, z + 0.31], 0.05, 6, 0.04)
  }
}

function addSteps(batch: PubBatch) {
  for (const { area, top } of pubSteps) batch.block('cast', area.x0, top - STEP_RISE, area.z0, area.x1, top, area.z1)
  const rail = (HANDRAIL.z0 + HANDRAIL.z1) / 2
  const slope = (STEPS_TOP - STEP_RISE) / (HANDRAIL.x1 - HANDRAIL.x0)
  const topAt = (x: number) => STEP_RISE + (x - HANDRAIL.x0) * slope
  for (const height of [0.45, RAIL_HEIGHT]) batch.tube('frame', [HANDRAIL.x0, topAt(HANDRAIL.x0) + height, rail], [HANDRAIL.x1, topAt(HANDRAIL.x1) + height, rail], 0.022)
  for (let x = HANDRAIL.x0 + 0.03; x < HANDRAIL.x1; x += (HANDRAIL.x1 - HANDRAIL.x0 - 0.06) / 3) batch.tube('frame', [x, 0, rail], [x, topAt(x) + RAIL_HEIGHT, rail], 0.02)
}

function addEntrance(batch: PubBatch) {
  batch.sheet('print', 106.16, 0.42, 106.6, 1.64, ENTRANCE + 0.02, art.penguin)
  let left = 106.76
  for (const { advance, strokes } of LETTERS) {
    for (const stroke of strokes) {
      for (const [i, [x1, y1]] of stroke.slice(1).entries()) {
        const [x0, y0] = stroke[i]
        const overlap = LETTER_STROKE / LETTER_HEIGHT / 2 / Math.hypot(x1 - x0, y1 - y0)
        const at = (t: number): Point => [left + (x0 + (x1 - x0) * t) * LETTER_HEIGHT, 1.2 + (y0 + (y1 - y0) * t) * LETTER_HEIGHT, ENTRANCE + 0.018]
        batch.tube('mullion', at(-overlap), at(1 + overlap), LETTER_STROKE * Math.SQRT1_2, 4)
      }
    }
    left += advance * LETTER_HEIGHT
  }
  batch.block('step', 107.9, 1.02, ENTRANCE, 107.98, 1.16, ENTRANCE + 0.03)
  batch.block('mullion', 107.915, 1.1, ENTRANCE + 0.03, 107.965, 1.145, ENTRANCE + 0.034)
}

const additive = (color: number, map: THREE.Texture | null = null) =>
  new THREE.MeshBasicMaterial({ color, map, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide })

function findStageGap(): Gap {
  const { x, width } = doors.find((door) => door.floor === -1 && door.x === STAGE_DOOR.x && door.rooms.includes('backstage'))!
  return { x0: x - width / 2, x1: x + width / 2, top: DOOR_HEIGHT + 0.06 }
}

function findLandingGap(): Gap {
  const [, landing] = roomById(UNDERGROUND, 'mirror').rects
  return { x0: mirrored(landing.x1), x1: EAST, top: CEILING_HEIGHT }
}

const furnishings = [addWalls, addBar, addShelves, addDjCorner, addStage, addScreen, addPrints, addLighting, addCeiling, addFloor, addSteps, addEntrance]

type Paints = Record<Paint, THREE.Material>

function buildRoom(paints: Paints, additions: ((batch: PubBatch) => void)[]) {
  const batch = new PubBatch()
  for (const add of [...furnishings, ...additions]) add(batch)
  const room = batch.meshes(paints)
  for (const { mesh } of room) mesh.receiveShadow = true
  return room
}

function createPaints(materials: Materials): Paints {
  const glow = beamFade()
  const { map, normalMap } = materials.concrete
  return {
    ...materials,
    cast: new THREE.MeshStandardMaterial({ map, normalMap, color: new THREE.Color(1.5, 1.4, 1.25), roughness: 0.9 }),
    violet: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 0.3, 2.6), map: glow }),
    blue: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.4, 2.4), map: glow }),
    tumbler: new THREE.MeshStandardMaterial({ color: 0xc4bfe0, emissive: 0x2a1766, roughness: 0.2 }),
    canvas: new THREE.MeshStandardMaterial({ color: 0xd4d3cc, roughness: 0.9 }),
    cloth: new THREE.MeshStandardMaterial({ color: 0x35392a, roughness: 1 }),
    print: new THREE.MeshStandardMaterial({ map: pubSheet(), alphaTest: 0.5, roughness: 0.75 }),
    projection: additive(0x252d3a),
  }
}

const isGlowing = ({ key }: { key: Paint }) => key === 'violet' || key === 'blue' || key === 'projection'

function createMirror(paints: Paints) {
  const root = new THREE.Group()
  root.position.set(mirrored(0), UNDERGROUND * FLOOR_HEIGHT, 0)
  root.scale.x = -1
  root.add(...buildRoom({ ...paints, tumbler: paints.glass }, [addNorthWall(findLandingGap())]).filter((part) => !isGlowing(part)).map(({ mesh }) => mesh))
  return root
}

function createBeam() {
  const length = HEAD.y / Math.cos(HEAD.tilt)
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.5, length, 24, 1, true).translate(0, -length / 2, 0), additive(0x9fb4e8, beamFade()))
  cone.rotation.x = -HEAD.tilt
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.8).rotateX(-Math.PI / 2), additive(0x9fb4e8, beamPool()))
  pool.position.set(0, 0.015 - HEAD.y, Math.tan(HEAD.tilt) * HEAD.y)
  return [cone, pool]
}

function createHead(material: THREE.Material) {
  const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.3, 12), material)
  lamp.rotation.x = -HEAD.tilt
  const yoke = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.12), material)
  yoke.position.y = 0.2
  return [lamp, yoke]
}

export class Pub {
  readonly root = new THREE.Group()
  private readonly room = new THREE.Group()
  private readonly mirror: THREE.Group
  readonly penguins = new Flock()
  private readonly head = new THREE.Group()
  private readonly dj: Dj
  private readonly lit: THREE.Object3D[]
  private isPowered = true
  isClosed = false

  constructor(materials: Materials, cast: Cast) {
    this.dj = new Dj(cast)
    this.room.position.y = -FLOOR_HEIGHT
    const paints = createPaints(materials)
    const room = buildRoom(paints, [addBooth, addStageDoor, addNorthWall(findStageGap())])
    this.mirror = createMirror(paints)
    const beam = createBeam()
    this.lit = [...beam, ...room.filter(isGlowing).map(({ mesh }) => mesh)]
    this.head.position.set(HEAD.x, HEAD.y, HEAD.z)
    this.head.add(...createHead(materials.frame), ...beam)
    this.room.add(this.head, this.penguins.root, this.dj.root, ...room.map(({ mesh }) => mesh))
    this.root.add(this.room, this.mirror)
  }

  setPower(on: boolean) {
    this.isPowered = on
    this.light()
  }

  close(isClosed: boolean) {
    this.isClosed = isClosed
    this.light()
  }

  private light() {
    const isLit = this.isPowered && !this.isClosed
    for (const object of this.lit) object.visible = isLit
    this.dj.setPower(isLit)
  }

  update(time: number, eye: THREE.Vector3) {
    this.room.visible = Math.floor(eye.y / FLOOR_HEIGHT) === -1 && Math.abs(eye.x - SCREEN.x) < VISIBLE_RANGE
    this.mirror.visible = eye.y < -FLOOR_HEIGHT && Math.abs(eye.x - mirrored(SCREEN.x)) < VISIBLE_RANGE
    this.head.rotation.y = time * 0.22 + Math.sin(time * 0.37) * 0.5
    this.penguins.update(time)
    if (this.room.visible) this.dj.update(time, eye)
  }
}
