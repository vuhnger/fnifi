import { type Door, type Floor, WALL_THICKNESS, doors, rooms } from '../map/building.ts'
import { distance } from '../common/math.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { LiftView, PlayerStatus } from '../game/state.ts'
import type { Body } from '../map/world.ts'

const DWELL_SECONDS = 2.5
const DOOR_SECONDS = 1.2
const FLOOR_SECONDS = 1.1
const DOORWAY = 0.45
const ARRIVAL_NOISE = 12
const GONE = new Set<PlayerStatus>(['dead', 'left', 'away'])

const cabs = rooms.filter(({ kind }) => kind === 'lift')
const [{ x0, x1, z0, z1 }] = cabs[0].rects

export const liftFloors = cabs.map(({ floor }) => floor)
const liftDoors = doors.filter(({ kind }) => kind === 'lift')
export const LIFT = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 }
export const LIFT_PANEL = { x: LIFT.x + 0.1, y: 1.38, z: z1 - WALL_THICKNESS / 2, width: 0.44, height: 0.96 }
export const liftButtons = liftFloors.map((floor) => ({ floor, right: (floor % 2 ? 1 : -1) * 0.1, up: Math.floor(floor / 2) * 0.14 - 0.38 }))
export const liftDoorOn = (floor: Floor) => liftDoors.find((door) => door.floor === floor)
export const isInLift = ({ floor, x, z }: Body) => liftFloors.includes(floor) && x > x0 && x < x1 && z > z0 && z < z1

export class Lift {
  private floor: Floor = liftFloors[0]
  private stops: Floor[] = []
  private clock = 0
  private readonly sim: Simulation

  constructor(sim: Simulation) {
    this.sim = sim
  }

  reset() {
    this.floor = liftFloors[0]
    this.stops = []
    this.clock = 0
    const { doorOpen, doorLocked } = this.sim.world
    for (const { id, floor } of liftDoors) doorOpen[id] = floor === this.floor && !doorLocked[id]
  }

  send(floor: Floor): boolean {
    const door = liftDoorOn(floor)
    if (!door || !this.sim.powered || this.sim.world.doorLocked[door.id]) return false
    if (!this.stops.includes(floor)) this.stops.push(floor)
    return true
  }

  update(dt: number) {
    const door = liftDoorOn(this.floor)!
    const [goal = this.floor] = this.stops
    this.clock += dt
    if (goal === this.floor) {
      this.stops.shift()
      this.clock = Math.min(0, this.clock)
      return this.sim.setDoor(door.id, true, false)
    }
    if (this.clock < 0) return
    if (this.sim.world.doorOpen[door.id]) this.leave(door)
    else if (this.clock >= DOOR_SECONDS + Math.abs(goal - this.floor) * FLOOR_SECONDS) this.arrive(goal)
  }

  view(): LiftView {
    const [goal = this.floor] = this.stops
    const passed = Math.min(Math.abs(goal - this.floor), Math.max(0, Math.floor((this.clock - DOOR_SECONDS / 2) / FLOOR_SECONDS)))
    return { floor: this.floor + Math.sign(goal - this.floor) * passed, stops: [...this.stops] }
  }

  private leave(door: Door) {
    this.clock = 0
    if (!this.sim.powered) this.stops = []
    else if (!this.people(this.players().filter(({ status }) => !GONE.has(status))).some((body) => body.floor === this.floor && distance(body, door) < DOORWAY)) this.sim.setDoor(door.id, false, false)
  }

  private arrive(goal: Floor) {
    for (const body of [...this.people(this.players()), ...this.sim.supplies.items]) if (body.floor === this.floor && isInLift(body)) body.floor = goal
    this.floor = goal
    this.clock = -DWELL_SECONDS
    this.stops.shift()
    this.sim.setDoor(liftDoorOn(goal)!.id, true, false)
    this.sim.noise({ floor: goal, ...LIFT }, ARRIVAL_NOISE)
  }

  private players() {
    return [...this.sim.players.values()]
  }

  private people(players: Player[]) {
    return [...players, this.sim.monster, this.sim.surgeon, this.sim.guardRobot, this.sim.possession].map(({ body }) => body)
  }
}
