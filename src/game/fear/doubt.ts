import { between, type Rng } from '../../../shared/common/rng.ts'
import type { PlayerView, Snapshot } from '../../../shared/game/state.ts'
import { ABSENT_DISTANCE, type Threat } from './threat.ts'

const FROM_NIGHT = 3
const NEAR = { enter: 18, leave: 24 }
const NUMB_CHANCE = 0.3
const ALARM = { rest: [50, 110], seconds: [7, 13], distance: [2, 5] } as const

export class Doubt {
  private readonly rng: Rng
  private isNear = false
  private isNumb = false
  private untilAlarm: number
  private alarm = { left: 0, distance: 0 }

  constructor(rng: Rng) {
    this.rng = rng
    this.untilAlarm = between(rng, ...ALARM.rest)
  }

  feel(dt: number, threat: Threat, { night, finale }: Pick<Snapshot, 'night' | 'finale'>, { status }: Pick<PlayerView, 'status'>): Threat {
    if (night < FROM_NIGHT || finale) return threat
    this.approach(threat)
    if (threat.isVisible || threat.isChasing || status === 'hidden') this.isNumb = false
    if (this.isNumb) return { ...threat, distance: ABSENT_DISTANCE }
    return this.isNear || !threat.isPresent ? threat : this.imagine(dt, threat)
  }

  private approach({ isPresent, distance }: Threat) {
    const wasNear = this.isNear
    this.isNear = isPresent && distance < (wasNear ? NEAR.leave : NEAR.enter)
    if (this.isNear === wasNear) return
    this.isNumb = this.isNear && this.rng() < NUMB_CHANCE
    this.alarm.left = 0
  }

  private imagine(dt: number, threat: Threat) {
    this.untilAlarm -= dt
    if (this.untilAlarm <= 0) {
      this.untilAlarm = between(this.rng, ...ALARM.rest)
      this.alarm = { left: between(this.rng, ...ALARM.seconds), distance: between(this.rng, ...ALARM.distance) }
    }
    this.alarm.left -= dt
    return this.alarm.left > 0 && !threat.isChasing && !threat.isSeen ? { ...threat, distance: this.alarm.distance } : threat
  }
}
