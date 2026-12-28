import { bearing, closest, distance } from '../common/math.ts'
import { type Rng, between, pick } from '../common/rng.ts'
import { GUESTS, SPEED } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { PubView, RiserView } from '../game/state.ts'
import { CHAIR_SEATS, pubSeats } from '../map/pubSeats.ts'
import { type Pursuer, createPursuer, nextStep, strideTowards } from '../oddities/pursuit.ts'
import { PUB } from './pubPlaces.ts'

type Riser = Pursuer & RiserView & { rest: number }

const everySeat = pubSeats.map((_, seat) => seat)
const stayInside = () => Infinity
const isSneaking = ({ crouched, speed }: Player) => crouched && speed < SPEED.walk

export class Guests {
  isWatching: boolean
  private seats: number[] = []
  private readonly risen: Riser[] = []
  private readonly strikes = new Map<string, number>()
  private readonly sim: Simulation
  private readonly rng: Rng
  private turnsFor = 0
  private riseIn: number
  private left: number
  private most = 1

  constructor(sim: Simulation, rng: Rng) {
    this.sim = sim
    this.rng = rng
    this.isWatching = rng() < 0.6
    this.left = this.phaseSeconds()
    this.riseIn = between(rng, ...GUESTS.riseSeconds)
  }

  arrive(players: readonly Player[]) {
    this.most = players.length >= GUESTS.secondFrom ? 2 : 1
    this.seats = everySeat.filter((seat) => (seat < CHAIR_SEATS || this.rng() < GUESTS.share) && players.every(({ body }) => distance(body, pubSeats[seat]) > GUESTS.room))
  }

  update(dt: number, players: readonly Player[]) {
    this.turn(dt)
    this.riseIn -= dt
    if (this.isWatching && this.riseIn <= 0 && this.risen.length < this.most) this.rise(players)
    const able = players.filter(({ status }) => status === 'active')
    const noticed = this.findNoticed(able)
    for (const riser of this.risen) this.approach(riser, able, noticed, dt)
  }

  view(): Pick<PubView, 'guests' | 'isWatching' | 'risen'> {
    return { guests: this.seats, isWatching: this.isWatching, risen: this.risen.map(({ floor, x, z, seat, yaw, speed }) => ({ floor, x, z, seat, yaw, speed })) }
  }

  private phaseSeconds() {
    const [shortest, longest] = this.isWatching ? GUESTS.watchSeconds : GUESTS.drinkSeconds
    return between(this.rng, shortest, longest)
  }

  private turn(dt: number) {
    this.turnsFor += dt
    if (this.turnsFor < this.left) return
    this.isWatching = !this.isWatching
    this.turnsFor = 0
    this.left = this.phaseSeconds()
  }

  private findNoticed(players: readonly Player[]) {
    if (!this.isWatching || this.turnsFor < GUESTS.graceSeconds) return []
    return players.filter((player) => !player.seat && player.speed > GUESTS.noticedSpeed && !isSneaking(player))
  }

  private rise(players: readonly Player[]) {
    const [nearest, farthest] = GUESTS.riseDistance
    const fits = this.seats.filter((seat) => {
      const gap = Math.min(...players.map(({ body }) => distance(body, pubSeats[seat])))
      return gap > nearest && gap < farthest
    })
    if (fits.length === 0) return
    const seat = pick(this.rng, fits)
    const { stand, yaw } = pubSeats[seat]
    this.leaveSeat(seat)
    this.risen.push({ ...createPursuer({ floor: PUB.floor, ...stand }), seat, yaw, speed: 0, rest: 0 })
    this.riseIn = between(this.rng, ...GUESTS.secondRiseSeconds)
  }

  private leaveSeat(seat: number) {
    this.seats = this.seats.filter((other) => other !== seat)
  }

  private approach(riser: Riser, players: readonly Player[], noticed: readonly Player[], dt: number) {
    riser.speed = 0
    riser.rest -= dt
    if (riser.rest > 0) return
    const measureGap = ({ body }: Player) => distance(body, riser)
    const prey = closest(noticed, measureGap)
    const target = prey ?? closest(players, measureGap)
    const step = target && nextStep(riser, target.body, dt, stayInside)
    if (!target || !step) return
    riser.speed = prey ? Math.max(GUESTS.pace, prey.speed * GUESTS.haste) : GUESTS.drift
    riser.yaw = bearing(riser, step)
    Object.assign(riser, strideTowards(this.sim.world, riser, step, riser.speed * dt))
    if (distance(riser, target.body) > GUESTS.reach) return
    riser.rest = GUESTS.restSeconds
    this.take(target)
  }

  private take(player: Player) {
    const strikes = (this.strikes.get(player.id) ?? 0) + 1
    this.strikes.set(player.id, strikes % GUESTS.strikes)
    if (strikes === GUESTS.strikes) return this.sim.capture(player, 'fainted')
    const isFree = (seat: number) => [...this.sim.players.values()].every((other) => !other.seat || distance(other.body, pubSeats[seat]) > 0.1)
    const free = everySeat.slice(0, CHAIR_SEATS).filter(isFree)
    const remote = free.filter((seat) => this.risen.every((riser) => distance(riser, pubSeats[seat]) > GUESTS.seatedDistance))
    const seat = pick(this.rng, remote.length > 0 ? remote : free)
    const { x, z, yaw, stand } = pubSeats[seat]
    this.leaveSeat(seat)
    this.sim.sit(player, { x, z, yaw, stand: { floor: PUB.floor, ...stand } })
    this.sim.emit({ type: 'seated', player: player.id })
  }
}
