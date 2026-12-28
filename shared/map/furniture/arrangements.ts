import type { Floor } from '../building.ts'
import { type Prop, type PropModel, props, spots } from './furniture.ts'
import { distance } from '../../common/math.ts'
import { teacherDesk } from '../../objectives/grades.ts'
import { Restless } from './restless.ts'
import { createRng, shuffled } from '../../common/rng.ts'

export const arrangementKinds = ['chess', 'cake', 'figures', 'teeth', 'paperHands', 'doll', 'pencils', 'lunch', 'meal', 'boots', 'glasses', 'cards', 'mugs', 'nest'] as const
export type ArrangementKind = (typeof arrangementKinds)[number]
export type Arrangement<Kind extends string = ArrangementKind> = { kind: Kind; seed: number; floor: Floor; x: number; y: number; z: number }

export const LAST_STEP = 4
const TABLES = new Set<PropModel>(['seminarTable', 'officeDesk', 'roundTable', 'examDesk', 'pubTable', 'coffeeTable', 'steelCounter'])
const CLEAR = 0.55
const APART = 5
const SIGHT = 8
const AMOUNT = { least: 12, perNight: 3 }

const isClear = (table: Prop) =>
  table !== teacherDesk && !props.some((prop) => prop.floor === table.floor && prop.y > 0 && distance(prop, table) < CLEAR) && !spots.some((spot) => spot.floor === table.floor && distance(spot, table) < CLEAR)

const tables = props.filter((prop) => TABLES.has(prop.model) && isClear(prop))

export function planArrangements(variant: number, night: number): Arrangement[] {
  const rng = createRng(variant)
  const kinds = shuffled(rng, arrangementKinds)
  const chosen: Prop[] = []
  for (const table of shuffled(rng, tables)) {
    if (chosen.length === AMOUNT.least + AMOUNT.perNight * night) break
    if (chosen.every((other) => other.floor !== table.floor || distance(other, table) > APART)) chosen.push(table)
  }
  return chosen.map(({ floor, x, y, z, height }, index) => ({ kind: kinds[index % kinds.length]!, seed: Math.floor(rng() * 1e9), floor, x, y: y + height, z }))
}

export const rearrange = (place: Arrangement, night: number) => new Restless({ floor: place.floor, sight: SIGHT, pointsAt: () => [place] }, 0, Math.min(LAST_STEP, night + 1))
