import { distance } from '../../../shared/common/math.ts'
import type { SurgeonState, SurgeonView, SurgeonWeapon, TrapKind, TrapView } from '../../../shared/game/state.ts'
import { between, createRng, type Rng } from '../../../shared/common/rng.ts'
import type { AudioEngine, LoopHandle } from '../engine/engine.ts'
import { type Listener, occlusionBetween, spotAbove } from '../engine/places.ts'
import type { OneShotName } from '../engine/synth.ts'

type Sound = readonly [name: OneShotName, gain: number, rate: number]

const STRIDE = 1.15
const HEAVY_STEP_SPEED = 3
const MOUTH_HEIGHT = 1.65
const HAND_HEIGHT = 1.1

export const trapSounds: Record<TrapKind, Record<TrapView['state'], readonly Sound[]>> = {
  snare: { armed: [['ratchet', 0.8, 1]], sprung: [['springSnap', 1.2, 1]], spent: [['ratchet', 0.5, 0.7]] },
  wire: { armed: [['wireTwang', 0.35, 1.5]], sprung: [['wireTwang', 1.2, 1], ['instruments', 0.8, 0.9]], spent: [['wireTwang', 0.6, 0.55]] },
  gas: { armed: [['ratchet', 0.5, 1.4]], sprung: [['gasHiss', 1.2, 1]], spent: [['gasHiss', 0.35, 0.6]] },
}

const stateSounds: Partial<Record<SurgeonState, readonly Sound[]>> = {
  hunt: [['instruments', 1, 1]],
  'set-trap': [['instruments', 0.6, 0.85]],
  stunned: [['clatter', 1.1, 1.2]],
  vanish: [['instruments', 0.4, 1.3]],
}

const weaponSounds: Record<SurgeonWeapon, Sound> = { knife: ['instruments', 1.2, 1.25], saw: ['sawStart', 1.2, 1], syringe: ['gasHiss', 0.7, 1.8] }

const breathGains: Partial<Record<SurgeonState, number>> = { stalk: 0.55, hunt: 0.9, charge: 1.2, attack: 1.2, 'set-trap': 0.7, stunned: 1.1, retreat: 0.6 }

const isSawing = ({ weapon, state }: Pick<SurgeonView, 'weapon' | 'state'>) => weapon === 'saw' && (state === 'hunt' || state === 'charge' || state === 'attack')

export class SurgeonSounds {
  private readonly engine: Pick<AudioEngine, 'play' | 'loop'>
  private readonly rng: Rng
  private readonly traps = new Map<number, TrapView['state']>()
  private hasTraps = false
  private previous: SurgeonView | null = null
  private walked = 0
  private untilTouch = 8
  private breath: LoopHandle | null = null
  private saw: LoopHandle | null = null

  constructor(engine: Pick<AudioEngine, 'play' | 'loop'>, seed: number) {
    this.engine = engine
    this.rng = createRng(seed)
  }

  update(dt: number, surgeon: SurgeonView | null, traps: readonly TrapView[], listener: Listener) {
    this.hearTraps(traps, listener)
    const present = surgeon && surgeon.state !== 'absent' ? surgeon : null
    const occluded = present ? occlusionBetween(listener, present) : 0
    if (present) {
      this.announce(present, occluded)
      this.walk(present, occluded)
      this.handleInstruments(dt, present, occluded)
    }
    this.breath = this.follow(this.breath, 'maskBreath', present, present ? (breathGains[present.state] ?? 0) : 0, occluded)
    this.saw = this.follow(this.saw, 'saw', present, present && isSawing(present) ? 1 : 0, occluded)
    this.previous = present
  }

  end() {
    this.breath?.stop(0.1)
    this.saw?.stop(0.1)
    this.breath = this.saw = null
  }

  private announce(surgeon: SurgeonView, occluded: number) {
    const { previous } = this
    if (previous?.state !== surgeon.state) {
      this.playAll(stateSounds[surgeon.state] ?? [], surgeon, occluded)
      if (surgeon.state === 'charge' || (surgeon.state === 'attack' && previous?.state !== 'charge')) this.playAll([weaponSounds[surgeon.weapon]], surgeon, occluded)
    } else if (previous.weapon !== surgeon.weapon) this.playAll([weaponSounds[surgeon.weapon]], surgeon, occluded)
  }

  private walk(surgeon: SurgeonView, occluded: number) {
    const { previous } = this
    if (!previous || previous.floor !== surgeon.floor) return
    this.walked += Math.min(STRIDE, distance(surgeon, previous))
    if (this.walked < STRIDE) return
    this.walked -= STRIDE
    this.engine.play('hardStep', { ...spotAbove(surgeon, 0), gain: surgeon.speed > HEAVY_STEP_SPEED ? 1.2 : 0.5, occluded })
  }

  private handleInstruments(dt: number, surgeon: SurgeonView, occluded: number) {
    if (surgeon.state !== 'stalk' || (this.untilTouch -= dt) > 0) return
    this.untilTouch = between(this.rng, 6, 15)
    this.playAll([['instruments', 0.7, between(this.rng, 0.85, 1.1)]], surgeon, occluded)
  }

  private hearTraps(traps: readonly TrapView[], listener: Listener) {
    for (const trap of traps) {
      const before = this.traps.get(trap.id)
      if (before === trap.state) continue
      this.traps.set(trap.id, trap.state)
      if (before || this.hasTraps) this.playAll(trapSounds[trap.kind][trap.state], trap, occlusionBetween(listener, trap), 0.3)
    }
    this.hasTraps = true
  }

  private playAll(sounds: readonly Sound[], place: Listener, occluded: number, height = HAND_HEIGHT) {
    for (const [name, gain, rate] of sounds) this.engine.play(name, { ...spotAbove(place, height), gain, rate, occluded })
  }

  private follow(loop: LoopHandle | null, name: 'maskBreath' | 'saw', surgeon: SurgeonView | null, gain: number, occluded: number) {
    if (!surgeon || gain === 0) {
      loop?.stop(0.4)
      return null
    }
    const { x, y, z } = spotAbove(surgeon, name === 'saw' ? HAND_HEIGHT : MOUTH_HEIGHT)
    const handle = loop ?? this.engine.loop(name, { x, y, z, gain: 0 })
    const effort = surgeon.speed / 12
    handle.move(x, y, z)
    handle.gain(gain, 0.2)
    handle.rate(name === 'saw' ? 0.95 + effort * 0.3 : 0.85 + effort)
    handle.occlude(occluded)
    return handle
  }
}
