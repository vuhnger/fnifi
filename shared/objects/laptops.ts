import type { Simulation } from '../game/simulation.ts'
import type { GameEvent, LaptopView } from '../game/state.ts'
import { gap } from '../monster/walker.ts'
import type { Body } from '../map/world.ts'

const PLAYING_SECONDS = 22
const CALL_SECONDS = 1.5
const CALL_RADIUS = 40
const SMASH_REACH = 1.2

export class Laptops {
  private placed: LaptopView[] = []
  private nextId = 0
  private readonly sim: Simulation

  constructor(sim: Simulation) {
    this.sim = sim
  }

  view(): LaptopView[] {
    return this.placed.map((laptop) => ({ ...laptop }))
  }

  reset() {
    this.placed = []
  }

  place(spot: Body, yaw: number) {
    const laptop: LaptopView = { ...spot, id: this.nextId++, yaw, left: PLAYING_SECONDS }
    this.placed.push(laptop)
    this.report(laptop, 'placed')
    this.call(laptop)
  }

  update(dt: number) {
    for (const laptop of this.placed) {
      const calls = Math.ceil(laptop.left / CALL_SECONDS)
      laptop.left -= dt
      if (this.isReached(laptop)) {
        laptop.left = 0
        this.report(laptop, 'smashed')
      } else if (laptop.left <= 0) this.report(laptop, 'dead')
      else if (Math.ceil(laptop.left / CALL_SECONDS) < calls) {
        this.report(laptop, 'calling')
        this.call(laptop)
      }
    }
    this.placed = this.placed.filter(({ left }) => left > 0)
  }

  private isReached(laptop: LaptopView) {
    return [this.sim.monster, this.sim.surgeon, this.sim.invigilator].some(({ state, body }) => state !== 'absent' && gap(body, laptop) < SMASH_REACH)
  }

  private call(laptop: LaptopView) {
    this.sim.monster.distract(laptop)
    this.sim.noise(laptop, CALL_RADIUS)
  }

  private report({ floor, x, z }: LaptopView, state: Extract<GameEvent, { type: 'laptop' }>['state']) {
    this.sim.emit({ type: 'laptop', state, floor, x, z })
  }
}
