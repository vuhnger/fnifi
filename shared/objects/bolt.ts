import { doors } from '../map/building.ts'
import { distance } from '../common/math.ts'
import { findPath } from '../map/nav.ts'
import { type Rng, between } from '../common/rng.ts'
import { GUARD_ROBOT } from '../game/rules.ts'
import type { Simulation } from '../game/simulation.ts'
import { doorwaysClear, presentBodies } from '../objectives/objective.ts'
import { BLISS_DOOR } from '../monster/stench.ts'

const SIDE = 1

export class Bolt {
  door: number | null = null
  private left = 0
  private restIn = 0
  private during: Simulation['objectives']['current'] = null
  private readonly sim: Simulation
  private readonly rng: Rng

  constructor(sim: Simulation, rng: Rng) {
    this.sim = sim
    this.rng = rng
  }

  reset() {
    this.door = null
    this.left = this.restIn = 0
  }

  update(dt: number) {
    this.restIn -= dt
    this.left -= dt
    if (this.left <= 0 || this.sim.objectives.current !== this.during || this.sim.finale || this.sim.exitOpen) this.release()
  }

  fits(id: number) {
    const { world, finale, exitOpen, objectives } = this.sim
    const door = doors[id]
    if (this.door !== null || this.restIn > 0 || finale || exitOpen || !door || door.kind === 'lift' || id === BLISS_DOOR.id || world.doorLocked[id]) return false
    if (objectives.current?.sites.some(({ floor, room }) => floor === door.floor && door.rooms.includes(room))) return false
    return doorwaysClear(presentBodies(this.sim), [id]) && this.detour(id) < GUARD_ROBOT.lockDetour
  }

  lock(id: number) {
    this.sim.setDoor(id, false, false)
    this.sim.lockDoors([id], true)
    this.door = id
    this.during = this.sim.objectives.current
    this.left = between(this.rng, ...GUARD_ROBOT.lockedSeconds)
  }

  release() {
    if (this.door === null) return
    const id = this.door
    this.door = null
    this.restIn = GUARD_ROBOT.lockRestSeconds
    this.sim.lockDoors([id], false)
  }

  private detour(id: number) {
    const { doorLocked, shutters } = this.sim.world
    const { floor, x, z, alongX } = doors[id]
    const [from, to] = [-SIDE, SIDE].map((side) => ({ floor, x: x + (alongX ? 0 : side), z: z + (alongX ? side : 0) }))
    const path = findPath(from, to, { doorPenalty: (door) => (door === id || door === BLISS_DOOR.id || doorLocked[door] ? Infinity : 0), shutters })
    return path?.reduce((length, node, index) => length + (index > 0 ? distance(node, path[index - 1]) : 0), 0) ?? Infinity
  }
}
