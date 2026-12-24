import * as THREE from 'three'
import { CEILING_HEIGHT, FLOOR_HEIGHT, type Room, WALL_THICKNESS, breaches, doors } from '../../shared/building.ts'
import { SURGEON_NIGHT } from '../../shared/rules.ts'
import { type Rng, createRng, pick } from '../../shared/rng.ts'
import { DOOR_HEIGHT } from '../../shared/shapes.ts'
import type { Bit, Disorder } from './disorder/bits.ts'
import { countDays, growHair, pinNotes, pinPages, pullCables, stabCutlery, walkUp } from './disorder/kinds.ts'
import { merged } from './oddities/shapes.ts'
import type { Scenery } from './scenery.ts'
import { DOOR_WIDTH, strayDoorSpots } from './strays.ts'
import { type WallSpot, wallSpots } from './wallSpots.ts'

const SEED = 8211
const FIRST_NIGHT = 2
const ALONG = { middle: 0.5, passage: 0.62 }
const NARROWEST = 0.7
const DOOR_GAP = 0.14
const PASSAGE_CHANCE = 0.9
const DRESSED = new Set(['bliss', 'foreningskontoret'])
const VARIANTS = 3
const IN_PLACE = new THREE.Matrix4()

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

const nightOf = (share: number) => FIRST_NIGHT + Math.floor(share * (SURGEON_NIGHT - FIRST_NIGHT + 1))

function chooseSpots(rng: Rng) {
  const passages = wallSpots(ALONG.passage, 1).filter(({ room }) => room.kind === 'corridor' && rng() < PASSAGE_CHANCE)
  const rooms = Map.groupBy(wallSpots(ALONG.middle, 1).filter(({ room }) => room.kind !== 'corridor' && !DRESSED.has(room.id)), ({ room }) => room)
  return [...passages, ...[...rooms.values()].map((spots) => pick(rng, spots))]
}

const reachAt = ({ length, room }: WallSpot) => length * (1 - (room.kind === 'corridor' ? ALONG.passage : ALONG.middle)) - DOOR_GAP

type Gap = { from: number; to: number; above: number; below: number }

function gapsIn({ floor, x, z, nx, nz }: WallSpot): Gap[] {
  const cut = (spot: { floor: number; x: number; z: number }, half: number, above: number, below: number) => {
    const along = (spot.x - x) * nz - (spot.z - z) * nx
    const isHere = spot.floor === floor && Math.abs((spot.x - x) * nx + (spot.z - z) * nz) < 0.2
    return isHere ? [{ from: along - half - DOOR_GAP, to: along + half + DOOR_GAP, above, below }] : []
  }
  return [
    ...[...doors, ...breaches].flatMap((door) => cut(door, door.width / 2, 0, DOOR_HEIGHT + DOOR_GAP)),
    ...strayDoorSpots.filter((spot) => spot.nx === nx && spot.nz === nz).flatMap((spot) => cut(spot, DOOR_WIDTH / 2, CEILING_HEIGHT - DOOR_HEIGHT - DOOR_GAP, CEILING_HEIGHT)),
  ]
}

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
    const bits = draw(pick(rng, options)).filter(({ x, y }) => Math.abs(x) <= reach && !gaps.some((gap) => x > gap.from && x < gap.to && y > gap.above && y < gap.below))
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
