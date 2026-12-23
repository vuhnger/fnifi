import { MACHINE, doors } from '../../shared/building.ts'
import { BREAKER } from '../../shared/rules.ts'
import type { GameEvent, Snapshot } from '../../shared/state.ts'
import { Soundscape, type SoundscapeState } from '../audio/ambience.ts'
import { Calls } from '../audio/calls.ts'
import { AudioEngine, type LoopHandle, type SoundOptions } from '../audio/engine.ts'
import { Illusions } from '../audio/illusions.ts'
import { spotAbove as at } from '../audio/places.ts'
import { ShotQueue } from '../audio/queue.ts'
import { SurgeonSounds } from '../audio/surgeon.ts'
import type { Footfall } from '../render/actors.ts'
import { Haunts } from './haunts.ts'

export class Sounds {
  readonly engine: AudioEngine
  readonly haunts: Haunts
  private readonly shots: ShotQueue
  private scape: Soundscape | null = null
  private illusions: Illusions | null = null
  private calls: Calls | null = null
  private surgeon: SurgeonSounds | null = null
  private freewheel: LoopHandle | null = null
  private chain: LoopHandle | null = null
  private monster: SoundOptions = {}
  private isCrawling = false
  private wall = 0
  private ringing = 0

  constructor(volume: number) {
    this.engine = new AudioEngine(volume)
    this.haunts = new Haunts(this.engine)
    this.shots = new ShotQueue(this.engine)
  }

  begin(seed: number) {
    this.end()
    this.scape = new Soundscape(this.engine, seed)
    this.illusions = new Illusions(this.engine, seed)
    this.calls = new Calls(this.engine, seed)
    this.surgeon = new SurgeonSounds(this.engine, seed)
  }

  end() {
    this.scape?.dispose()
    this.haunts.end()
    this.shots.clear()
    this.surgeon?.end()
    this.freewheel?.stop(0.1)
    this.chain?.stop(0.1)
    this.scape = this.illusions = this.calls = this.surgeon = this.freewheel = this.chain = null
  }

  step({ monster, speed, ...spot }: Footfall) {
    if (monster) this.engine.play(this.isCrawling ? 'crawl' : 'monsterStep', { ...spot, gain: speed > 3 ? 1.2 : 0.8, occluded: this.wall })
    else this.engine.play('footstep', { ...spot, gain: speed > 3.4 ? 0.9 : 0.5 })
  }

  ownStep(crouched: boolean, sprinting: boolean) {
    this.engine.play('footstep', { gain: crouched ? 0.12 : sprinting ? 0.75 : 0.36, rate: 0.94 + Math.random() * 0.12 })
    this.illusions?.ownStep()
  }

  ownLanding() {
    this.engine.play('footstep', { gain: 1, rate: 0.78 })
  }

  update(dt: number, { monster, surgeon, traps }: Snapshot, state: SoundscapeState, occluded: number) {
    this.wall = occluded
    this.isCrawling = monster.cling >= 0
    this.monster = { ...at(monster, 1.6), occluded }
    this.scape?.update(dt, state)
    this.illusions?.update(dt, state, monster, occluded)
    this.calls?.update(dt, monster, state.night, occluded)
    this.surgeon?.update(dt, surgeon, traps, state)
    const { x, y, z } = at(monster, 0.4)
    if (monster.riding && monster.state !== 'absent') {
      this.freewheel ??= this.engine.loop('freewheel', { x, y, z, gain: 0 })
      this.chain ??= this.engine.loop('chain', { x, y, z, gain: 0 })
      const chasing = monster.state === 'chase'
      for (const [loop, level] of [[this.freewheel, chasing ? 0.35 : 0.9], [this.chain, chasing ? 1 : 0.4]] as const) {
        loop.move(x, y, z)
        loop.gain(Math.min(1, monster.speed / 2) * level, 0.2)
        loop.rate(0.75 + monster.speed / 9)
        loop.occlude(occluded)
      }
    } else if (this.freewheel) {
      this.freewheel.stop(0.4)
      this.chain?.stop(0.4)
      this.freewheel = this.chain = null
    }
    this.ringing -= dt
  }

  attack() {
    this.engine.play('stingerDrop', { gain: 1.1 })
    this.engine.play('scream', { gain: 1.1 })
  }

