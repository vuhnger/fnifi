import { between, type Rng, createRng } from '../../../shared/common/rng.ts'
import type { GameEvent, MonsterView } from '../../../shared/game/state.ts'
import type { AudioEngine } from '../engine/engine.ts'
import { spotAbove } from '../engine/places.ts'
import { ShotQueue } from '../engine/queue.ts'
import type { OneShotName } from '../engine/synth.ts'

type VoiceLine = Extract<GameEvent, { type: 'voice' }>['line']
export type Temper = 'roaming' | 'searching' | 'stalking' | 'hunting' | 'dragging'
type Call = readonly [name: OneShotName, rate: number]

const calls: Record<VoiceLine | Temper, { human: readonly Call[]; animal: readonly Call[] }> = {
  mutter: { human: [['mumble', 1], ['wrongHum', 1]], animal: [['wetClicks', 0.9]] },
  spot: { human: [['scream', 1], ['shriek', 0.9], ['bellow', 1], ['rage', 0.9]], animal: [['bleat', 1.1]] },
  lost: { human: [['mumble', 0.8], ['shriek', 0.75], ['bellow', 0.7]], animal: [['bleat', 0.72]] },
  hear: { human: [['cough', 1], ['inhaledSpeech', 1.1]], animal: [['wetClicks', 1.2]] },
  rage: { human: [['rage', 1], ['bellow', 0.9], ['shriek', 1]], animal: [['bleat', 0.85]] },
  steal: { human: [['mumble', 1.15]], animal: [['wetClicks', 1.05]] },
  roaming: { human: [['wrongHum', 1], ['mumble', 0.95], ['whisper', 0.75], ['inhaledScream', 0.7]], animal: [['wetClicks', 0.85], ['bleat', 0.8]] },
  searching: { human: [['inhaledSpeech', 1], ['wrongHum', 1.12], ['whisper', 0.7], ['chokedScream', 0.8]], animal: [['wetClicks', 1.1], ['bleat', 0.95]] },
  stalking: { human: [['inhaledSpeech', 0.85]], animal: [['wetClicks', 0.75]] },
  hunting: { human: [['scream', 0.92], ['shriek', 1], ['bellow', 1.05], ['rage', 1.1], ['inhaledScream', 1.1], ['chokedScream', 1]], animal: [['bleat', 1.2], ['shriek', 0.8], ['bellow', 0.8], ['wetClicks', 1.4]] },
  dragging: { human: [['scream', 0.82], ['rage', 1.05], ['scream', 0.95]], animal: [['bleat', 0.9]] },
}

const restSeconds: Record<Temper, readonly [number, number]> = { roaming: [40, 80], searching: [5, 10], stalking: [6, 12], hunting: [1.6, 3.4], dragging: [1.3, 2] }

const MIMIC_CHANCE = 0.25

export function temperOf({ state, cling }: Pick<MonsterView, 'state' | 'cling'>): Temper | null {
  if (state === 'chase') return 'hunting'
  if (state === 'drag') return 'dragging'
  if (state === 'absent' || state === 'attack' || state === 'stunned' || state === 'retreat') return null
  if (cling > 0) return 'stalking'
  return state === 'investigate' || state === 'search' ? 'searching' : 'roaming'
}

export const animalShare = (night: number) => Math.min(0.75, 0.15 + night * 0.12)

export function chooseCall(rng: Rng, reason: VoiceLine | Temper, night: number, previous?: OneShotName): Call {
  const { human, animal } = calls[reason]
  const wanted = rng() < animalShare(night) ? animal : human
  const fresh = wanted.filter(([name]) => name !== previous)
  const options = fresh.length > 0 ? fresh : wanted
  return options[Math.floor(rng() * options.length)]
}

export class Calls {
  private readonly rng: Rng
  private readonly shots: ShotQueue
  private temper: Temper | null = null
  private untilCall = 0
  private previous: OneShotName | undefined
  private night = 1
  private monster: MonsterView | null = null
  private occluded = 0

  constructor(engine: Pick<AudioEngine, 'play'>, seed: number) {
    this.rng = createRng(seed)
    this.shots = new ShotQueue(engine)
  }

  update(dt: number, monster: MonsterView, night: number, occluded: number) {
    this.monster = monster
    this.night = night
    this.occluded = occluded
    this.shots.tick(dt)
    const temper = temperOf(monster)
    if (temper !== this.temper) {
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
    if (this.temper) this.untilCall = between(this.rng, ...restSeconds[this.temper])
  }

  private say(reason: VoiceLine | Temper) {
    const [name, rate] = chooseCall(this.rng, reason, this.night, this.previous)
    this.previous = name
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
