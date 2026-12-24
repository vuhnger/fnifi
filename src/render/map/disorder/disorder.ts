import * as THREE from 'three'
import { FLOOR_HEIGHT, type Room, WALL_THICKNESS } from '../../../../shared/map/building.ts'
import { NIGHT_PARTS } from '../../../../shared/oddities/distortion.ts'
import { SURGEON_NIGHT } from '../../../../shared/game/rules.ts'
import { type Rng, createRng, pick } from '../../../../shared/common/rng.ts'
import type { Bit, Disorder } from './bits.ts'
import { countDays, growHair, pinNotes, pinPages, pullCables, stabCutlery, walkUp } from './kinds.ts'
import { merged } from '../../oddities/pieces/shapes.ts'
import type { Scenery } from '../scenery.ts'
import { DOOR_GAP, gapsIn, isInGap } from '../decor/wallGaps.ts'
import { type WallSpot, wallSpots } from '../decor/wallSpots.ts'
import { IN_PLACE } from '../../engine/geometry.ts'

const SEED = 8211
const FIRST_NIGHT = 2
const ALONG = { middle: 0.5, passage: 0.62 }
const NARROWEST = 0.7
const PASSAGE_CHANCE = 0.9
const DRESSED = new Set(['bliss', 'foreningskontoret'])
const VARIANTS = 3

const disorders: Partial<Record<Room['kind'], Disorder[]>> = {
  office: [pinNotes, pinNotes, pinPages],
  group: [pinNotes, countDays],
  seminar: [pinPages, countDays],
  library: [pinPages],
  archive: [pinPages],
  print: [pinPages],
  exam: [countDays],
  terminal: [pullCables],
  lab: [pullCables],
  server: [pullCables],
  technical: [pullCables, countDays],
  storage: [countDays, growHair],
  canteen: [stabCutlery],
  kitchen: [stabCutlery],
  dining: [stabCutlery],
  toilet: [growHair],
  wardrobe: [growHair, walkUp],
  lounge: [walkUp],
  corridor: [walkUp, pullCables, countDays, growHair],
}

const nightOf = (share: number) => FIRST_NIGHT + Math.floor(share * (SURGEON_NIGHT - FIRST_NIGHT + 1) * NIGHT_PARTS) / NIGHT_PARTS

function chooseSpots(rng: Rng) {
  const passages = wallSpots(ALONG.passage, 1).filter(({ room }) => room.kind === 'corridor' && rng() < PASSAGE_CHANCE)
  const rooms = Map.groupBy(wallSpots(ALONG.middle, 1).filter(({ room }) => room.kind !== 'corridor' && !DRESSED.has(room.id)), ({ room }) => room)
  return [...passages, ...[...rooms.values()].map((spots) => pick(rng, spots))]
}

const reachAt = ({ length, room }: WallSpot) => length * (1 - (room.kind === 'corridor' ? ALONG.passage : ALONG.middle)) - DOOR_GAP

export function planDisorder() {
  const rng = createRng(SEED)
  const drawn = new Map<Disorder, Bit[][]>()
  const draw = (disorder: Disorder) => {
    const variants = drawn.get(disorder) ?? Array.from({ length: VARIANTS }, () => disorder(rng))
    drawn.set(disorder, variants)
    return pick(rng, variants)
  }
  return chooseSpots(rng).flatMap((spot) => {
    const options = disorders[spot.room.kind]
    const reach = reachAt(spot)
    if (!options || reach < NARROWEST) return []
    const gaps = gapsIn(spot)
    const bits = draw(pick(rng, options)).filter(({ x, y }) => Math.abs(x) <= reach && !isInGap(gaps, x, y))
    return [{ spot, nights: Map.groupBy(bits, ({ share }) => nightOf(share)) }]
  })
}

export function addDisorder(scenery: Scenery, material: THREE.Material) {
  for (const { spot: { floor, x, z, nx, nz }, nights } of planDisorder()) {
    const gap = WALL_THICKNESS / 2
    for (const [fromNight, bits] of nights) {
      const geometry = merged(bits.map(({ shape }) => shape)).rotateY(Math.atan2(nx, nz)).translate(x + nx * gap, floor * FLOOR_HEIGHT, z + nz * gap)
      scenery.add(geometry, material, IN_PLACE, { floor, kind: 'detail', receivesShadow: true, fromNight })
    }
  }
}
