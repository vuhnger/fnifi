import { Charges } from './charges.ts'
import { distance, wrapAngle } from '../common/math.ts'
import { type Rng, createRng, shuffled } from '../common/rng.ts'
import { CAMERA } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { Body } from '../map/world.ts'

export const trickNames = ['empty', 'guest', 'crowd', 'near', 'turned', 'double'] as const
export type Trick = (typeof trickNames)[number]
export type SnapEvent = Body & { type: 'snap'; player: string; yaw: number; left: number; him: { yaw: number; distance: number; isSurgeon: boolean } | null; trick: Trick; line: number }

export class Cameras {
  private readonly sim: Simulation
  private rng: Rng = createRng(0)
  private deck: Trick[] = []
  private prints = 0
  private readonly film = new Charges('camera', CAMERA)

  constructor(sim: Simulation) {
    this.sim = sim
  }

  reset(seed: number) {
    this.rng = createRng(seed)
    this.deck = []
    this.prints = 0
    this.film.reset()
  }

  update(dt: number) {
    this.film.update(dt)
  }

  snap(player: Player, yaw: number) {
    const { sim } = this
    const left = this.film.spend(player)
    if (left === null) return
    const him = this.find(player.body, yaw)
    sim.emit({ type: 'snap', player: player.id, ...player.body, yaw, left, him, trick: this.draw(), line: this.prints++ })
    sim.noise(player.body, CAMERA.noise)
  }

  private find(body: Body, yaw: number): SnapEvent['him'] {
    const { monster, surgeon } = this.sim
    const seen = [monster, surgeon]
      .filter((threat) => threat.state !== 'absent' && threat.body.floor === body.floor)
      .map((threat) => ({ yaw: Math.atan2(threat.body.x - body.x, threat.body.z - body.z), distance: distance(threat.body, body), isSurgeon: threat === surgeon }))
      .filter((sight) => sight.distance <= CAMERA.range && Math.abs(wrapAngle(sight.yaw - yaw)) <= CAMERA.halfView)
    return seen.sort((a, b) => a.distance - b.distance)[0] ?? null
  }

  private draw() {
    if (this.deck.length === 0) this.deck = shuffled(this.rng, trickNames)
    return this.deck.pop()!
  }
}
