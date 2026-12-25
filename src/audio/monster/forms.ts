import type { StrangeForm } from '../../../shared/monster/forms.ts'
import { between, createRng, pick, type Rng } from '../../../shared/common/rng.ts'
import type { MonsterView } from '../../../shared/game/state.ts'
import type { AudioEngine } from '../engine/engine.ts'
import { spotAbove } from '../engine/places.ts'
import { remember, unheard } from '../engine/recent.ts'
import type { OneShotName } from '../engine/synth.ts'

type Noise = readonly [name: OneShotName, gain: number]
type Body = { moving: OneShotName; every: number; noises: readonly Noise[] }

const bodies: Record<StrangeForm, Body> = {
  spider: { moving: 'skitter', every: 0.55, noises: [['jointCrack', 0.8], ['nailTaps', 1], ['wetClicks', 0.7]] },
  giant: { moving: 'longStep', every: 0.95, noises: [['knuckles', 0.8], ['spineCreak', 1], ['teethGrind', 0.8]] },
  dragger: { moving: 'haul', every: 0.48, noises: [['rattle', 0.8], ['nailScrape', 0.9], ['tearing', 0.4]] },
}
const STARTING_SPEED = 0.25
const NOISE_SECONDS = [1.6, 4.5] as const
const MOVING_PACE = 0.5
const UNEVENNESS = 0.14
const REMEMBERED_NOISES = 1

export class FormSounds {
  private readonly engine: Pick<AudioEngine, 'play'>
  private readonly rng: Rng
  private untilStep = 0
  private untilNoise = 0
  private recent: readonly OneShotName[] = []

  constructor(engine: Pick<AudioEngine, 'play'>, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
  }

  update(dt: number, monster: MonsterView, occluded: number) {
    const isMoving = monster.speed > STARTING_SPEED
    this.untilStep -= dt
    this.untilNoise -= dt * (isMoving ? MOVING_PACE : 1)
    if (monster.form === 'man' || monster.state === 'absent') return
    const { moving, every, noises } = bodies[monster.form]
    const spot = { ...spotAbove(monster, Math.max(0.2, monster.cling)), occluded }
    if (isMoving && this.untilStep <= 0) {
      const pace = between(this.rng, 1 - UNEVENNESS, 1 + UNEVENNESS)
      this.untilStep = every * pace
      const isHunting = monster.state === 'chase'
      this.engine.play(moving, { ...spot, gain: isHunting ? 1.25 : 0.85, rate: (isHunting ? 1.15 : 0.9) / pace })
    }
    if (this.untilNoise > 0) return
    this.untilNoise = between(this.rng, ...NOISE_SECONDS)
    const [name, gain] = pick(this.rng, unheard(noises, this.recent))
    this.recent = remember(this.recent, name, REMEMBERED_NOISES)
    this.engine.play(name, { ...spot, gain, rate: between(this.rng, 0.88, 1.1) })
  }
}
