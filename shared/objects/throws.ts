import { CAVA, type ThrownKind } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { distance } from '../common/math.ts'
import { isUnderground } from '../map/building.ts'
import { type Body, gap } from '../map/world.ts'

type Flight = Body & { dirX: number; dirZ: number; left: number; owner: string; kind: ThrownKind }

const THROW_SPEED = 11
const THROW_REACH = 13
const THROW_HEIGHT = 1.4
const HIT_REACH = 0.85
const SMASH_RADIUS = 22

export class Throws {
  private flights: Flight[] = []
  private readonly sim: Simulation

  constructor(sim: Simulation) {
    this.sim = sim
  }

  reset() {
    this.flights = []
  }

  start(player: Player, kind: ThrownKind, yaw: number) {
    const { floor, x, z } = player.body
    const end = this.sim.world.reach(floor, { x, z }, yaw, THROW_REACH)
    const left = distance(end, player.body)
    this.flights.push({ floor, x, z, dirX: Math.sin(yaw), dirZ: Math.cos(yaw), left, owner: player.id, kind })
    this.sim.emit({ type: 'throw', player: player.id, floor, x, y: THROW_HEIGHT, z, toX: end.x, toZ: end.z, seconds: left / THROW_SPEED, kind })
  }

  update(dt: number) {
    for (const flight of this.flights) this.fly(flight, dt)
    this.flights = this.flights.filter(({ left }) => left > 0)
  }

  private fly(flight: Flight, dt: number) {
    const travelled = Math.min(flight.left, THROW_SPEED * dt)
    flight.x += flight.dirX * travelled
    flight.z += flight.dirZ * travelled
    flight.left -= travelled
    const hit = this.strike(flight)
    if (hit || this.sim.drone.intercept(flight)) {
      flight.left = 0
    } else if (flight.left <= 0 && !isUnderground(flight)) {
      this.sim.monster.distract(flight)
      this.sim.noise(flight, SMASH_RADIUS)
    }
    if (flight.left > 0) return
    this.sim.emit({ type: 'smash', floor: flight.floor, x: flight.x, z: flight.z, hit, kind: flight.kind })
    this.sim.supplies.replaceBottles()
  }

  private strike(flight: Flight) {
    const { possession, lecturer, surgeon, follower, monster, finale } = this.sim
    const isCava = flight.kind === 'cava'
    if (possession.isActive && gap(possession.body, flight) <= HIT_REACH) return possession.stun(isCava)
    if (lecturer.isPresent && gap(lecturer.body, flight) <= HIT_REACH) {
      lecturer.strikeBack(isCava)
      return true
    }
    if (surgeon.state !== 'absent' && gap(surgeon.body, flight) <= HIT_REACH) return surgeon.strikeBack(flight.owner, flight.kind)
    if (gap(follower.body, flight) <= HIT_REACH && follower.struck()) return true
    if (monster.state === 'absent' || gap(monster.body, flight) > HIT_REACH) return false
    if (flight.kind === 'printed') return true
    monster.stun(isCava ? CAVA.stunSeconds : undefined)
    if (!isCava) return true
    monster.cripple()
    finale?.hurt()
    return true
  }
}
