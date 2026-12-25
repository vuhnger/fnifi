import { Pacing, type Threat, isAlone } from './pacing.ts'
import { type Rng, between, pick, shuffled } from '../common/rng.ts'
import { SCARE } from './rules.ts'
import type { Player, Simulation } from './simulation.ts'
import { stageScare } from './staging.ts'
import type { ScareKind } from './state.ts'

const hints: ScareKind[] = ['flicker', 'slam', 'whisper', 'bell', 'monitors', 'roll', 'steps', 'phone', 'locker']
const peaks: ScareKind[] = ['phantom', 'window', 'behind', 'ceiling']

export class Director {
  isQuiet = false
  private wait = 25
  private last: ScareKind | null = null
  private rushed = false
  private escalated = false
  private readonly pacing: Pacing
  private readonly sim: Simulation
  private readonly rng: Rng

  constructor(sim: Simulation, rng: Rng) {
    this.sim = sim
    this.rng = rng
    this.pacing = new Pacing(rng)
  }

  reset() {
    this.wait = 22
    this.last = null
    this.rushed = false
    this.escalated = false
    this.isQuiet = false
    this.pacing.reset()
  }

  update(dt: number) {
    const { state } = this.sim.monster
    const threat = this.findThreat()
    const isChasing = threat !== null && threat.hunted !== null
    this.pacing.update(dt, this.sim.standing(), threat)
    if (!this.escalated && !isChasing && state !== 'absent' && this.sim.quota > 0 && this.sim.deposited >= this.sim.quota * SCARE.escalateAt) return this.escalate()
    this.wait -= dt
    if (this.wait > 0) return
    this.isQuiet = !this.isQuiet && this.rng() < SCARE.lull.chance
    this.wait = between(this.rng, ...this.sim.rules.scareGap) * (this.escalated ? SCARE.escalatedGap : 1) * (this.isQuiet ? SCARE.lull.stretch : 1)
    if (isChasing) return
    const player = this.choosePlayer()
    if (player) this.scare(player)
  }

  private findThreat(): Threat | null {
    const { monster, surgeon, turns } = this.sim
    if (turns.isShared && surgeon.prey !== null) return { ...surgeon.body, hunted: surgeon.prey }
    return monster.state === 'absent' ? null : { ...monster.body, hunted: monster.state === 'chase' ? monster.target : null }
  }

  private escalate() {
    this.escalated = true
    this.isQuiet = false
    this.wait = this.sim.rules.scareGap[0]
    for (const player of this.sim.standing()) this.present('uproar', player)
  }

  private choosePlayer(): Player | undefined {
    const standing = this.sim.standing()
    const bodies = standing.map(({ body }) => body)
    const ready = standing.filter(({ id, status }) => status === 'active' && this.pacing.isReady(id))
    const weighted = ready.flatMap((player) => Array<Player>(isAlone(player.body, bodies) ? SCARE.aloneWeight : 1).fill(player))
    return weighted.length > 0 ? pick(this.rng, weighted) : undefined
  }

  private scare(player: Player) {
    const wantsPeak = this.pacing.wantsPeak(player.id)
    const isNew = (kind: ScareKind) => kind !== this.last
    const quiet = shuffled(this.rng, hints.filter(isNew))
    for (const kind of wantsPeak ? [...shuffled(this.rng, this.availablePeaks().filter(isNew)), ...quiet] : quiet) {
      if (!this.present(kind, player)) continue
      this.last = kind
      if (kind === 'rush') this.rushed = true
      return
    }
  }

  private present(kind: ScareKind, player: Player) {
    const place = stageScare(kind, player, this.sim, this.rng)
    if (!place) return false
    this.pacing.record(player.id, !hints.includes(kind))
    this.sim.emit({ type: 'scare', kind, player: player.id, ...place })
    return true
  }

  private availablePeaks(): ScareKind[] {
    if (this.sim.night < SCARE.facesFrom) return []
    return this.sim.rules.rush && !this.rushed ? [...peaks, 'rush', 'rush'] : peaks
  }
}
