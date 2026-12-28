import { between, type Rng, createRng, pick } from '../../../shared/common/rng.ts'
import type { GameEvent, MonsterView } from '../../../shared/game/state.ts'
import type { Form, StrangeForm } from '../../../shared/monster/forms.ts'
import type { AudioEngine } from '../engine/engine.ts'
import { spotAbove } from '../engine/places.ts'
import { ShotQueue } from '../engine/queue.ts'
import { remember, unheard } from '../engine/recent.ts'
import type { OneShotName } from '../engine/synth.ts'

type VoiceLine = Extract<GameEvent, { type: 'voice' }>['line']
export type Temper = 'roaming' | 'searching' | 'stalking' | 'hunting' | 'dragging'
type Call = readonly [name: OneShotName, rate: number]

const calls: Record<VoiceLine | Temper, { human: readonly Call[]; animal: readonly Call[] }> = {
  mutter: { human: [['mumble', 1], ['wrongHum', 1]], animal: [['wetClicks', 0.9]] },
  spot: { human: [['scream', 1], ['shriek', 0.9], ['bellow', 1], ['rage', 0.9], ['screech', 1], ['tornScream', 1]], animal: [['bleat', 1.1]] },
  lost: { human: [['mumble', 0.8], ['shriek', 0.75], ['bellow', 0.7], ['wail', 1]], animal: [['bleat', 0.72]] },
  hear: { human: [['cough', 1], ['inhaledSpeech', 1.1]], animal: [['wetClicks', 1.2]] },
  rage: { human: [['rage', 1], ['bellow', 0.9], ['shriek', 1], ['tornScream', 0.95]], animal: [['bleat', 0.85]] },
  steal: { human: [['mumble', 1.15]], animal: [['wetClicks', 1.05]] },
  roaming: { human: [['wrongHum', 1], ['mumble', 0.95], ['whisper', 0.75], ['teethGrind', 1], ['hello', 0.82], ['inhaledScream', 0.7]], animal: [['wetClicks', 0.85], ['bleat', 0.8]] },
  searching: { human: [['inhaledSpeech', 1], ['wrongHum', 1.12], ['whisper', 0.7], ['teethGrind', 1.1], ['hello', 0.9], ['chokedScream', 0.8]], animal: [['wetClicks', 1.1], ['bleat', 0.95]] },
  stalking: { human: [['inhaledSpeech', 0.85], ['teethGrind', 0.85]], animal: [['wetClicks', 0.75]] },
  hunting: { human: [['scream', 0.92], ['shriek', 1], ['bellow', 1.05], ['rage', 1.1], ['inhaledScream', 1.1], ['chokedScream', 1], ['screech', 1], ['tornScream', 1], ['wail', 1.1]], animal: [['bleat', 1.2], ['shriek', 0.8], ['bellow', 0.8], ['screech', 0.85], ['wail', 0.85], ['wetClicks', 1.4]] },
  dragging: { human: [['scream', 0.82], ['rage', 1.05], ['scream', 0.95], ['screech', 0.95], ['wail', 1]], animal: [['bleat', 0.9]] },
}

const formCalls: Record<StrangeForm, { calm: readonly Call[]; fierce: readonly Call[] }> = {
  spider: { calm: [['chitter', 1], ['stridulation', 0.9], ['giggle', 1.2]], fierce: [['spiderScream', 1], ['stridulation', 1.15], ['chitter', 1.2], ['screech', 1.15]] },
  giant: { calm: [['hollowMoan', 1], ['longBreath', 1], ['hello', 0.6]], fierce: [['giantScream', 1], ['hollowMoan', 1.3], ['wail', 0.8]] },
  dragger: { calm: [['whimper', 1], ['gurgle', 1], ['hello', 0.72]], fierce: [['draggerScream', 1], ['gurgle', 1.2], ['tornScream', 0.85]] },
}
const FORM_SHARE = 0.65
const fierce: ReadonlySet<VoiceLine | Temper> = new Set(['spot', 'rage', 'hunting', 'dragging'] as const)

const restSeconds: Record<Temper, readonly [number, number]> = { roaming: [40, 80], searching: [5, 10], stalking: [6, 12], hunting: [1.2, 2.6], dragging: [1.3, 2] }

const STRANGE_ROAMING_SECONDS = [14, 28] as const

const REMEMBERED_CALLS = 2
const MIMIC_CHANCE = 0.25

export function getTemper({ state, cling }: Pick<MonsterView, 'state' | 'cling'>): Temper | null {
  if (state === 'chase') return 'hunting'
  if (state === 'drag') return 'dragging'
  if (state === 'absent' || state === 'attack' || state === 'stunned' || state === 'retreat' || state === 'stalk' || state === 'bolt') return null
  if (cling > 0) return 'stalking'
  return state === 'investigate' || state === 'search' ? 'searching' : 'roaming'
}

export const animalShare = (night: number) => Math.min(0.75, 0.15 + night * 0.12)

export function chooseCall(rng: Rng, reason: VoiceLine | Temper, night: number, form: Form, recent: readonly OneShotName[] = []): Call {
  const { human, animal } = calls[reason]
  if (form !== 'man' && rng() < FORM_SHARE) return pick(rng, unheard(formCalls[form][fierce.has(reason) ? 'fierce' : 'calm'], recent))
  return pick(rng, unheard(rng() < animalShare(night) ? animal : human, recent))
}

export class Calls {
  private readonly rng: Rng
  private readonly shots: ShotQueue
  private temper: Temper | null = null
  private untilCall = 0
  private recent: readonly OneShotName[] = []
  private night = 1
  private monster: MonsterView | null = null
  private occluded = 0

  constructor(engine: Pick<AudioEngine, 'play'>, seed: number) {
    this.rng = createRng(seed)
    this.shots = new ShotQueue(engine)
  }

  update(dt: number, monster: MonsterView, night: number, occluded: number) {
    const hasChanged = monster.form !== this.monster?.form
    this.monster = monster
    this.night = night
    this.occluded = occluded
    this.shots.tick(dt)
    const temper = getTemper(monster)
    if (temper !== this.temper || hasChanged) {
      this.temper = temper
      this.rest()
    }
    if (!temper || (this.untilCall -= dt) > 0) return
    if ((temper === 'roaming' || temper === 'searching') && this.rng() < MIMIC_CHANCE) this.mimicPlayer()
    else this.say(temper)
    this.rest()
  }

  answer(line: VoiceLine) {
    this.say(line)
    this.rest()
  }

  private rest() {
    if (!this.temper || !this.monster) return
    const isStrange = this.monster.form !== 'man' && this.temper === 'roaming'
    this.untilCall = between(this.rng, ...(isStrange ? STRANGE_ROAMING_SECONDS : restSeconds[this.temper]))
  }

  private say(reason: VoiceLine | Temper) {
    const [name, rate] = chooseCall(this.rng, reason, this.night, this.monster?.form ?? 'man', this.recent)
    this.recent = remember(this.recent, name, REMEMBERED_CALLS)
    this.sound(name, 1.6, 1, rate)
  }

  private mimicPlayer() {
    if (this.rng() < 0.4) return this.sound('clink', 0.8, 0.8, 0.94)
    const steps = 4 + Math.floor(this.rng() * 3)
    for (let step = 0; step < steps; step++) this.sound('footstep', 0, 1.3, 0.97, step * 0.52)
  }

  private sound(name: OneShotName, height: number, gain: number, rate: number, wait = 0) {
    if (this.monster) this.shots.add(name, { ...spotAbove(this.monster, Math.max(this.monster.cling, 0) + height), gain, rate, occluded: this.occluded }, wait)
  }
}
