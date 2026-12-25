import { distance } from '../common/math.ts'
import { type Rng, between, createRng, shuffled } from '../common/rng.ts'
import { SACK, isBottleNight } from '../game/rules.ts'
import type { Simulation } from '../game/simulation.ts'
import { UNDERGROUND } from '../map/underground.ts'
import { isUnderground } from '../map/building.ts'
import { props } from '../map/furniture/furniture.ts'
import { distanceToWalkable } from '../map/nav.ts'
import type { Body } from '../map/world.ts'

export type SackEvent = { type: 'sack'; act: 'hinted' } | (Body & { type: 'sack'; act: 'clinked' })

const LID = 1.2

export const dumpsters = props.filter((prop) => prop.model === 'dumpster' && prop.floor === UNDERGROUND && distanceToWalkable(prop) < 1.5).map(({ floor, x, z }) => ({ floor, x, y: LID, z }))

export class Sacks {
  private readonly sim: Simulation
  private rng: Rng = createRng(0)
  private hintIn = Infinity
  private clinkIn = 0

  constructor(sim: Simulation) {
    this.sim = sim
  }

  reset() {
    this.hintIn = Infinity
  }

  stock(seed: number) {
    const { night } = this.sim
    if (night < SACK.fromNight || !isBottleNight(night)) return
    this.rng = createRng(seed)
    this.hintIn = SACK.announceSeconds
    for (let i = 0; i < SACK.perNight; i++) this.hide()
  }

  hide(from?: Body) {
    const taken = [...this.sim.items.filter(({ kind }) => kind === 'sack'), ...(from ? [from] : [])]
    const spots = shuffled(this.rng, dumpsters)
    this.sim.lay('sack', spots.find((spot) => taken.every((other) => distance(other, spot) > SACK.apart)) ?? spots[0])
  }

  update(dt: number) {
    this.hintIn -= dt
    if (this.hintIn <= 0) {
      this.hintIn = Infinity
      this.sim.emit({ type: 'sack', act: 'hinted' })
    }
    this.clinkIn -= dt
    if (this.clinkIn > 0) return
    this.clinkIn = between(this.rng, SACK.clinkSeconds.least, SACK.clinkSeconds.most)
    if (![...this.sim.players.values()].some(({ body }) => isUnderground(body))) return
    for (const { kind, floor, x, z } of this.sim.items) if (kind === 'sack' && isUnderground({ floor, x, z })) this.sim.emit({ type: 'sack', act: 'clinked', floor, x, z })
  }
}
