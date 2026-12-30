import { TAU } from '../common/math.ts'
import { type Rng, createRng, pick, shuffled } from '../common/rng.ts'
import { type Item, type ItemKind, BATTERIES, NOTE_COUNT, SPARE_BOTTLES, bottleKinds, gadgetShelves, isBottle, isTowerSpot, itemSpots } from '../game/rules.ts'
import { isBottleNight } from '../game/nights.ts'
import type { Simulation } from '../game/simulation.ts'
import { chooseBottleSpots } from '../game/stash.ts'
import { FLOOR_HEIGHT, MACHINE, SOCKS, heightAt } from '../map/building.ts'
import { bottleSpots, isInPond } from '../map/pond.ts'
import type { Spot } from '../map/furniture/furniture.ts'
import { isOpenOn } from '../map/nav.ts'
import { type Body, gap } from '../map/world.ts'
import type { OddityPlayer } from '../oddities/oddity.ts'
import { VIEW_CONE, isFacing } from '../oddities/oddityBehaviours.ts'
import { type Load, Dispatcher } from '../player/deliveries.ts'

type Place = Pick<Item, 'floor' | 'x' | 'y' | 'z'>

const homes = {
  last: { floor: MACHINE.floor, x: MACHINE.x + Math.sin(MACHINE.yaw) * 1.3, y: 0, z: MACHINE.z + 0.3 },
  socks: SOCKS,
}

const notesOn = (night: number, found: readonly number[]) => {
  const missing = Array.from({ length: NOTE_COUNT }, (_, index) => index + 1).filter((note) => !found.includes(note))
  return night * 2 > NOTE_COUNT ? missing.slice(0, 2) : missing.filter((note) => Math.ceil(note / 2) === night)
}

export class Supplies {
  items: Item[] = []
  revision = 0
  hasBottles = false
  private nextItem = 1
  private dispatcher!: Dispatcher
  private readonly sim: Simulation
  private readonly rng: Rng
  private readonly seed: number

  constructor(sim: Simulation, rng: Rng, seed: number) {
    this.sim = sim
    this.rng = rng
    this.seed = seed
  }

  scatter() {
    const { night, players, stash, quota, notes } = this.sim
    this.items = []
    this.dispatcher = new Dispatcher(createRng((this.seed ^ (night * 0x6c8e9cf5)) >>> 0), night)
    this.hasBottles = false
    const batteries = BATTERIES.always + BATTERIES.perPlayer * players.size
    const spots = this.spreadSpots()
    const reserved = new Set(chooseBottleSpots(stash, spots, quota))
    const free = spots.filter((spot) => !reserved.has(spot))
    let index = 0
    for (let i = 0; i < batteries; i++) this.lay('battery', free[index++])
    for (const note of notesOn(night, notes)) this.lay('note', free[index++], note)
    if (isBottleNight(night)) this.layHome('socks')
    this.scatterGadgets(free.slice(index))
  }

  layBottles(watchers: readonly OddityPlayer[]) {
    this.hasBottles = true
    const byView = Map.groupBy(this.spreadSpots(), (spot) => watchers.some((player) => isFacing(this.sim.world, player, spot, Infinity, VIEW_CONE)))
    const spots = [false, true].flatMap((isSeen) => byView.get(isSeen) ?? [])
    for (const spot of chooseBottleSpots(this.sim.stash, spots, this.sim.quota)) this.lay(pick(this.rng, bottleKinds), spot)
  }

  freeSpots() {
    return itemSpots.filter((spot) => isOpenOn(this.sim.night, spot) && !this.items.some((item) => gap(item, spot) <= 0.1))
  }

  restock(kind: ItemKind, count: number, isWithin: (spot: Body) => boolean = () => true) {
    const missing = count - this.items.filter((item) => item.kind === kind && isWithin(item)).length
    if (missing > 0) this.spread(kind, missing, isWithin)
  }

  address(kind: ItemKind, from: Body): Load {
    return { kind, machine: isBottle(kind) ? this.dispatcher.choose(from) : null }
  }

  lay(kind: ItemKind, spot: Place, note = 0) {
    return this.put(this.address(kind, spot), spot, note)
  }

  stockEscape(count: number) {
    for (const spot of this.freeSpots().filter(({ room }) => room === 'escape').slice(0, count)) this.lay(pick(this.rng, bottleKinds), spot)
  }

  layHome(kind: keyof typeof homes) {
    this.lay(kind, homes[kind])
  }

  scatterLoads(body: Body, loads: readonly Load[], free: readonly Spot[]) {
    const spots = shuffled(this.rng, free)
    for (const load of loads) {
      const spot = load.kind === 'last' || load.kind === 'socks' ? homes[load.kind] : load.kind === 'key' ? null : spots.pop()
      if (spot) this.put(load, spot)
      else this.drop([load], body)
    }
  }

  drop(loads: readonly Load[], body: Body) {
    if (isInPond(body)) {
      const spots = shuffled(this.rng, bottleSpots)
      return loads.forEach((load, index) => this.put(load, spots[index % spots.length]))
    }
    for (const load of loads) {
      const at = this.sim.world.reach(body.floor, body, this.rng() * TAU, 0.7)
      this.put(load, { floor: body.floor, x: at.x, y: heightAt(body.floor, at.x, at.z) - body.floor * FLOOR_HEIGHT, z: at.z })
    }
  }

  remove(id: number) {
    this.items = this.items.filter((item) => item.id !== id)
    this.revision++
  }

  canSpareBottle() {
    return this.countBottles() > (this.sim.quota - this.sim.deposited) * 1.3 + 1
  }

  replaceBottles() {
    const missing = this.sim.quota - this.sim.deposited + SPARE_BOTTLES - this.countBottles()
    if (this.hasBottles && !this.sim.finale && missing > 0) this.spread('bottle', missing)
  }

  private spreadSpots() {
    const perRoom = new Map<string, number>()
    return shuffled(this.rng, this.freeSpots())
      .map((spot) => {
        const key = `${spot.floor}${spot.room}`
        const order = perRoom.get(key) ?? 0
        perRoom.set(key, order + 1)
        return { spot, order }
      })
      .sort((a, b) => a.order - b.order)
      .map(({ spot }) => spot)
  }

  private spread(kind: ItemKind, count: number, isWithin: (spot: Body) => boolean = () => true) {
    for (const spot of shuffled(this.rng, this.freeSpots().filter(isWithin)).slice(0, count)) this.lay(kind, spot)
  }

  private put(load: Load, { floor, x, y, z }: Place, note = 0) {
    const item: Item = { id: this.nextItem++, ...load, floor, x, y, z, note }
    this.items.push(item)
    this.revision++
    return item
  }

  private scatterGadgets(spots: Spot[]) {
    const inTower = spots.filter(isTowerSpot)
    const elsewhere = spots.filter((spot) => !isTowerSpot(spot))
    for (const kinds of gadgetShelves) {
      const kindAt = (index: number) => kinds[index % kinds.length]!
      for (const spot of elsewhere.splice(0, 1)) this.lay(kindAt(this.sim.night), spot)
      for (const [index, spot] of inTower.splice(0, 1 + Math.ceil(this.sim.players.size / 2)).entries()) this.lay(kindAt(index), spot)
    }
  }

  private countBottles() {
    const loose = this.items.filter((item) => isBottle(item.kind)).length
    const carried = [...this.sim.players.values()].reduce((sum, player) => sum + player.bag.filter(isBottle).length, 0)
    return loose + carried
  }
}
