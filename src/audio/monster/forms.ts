import type { Form } from '../../../shared/monster/forms.ts'
import { between, createRng, type Rng } from '../../../shared/common/rng.ts'
import type { MonsterView } from '../../../shared/game/state.ts'
import type { AudioEngine } from '../engine/engine.ts'
import { spotAbove } from '../engine/places.ts'
import type { OneShotName } from '../engine/synth.ts'

type Voice = { moving: OneShotName; every: number; resting: OneShotName }

const voices: Record<Exclude<Form, 'man'>, Voice> = {
  spider: { moving: 'skitter', every: 0.55, resting: 'jointCrack' },
  giant: { moving: 'longStep', every: 0.95, resting: 'knuckles' },
  dragger: { moving: 'haul', every: 0.48, resting: 'rattle' },
}
const STARTING_SPEED = 0.25
const RESTING_SECONDS: [number, number] = [1.6, 4.5]

export class FormSounds {
  private readonly engine: Pick<AudioEngine, 'play'>
  private readonly rng: Rng
  private untilStep = 0
  private untilCrack = 0

  constructor(engine: Pick<AudioEngine, 'play'>, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
  }

  update(dt: number, monster: MonsterView, occluded: number) {
    this.untilStep -= dt
    this.untilCrack -= dt
    if (monster.form === 'man' || monster.state === 'absent') return
    const { moving, every, resting } = voices[monster.form]
    const spot = { ...spotAbove(monster, Math.max(0.2, monster.cling)), occluded }
    if (monster.speed > STARTING_SPEED) {
      if (this.untilStep > 0) return
      this.untilStep = every
      this.untilCrack = between(this.rng, ...RESTING_SECONDS)
      const isHunting = monster.state === 'chase'
      this.engine.play(moving, { ...spot, gain: isHunting ? 1.25 : 0.85, rate: isHunting ? 1.15 : 0.9 })
      return
    }
    if (this.untilCrack > 0) return
    this.untilCrack = between(this.rng, ...RESTING_SECONDS)
    this.engine.play(resting, { ...spot, gain: 0.8 })
  }
}
