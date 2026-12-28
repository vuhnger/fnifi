import { distance } from '../common/math.ts'
import { type Rng, shuffled } from '../common/rng.ts'
import { AMBUSH, RETURN } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { BLISS_DOOR } from '../map/bliss.ts'
import { type Door, descents, doors, listSides } from '../map/building.ts'
import { isWalkable } from '../map/grid.ts'
import { findPath, isOpenOn } from '../map/nav.ts'
import { type Body, gap } from '../map/world.ts'
import { isCatchable } from './stench.ts'
import type { Walker } from './walker.ts'

export type Entrance = { door: Door; doorstep: Body; hideout: Body }

const usable = doors.filter(({ id, kind, needsCard }) => kind !== 'lift' && !needsCard && id !== BLISS_DOOR.id && !descents.includes(id))

export function entrancesAround(sim: Simulation, walker: Walker, body: Body, { nearest, farthest }: { nearest: number; farthest: number }): Entrance[] {
  const { night, world } = sim
  const standing = sim.standing()
  return usable.flatMap((door) => {
    const away = gap(body, door)
    if (away < nearest || away > farthest || world.doorLocked[door.id]) return []
    const [doorstep, hideout] = listSides(door, AMBUSH.behindDoor).sort((a, b) => distance(a, body) - distance(b, body))
    return isWalkable(hideout) && isOpenOn(night, hideout) && walker.isUnseenAt(hideout, standing) ? [{ door, doorstep, hideout }] : []
  })
}

export function findPrey(sim: Simulation) {
  return sim.standing().filter((player) => isCatchable(player) && sim.turns.allows('monster', player))
}

export function findEntrance(sim: Simulation, walker: Walker, rng: Rng, { body }: Player): Entrance | undefined {
  const standing = sim.standing()
  const { doorLocked, shutters } = sim.world
  const doorPenalty = (door: number) => (doorLocked[door] ? Infinity : 0)
  const isNear = ({ hideout }: Entrance) => (findPath(hideout, body, { doorPenalty, shutters })?.length ?? Infinity) < RETURN.farthestSteps
  const isFresh = ({ door, hideout }: Entrance) => door.id !== walker.lastEntrance && gap(hideout, walker.body) > RETURN.apart && standing.every((other) => gap(other.body, hideout) > RETURN.range.nearest)
  return shuffled(rng, entrancesAround(sim, walker, body, RETURN.range).filter(isFresh)).find(isNear)
}
