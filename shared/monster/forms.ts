import { type Rng, between, pick } from '../common/rng.ts'
import { nightOn } from '../game/nights.ts'
import type { MonsterState } from '../game/state.ts'

export const forms = ['man', 'spider', 'giant', 'dragger'] as const
export type Form = (typeof forms)[number]
export type StrangeForm = Exclude<Form, 'man'>

export const breeds = ['huntsman', 'cellar', 'tarantula', 'widow'] as const
export type Breed = (typeof breeds)[number]

type Gait = { climbs: boolean; scales: boolean; pace: number; reach: number; burst: readonly [number, number]; still: readonly [number, number] }
type Beat = { moving: boolean; left: number }

const steady: Gait = { climbs: true, scales: false, pace: 1, reach: 1, burst: [1, 1], still: [0, 0] }
export const gaits: Record<Form, Gait> = {
  man: steady,
  spider: { ...steady, climbs: false, scales: true, pace: 1.05, burst: [0.45, 0.9], still: [0.25, 0.6] },
  giant: { ...steady, climbs: false, pace: 0.88, reach: 1.45 },
  dragger: { ...steady, climbs: false, pace: 1.12, reach: 0.85, burst: [0.3, 0.45], still: [0.12, 0.22] },
}

const SHIFTING_STATES: readonly MonsterState[] = ['patrol', 'idle', 'search', 'retreat']
const KEEP_SECONDS: Record<'man' | 'other', [number, number]> = { man: [75, 115], other: [40, 65] }
export const ROAMING_HASTE = 1.3
const HUNTING_STILLNESS = 0.45

export class Shifter {
  form: Form = 'man'
  breed: Breed | null = null
  private left = 0
  private isKept = false
  private beat: Beat = { moving: true, left: 0 }
  private readonly rng: Rng

  constructor(rng: Rng) {
    this.rng = rng
    this.reset()
  }

  reset() {
    this.form = 'man'
    this.isKept = false
    this.left = between(this.rng, ...KEEP_SECONDS.man) / 2
    this.beat = { moving: true, left: 0 }
  }

  keep(form: Form | null) {
    this.isKept = form !== null
    if (form) this.become(form)
  }

  change(night: number) {
    this.become(pick(this.rng, nightOn(night).forms))
  }

  private become(form: Form) {
    this.form = form
    if (form === 'spider') this.breed = pick(this.rng, breeds.filter((breed) => breed !== this.breed))
    this.left = between(this.rng, ...KEEP_SECONDS[form === 'man' ? 'man' : 'other'])
    this.beat = { moving: true, left: 0 }
  }

  update(dt: number, night: number, state: MonsterState, isFinale: boolean, isUnseen: () => boolean) {
    if (this.isKept) return false
    this.left -= dt
    const others: Form[] = this.form !== 'man' ? ['man'] : isFinale ? [] : nightOn(night).forms.filter((form) => form !== 'man')
    if ((this.left > 0 && !isFinale) || others.length === 0 || !SHIFTING_STATES.includes(state) || !isUnseen()) return false
    this.become(pick(this.rng, others))
    return true
  }

  paceAfter(dt: number, isHunting: boolean) {
    const { burst, still } = gaits[this.form]
    const pace = gaits[this.form].pace * (isHunting || this.form === 'man' ? 1 : ROAMING_HASTE)
    if (still[1] === 0) return pace
    this.beat.left -= dt
    const calm = isHunting ? HUNTING_STILLNESS : 1
    if (this.beat.left <= 0) {
      const moving = !this.beat.moving
      this.beat = { moving, left: moving ? between(this.rng, ...burst) : between(this.rng, ...still) * calm }
    }
    if (!this.beat.moving) return 0
    const [moved, rested] = [burst[0] + burst[1], (still[0] + still[1]) * calm]
    return pace * (1 + rested / moved)
  }
}
