import { bearing, clamp, distance } from '../common/math.ts'
import { findPath } from '../map/nav.ts'
import { KIDNAPPING, SHELTER_SECONDS } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { type Hall, throughDoor } from '../objectives/halls.ts'
import type { Body } from '../map/world.ts'

const { doorAt, enterAt, walkSeconds, grabSeconds, haulSeconds, restSeconds, armLength } = KIDNAPPING
const GRAB_AT = enterAt + walkSeconds
const HAUL_AT = GRAB_AT + grabSeconds
const GONE_AT = HAUL_AT + haulSeconds
const OVER_AT = GONE_AT + restSeconds

function pointAlong(path: readonly Body[], metres: number): Body {
  let left = metres
  for (let index = 1; index < path.length; index++) {
    const [from, to] = [path[index - 1], path[index]]
    const length = distance(from, to)
    if (left <= length) return { floor: to.floor, x: from.x + ((to.x - from.x) * left) / length, z: from.z + ((to.z - from.z) * left) / length }
    left -= length
  }
  return { ...path[path.length - 1] }
}

export class Kidnapping {
  victim: Player | null = null
  private hall: Hall | null = null
  private path: Body[] = []
  private length = 0
  private since = 0
  private readonly sim: Simulation

  constructor(sim: Simulation) {
    this.sim = sim
  }

  get isActive() {
    return this.victim !== null
  }

  reset() {
    this.victim = this.hall = null
  }

  begin(victim: Player, hall: Hall) {
    const stand = victim.seat?.stand ?? victim.body
    this.path = findPath(hall.outside, stand, throughDoor(hall.door.id)) ?? [hall.outside, stand]
    this.length = this.path.slice(1).reduce((sum, point, index) => sum + distance(point, this.path[index]), 0)
    this.victim = victim
    this.hall = hall
    this.since = 0
    this.sim.setDoor(hall.door.id, false, false)
    this.sim.monster.vanish()
    this.sim.invigilator.reset()
    this.sim.guardRobot.leave()
  }

  cancel() {
    if (!this.isActive) return
    if (this.victim!.taken === 'dragged') this.victim!.taken = null
    this.reset()
    this.sim.monster.vanish()
  }

  update(dt: number) {
    const { victim, hall } = this
    if (!victim || !hall) return
    if (victim.status !== 'active') return this.cancel()
    for (const player of this.sim.unharmed()) player.sheltered = SHELTER_SECONDS
    const before = this.since
    this.since += dt
    const passes = (moment: number) => before < moment && this.since >= moment
    if (passes(doorAt)) this.sim.setDoor(hall.door.id, true, false)
    if (this.since >= OVER_AT) return this.finish(victim, hall)
    if (this.since >= GONE_AT) this.sim.monster.vanish()
    else if (this.since >= HAUL_AT) this.haul(victim)
    else if (this.since >= GRAB_AT) this.grab(victim)
    else if (this.since >= enterAt) this.approach(victim)
  }

  private at(metres: number) {
    return pointAlong(this.path, clamp(metres, 0, this.length))
  }

  private approach(victim: Player) {
    const pace = (this.length - armLength / 2) / walkSeconds
    const walked = (this.since - enterAt) * pace
    const body = this.at(walked)
    const ahead = this.at(walked + 0.6)
    const yaw = distance(ahead, body) > 0.3 ? bearing(body, ahead) : bearing(body, victim.body)
    this.sim.monster.pose(body, yaw, pace, 'patrol')
  }

  private grab(victim: Player) {
    const { body } = this.sim.monster
    this.sim.monster.pose(body, bearing(body, victim.body), 0, 'attack')
  }

  private haul(victim: Player) {
    if (victim.taken !== 'dragged') {
      this.sim.release(victim)
      victim.taken = 'dragged'
    }
    const pace = this.length / haulSeconds
    const left = this.length - (this.since - HAUL_AT) * pace
    const body = this.at(left - armLength)
    victim.body = this.at(left)
    this.sim.monster.pose(body, bearing(body, victim.body), pace, 'drag')
  }

  private finish(victim: Player, hall: Hall) {
    this.reset()
    victim.taken = null
    this.sim.possession.begin(victim, hall.outside)
  }
}
