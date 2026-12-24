import type { Gesture, GestureView } from '../../../shared/monster/gestures.ts'
import type { MonsterView } from '../../../shared/game/state.ts'
import type { AudioEngine } from '../engine/engine.ts'
import { spotAbove } from '../engine/places.ts'
import type { OneShotName } from '../engine/synth.ts'

const HEAD_HEIGHT = 1.6
const sounds: Partial<Record<Gesture, { name: OneShotName; at: number }>> = {
  sniff: { name: 'sniff', at: 0 },
  laugh: { name: 'chuckle', at: 0.1 },
  chatter: { name: 'rattle', at: 0.1 },
  unhinge: { name: 'jointCrack', at: 2.7 },
  peer: { name: 'knuckles', at: 0.3 },
  droop: { name: 'jointCrack', at: 2.95 },
  shudder: { name: 'rattle', at: 0.25 },
  lookBehind: { name: 'knuckles', at: 0.6 },
}

export class GestureSounds {
  private readonly engine: Pick<AudioEngine, 'play'>
  private last = 0
  private gesture: Gesture | null = null

  constructor(engine: Pick<AudioEngine, 'play'>) {
    this.engine = engine
  }

  update(view: GestureView | null, monster: MonsterView, occluded: number) {
    const before = view && this.gesture === view.gesture && view.age >= this.last ? this.last : -1
    this.gesture = view?.gesture ?? null
    this.last = view?.age ?? 0
    const sound = view && sounds[view.gesture]
    if (sound && before < sound.at && view.age >= sound.at) this.engine.play(sound.name, { ...spotAbove(monster, Math.max(0, monster.cling) + HEAD_HEIGHT), occluded })
  }
}
