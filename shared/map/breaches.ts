import { breaches, doors, floors, passages } from './building.ts'
import { clamp } from '../common/math.ts'
import { createRng, shuffled } from '../common/rng.ts'
import type { World } from './world.ts'

const OPEN_SHARE = [0, 0.2, 0.4, 0.6, 0.8, 1]

const breachBehind = new Map(breaches.flatMap(({ id, walledDoor }) => (walledDoor === null ? [] : [[walledDoor, id] as const])))

export const isWalledUp = ({ doorOpen }: Pick<World, 'doorOpen'>, id: number) => {
  const breach = id < doors.length ? breachBehind.get(id) : id
  return breach !== undefined && doorOpen[breach] === (id < doors.length)
}

export function chooseLocks(seed: number, night: number): boolean[] {
  const share = OPEN_SHARE[clamp(night, 1, OPEN_SHARE.length) - 1]!
  const order = shuffled(createRng(seed), breaches)
  const open = new Set(floors.flatMap((floor) => {
    const own = order.filter((breach) => breach.floor === floor)
    return own.slice(0, Math.ceil(own.length * share)).map(({ id }) => id)
  }))
  return passages.map(({ id, opensNight }) => (opensNight > night ? !open.has(id) : open.has(breachBehind.get(id) ?? -1)))
}
