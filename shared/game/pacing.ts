import { clamp, distance } from '../common/math.ts'
import { type Rng, between } from '../common/rng.ts'
import { SCARE } from './rules.ts'
import type { Body } from '../map/world.ts'

export type Threat = Body & { hunted: string | null }

const createNerves = (rng: Rng) => ({ strain: 0, isResting: false, buildup: 0, needed: Math.round(between(rng, ...SCARE.buildup)) })
type Nerves = ReturnType<typeof createNerves>

const isWithin = (a: Body, b: Body, range: number) => a.floor === b.floor && distance(a, b) < range

export const isAlone = (body: Body, others: readonly Body[]) => others.every((other) => other === body || !isWithin(body, other, SCARE.company))

export class Pacing {
  private readonly nerves = new Map<string, Nerves>()
  private readonly rng: Rng

  constructor(rng: Rng) {
    this.rng = rng
  }

  reset() {
    this.nerves.clear()
  }

  private of(player: string) {
    const known = this.nerves.get(player)
    if (known) return known
    const created = createNerves(this.rng)
    this.nerves.set(player, created)
    return created
  }

  update(dt: number, players: readonly { id: string; body: Body }[], threat: Threat | null) {
    for (const { id, body } of players) {
      const nerves = this.of(id)
      const isHunted = threat?.hunted === id
      const isThreatened = threat !== null && isWithin(body, threat, SCARE.threatRange)
      const change = isHunted ? 1 / SCARE.huntSeconds : isThreatened ? 1 / SCARE.threatSeconds : -1 / SCARE.calmSeconds
      this.strain(nerves, change * dt)
    }
  }

  isReady(player: string) {
    return !this.of(player).isResting
  }

  wantsPeak(player: string) {
    const { buildup, needed } = this.of(player)
    return buildup >= needed
  }

  record(player: string, isPeak: boolean) {
    const nerves = this.of(player)
    if (isPeak) this.nerves.set(player, { ...createNerves(this.rng), strain: 1, isResting: true })
    else {
      nerves.buildup++
      this.strain(nerves, SCARE.hintStrain)
    }
  }

  private strain(nerves: Nerves, change: number) {
    nerves.strain = clamp(nerves.strain + change, 0, 1)
    if (nerves.strain >= 1) nerves.isResting = true
    else if (nerves.strain <= SCARE.calm) nerves.isResting = false
  }
}