  hear(event: GameEvent, self: string) {
    const { engine } = this
    switch (event.type) {
      case 'arrival':
        return engine.play('bikeBell', { ...this.monster, gain: 0.9 })
      case 'door': {
        const door = doors[event.door]
        return engine.play(event.slam ? 'doorSlam' : 'doorCreak', { ...at(door), gain: event.slam ? 1 : 0.6 })
      }
      case 'locked':
        return event.player === self && engine.play('doorLocked', { gain: 0.8 })
      case 'pickup':
        if (event.player !== self) return
        engine.play(event.kind === 'note' ? 'crinkle' : 'pickup', { gain: 0.6 })
        return event.kind === 'bottle' && engine.play('clink', { gain: 0.4 })
      case 'full':
        return event.player === self && engine.play('clink', { gain: 0.6 })
      case 'deposit':
        engine.play('depositMotor', { ...at(MACHINE), gain: 0.8 })
        return engine.play('depositBeep', { ...at(MACHINE), gain: 0.5 })
      case 'quota':
        engine.play('receipt', at(MACHINE))
        return engine.play('liftDing', { gain: 0.35, rate: 0.7 })
      case 'smash':
        return engine.play('smash', at(event, 0.2))
      case 'voice':
        return this.calls?.answer(event.line)
      case 'chase':
        if (event.player === self) engine.play('stingerCluster', { gain: 0.9 })
        return this.ring()
      case 'locker':
        return engine.play(event.entered ? 'lockerClose' : 'lockerOpen', { gain: event.player === self ? 0.6 : 0.3 })
      case 'power':
        engine.play('breaker', at(BREAKER))
        return engine.play(event.on ? 'powerUp' : 'powerDown', { gain: 0.8 })
      case 'site':
        if (event.state === 'ring') return engine.play('phone', at(event))
        if (event.state === 'denied') return engine.play('doorLocked', at(event))
        return event.state !== 'released' && engine.play('depositBeep', { ...at(event), gain: 0.4, rate: event.state === 'done' ? 1.25 : 0.8 })
      case 'shutter':
        return engine.play('doorSlam', { ...at(event), rate: 0.7 })
      case 'objective':
        return engine.play(event.state === 'completed' ? 'receipt' : event.state === 'failed' ? 'stingerScrape' : 'pipeKnock', { gain: 0.5 })
      case 'warp':
        engine.play('pipeKnock', { ...at(event, 2.8), gain: 1.1, rate: 0.6 })
        return engine.play('powerDown', { ...at(event, 2.8), gain: 0.5, rate: 1.8 })
      case 'radio':
        engine.play('depositBeep', { gain: 0.5, rate: 0.5 })
        return engine.play('mumble', { gain: 0.5, rate: 1.3 })
      case 'oddity':
        return this.haunts.hear(event)
      case 'scare':
        return event.player === self && this.scare(event)
    }
  }

  private ring() {
    if (this.ringing > 0) return
    this.ringing = 6
    this.engine.play('bikeBell', this.monster)
  }

  private scare({ kind, ...spot }: Extract<GameEvent, { type: 'scare' }>) {
    const { engine } = this
    if (kind === 'phantom') engine.play('stingerDrop', { gain: 0.55 })
    else if (kind === 'rush') {
      engine.play('scream', { ...at(spot, 1.6), gain: 1.1 })
      engine.play('stingerCluster', { gain: 0.8 })
    } else if (kind === 'uproar') {
      engine.play('scream', { ...at(spot, 1.6), gain: 1.4, rate: 0.72, occluded: 0.4 })
      engine.play('stingerCluster', { gain: 0.7, rate: 0.8 })
    } else if (kind === 'behind') engine.play('inhaledSpeech', { ...at(spot, 1.6), gain: 0.6 })
    else if (kind === 'ceiling') engine.play('wetClicks', { ...at(spot, 2.8), gain: 0.8 })
    else if (kind === 'whisper') engine.play('whisper', { ...at(spot, 1.6), gain: 0.9 })
    else if (kind === 'bell') engine.play('bikeBell', { ...at(spot), occluded: 0.5 })
    else if (kind === 'monitors') engine.play('stingerScrape', { ...at(spot), gain: 0.4 })
    else if (kind === 'roll') engine.play('roll', at(spot, 0.05))
    else if (kind === 'phone') engine.play('phone', at(spot))
    else if (kind === 'locker') engine.play('lockerOpen', { ...at(spot), gain: 1.2, rate: 0.8 })
    else if (kind === 'flicker') engine.play('pipeKnock', { ...at(spot, 2.8), gain: 0.5 })
    else if (kind === 'steps') for (let i = 0; i < 7; i++) this.shots.add('monsterStep', { ...at({ ...spot, x: spot.x + i * 0.8 }, 0), occluded: 0.4 }, i * 0.62)
  }

  tick(dt: number) {
    this.haunts.tick(dt)
    this.shots.tick(dt)
  }
}
