import { FILAMENT_PRINTER, MICROWAVE } from '../../../shared/map/building.ts'
import { gestureAt } from '../../../shared/monster/gestures.ts'
import type { GameEvent, PlayerView, Snapshot } from '../../../shared/game/state.ts'
import { Soundscape, type SoundscapeState } from '../../audio/map/ambience.ts'
import { AreaSounds } from '../../audio/map/areas.ts'
import { Bubbling } from '../../audio/map/bubbling.ts'
import { Calls } from '../../audio/monster/calls.ts'
import { AudioEngine, type LoopHandle, type SoundOptions } from '../../audio/engine/engine.ts'
import { FormSounds } from '../../audio/monster/forms.ts'
import { Flies } from '../../audio/map/flies.ts'
import { GestureSounds } from '../../audio/monster/gestures.ts'
import { Groans } from '../../audio/monster/groans.ts'
import { Illusions } from '../../audio/oddities/illusions.ts'
import { occlusionBetween, spotAbove as at } from '../../audio/engine/places.ts'
import { DroneSounds } from '../../audio/monster/drone.ts'
import { DjSounds } from '../../audio/objects/dj.ts'
import { MachineHum } from '../../audio/objects/machineHum.ts'
import { ShotQueue } from '../../audio/engine/queue.ts'
import { InvigilatorSounds } from '../../audio/monster/invigilator.ts'
import { SurgeonSounds } from '../../audio/monster/surgeon.ts'
import { PossessedSounds } from '../../audio/monster/possessed.ts'
import { GuardRobotSounds } from '../../audio/monster/guardRobot.ts'
import { LectureSounds } from '../../audio/objectives/lecture.ts'
import { Crying } from '../../audio/oddities/crying.ts'
import { Weeping } from '../../audio/oddities/weeping.ts'
import { type DeathName, deathOf } from '../../render/monster/deaths/deaths.ts'
import type { OperationName } from '../../render/monster/deaths/operations.ts'
import type { Footfall } from '../../render/characters/motion.ts'
import { cuesFor } from './cues.ts'
import { blastSounds, deathSounds, hushingSounds, operationSounds } from './deaths.ts'
import { Haunts } from '../fear/haunts.ts'

const BLAST_HUSH_SECONDS = 2.5

export class Sounds {
  readonly engine: AudioEngine
  readonly haunts: Haunts
  private readonly shots: ShotQueue
  private readonly microwave: MachineHum
  private readonly printer: MachineHum
  private readonly dj: DjSounds
  private scape: Soundscape | null = null
  private illusions: Illusions | null = null
  private readonly bubbling: Bubbling
  private readonly flies: Flies
  private readonly areas: AreaSounds
  private readonly gestures: GestureSounds
  private readonly groans: Groans
  private readonly invigilator: InvigilatorSounds
  private readonly drone: DroneSounds
  private calls: Calls | null = null
  private surgeon: SurgeonSounds | null = null
  private guardRobot: GuardRobotSounds | null = null
  private possessed: PossessedSounds | null = null
  private lecture: LectureSounds | null = null
  private weeping: Weeping | null = null
  private crying: Crying | null = null
  private forms: FormSounds | null = null
  private freewheel: LoopHandle | null = null
  private chain: LoopHandle | null = null
  private monster: SoundOptions = {}
  private isCrawling = false
  private wall = 0
  private surgeonWall = 0
  private ringing = 0

  constructor(volume: number) {
    this.engine = new AudioEngine(volume)
    this.haunts = new Haunts(this.engine)
    this.bubbling = new Bubbling(this.engine)
    this.flies = new Flies(this.engine)
    this.areas = new AreaSounds(this.engine)
    this.gestures = new GestureSounds(this.engine)
    this.groans = new Groans(this.engine)
    this.invigilator = new InvigilatorSounds(this.engine)
    this.drone = new DroneSounds(this.engine)
    this.shots = new ShotQueue(this.engine)
    this.microwave = new MachineHum(this.engine, 'microwaveHum', MICROWAVE)
    this.printer = new MachineHum(this.engine, 'printing', FILAMENT_PRINTER)
    this.dj = new DjSounds(this.engine)
  }

  get throb() {
    return this.scape?.throb ?? 0
  }

  begin(seed: number) {
    this.end()
    this.scape = new Soundscape(this.engine, seed)
    this.illusions = new Illusions(this.engine, seed)
    this.calls = new Calls(this.engine, seed)
    this.surgeon = new SurgeonSounds(this.engine, seed)
    this.guardRobot = new GuardRobotSounds(this.engine, seed)
    this.possessed = new PossessedSounds(this.engine, seed)
    this.lecture = new LectureSounds(this.engine, seed)
    this.weeping = new Weeping(this.engine, seed)
    this.crying = new Crying(this.engine, seed)
    this.forms = new FormSounds(this.engine, seed)
  }

  end() {
    this.scape?.dispose()
    this.haunts.end()
    this.shots.clear()
    this.bubbling.end()
    this.flies.end()
    this.areas.end()
    this.surgeon?.end()
    this.guardRobot?.end()
    this.microwave.end()
    this.printer.end()
    this.dj.end()
    this.drone.end()
    this.weeping?.end()
    this.crying?.end()
    this.freewheel?.stop(0.1)
    this.chain?.stop(0.1)
    this.scape = this.illusions = this.calls = this.surgeon = this.guardRobot = this.possessed = this.lecture = this.weeping = this.crying = this.forms = this.freewheel = this.chain = null
  }

  step({ monster, isSurgeon, speed, ...spot }: Footfall) {
    if (isSurgeon) this.engine.play('monsterStep', { ...spot, gain: speed > 3 ? 1.2 : 0.8, occluded: this.surgeonWall })
    else if (monster) this.engine.play(this.isCrawling ? 'crawl' : 'monsterStep', { ...spot, gain: speed > 3 ? 1.2 : 0.8, occluded: this.wall })
    else this.engine.play('footstep', { ...spot, gain: speed > 3.4 ? 0.9 : 0.5 })
  }

  ownStep(crouched: boolean, sprinting: boolean) {
    this.engine.play('footstep', { gain: crouched ? 0.12 : sprinting ? 0.75 : 0.36, rate: 0.94 + Math.random() * 0.12 })
    this.illusions?.ownStep()
  }

  ownLanding() {
    this.engine.play('footstep', { gain: 1, rate: 0.78 })
  }

  update(dt: number, { monster, surgeon, invigilator, guardRobot, drone, possession, objective, traps, microwave, printer, elapsed, time }: Snapshot, state: SoundscapeState & Pick<PlayerView, 'stench'> & { isHushed: boolean; isPossessed: boolean }, occluded: number) {
    this.wall = occluded
    this.surgeonWall = surgeon ? occlusionBetween(state, surgeon) : 0
    this.isCrawling = monster.cling >= 0
    this.monster = { ...at(monster, 1.6), occluded }
    this.scape?.update(dt, state)
    this.illusions?.update(dt, state, monster, occluded)
    this.groans.update(state.night, elapsed)
    this.bubbling.update(state)
    this.flies.update(state, state.stench)
    this.areas.update(state, state.isHushed)
    this.calls?.update(dt, monster, state.night, occluded)
    this.microwave.update(microwave.stage === 'running' && state.powered, state)
    this.printer.update(printer.stage === 'printing', state)
    this.dj.update(elapsed, state.powered, state)
    this.surgeon?.update(dt, surgeon, traps, state)
    this.invigilator.update(invigilator, state)
    this.guardRobot?.update(dt, guardRobot, state)
    this.drone.update(drone, state)
    this.possessed?.update(dt, possession, state, state.isPossessed)
    this.lecture?.update(dt, objective?.lecture ?? null, state)
    this.weeping?.update(dt, state, monster)
    this.crying?.update(dt, state, monster)
    this.forms?.update(dt, monster, occluded)
    this.gestures.update(gestureAt(time, monster), monster, occluded)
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

  operate(operation: OperationName) {
    this.perform(operationSounds[operation])
  }

  shush() {
    this.perform(hushingSounds)
  }

  stagger() {
    this.perform(blastSounds)
  }

  seize() {
    this.engine.hush(0)
    this.shots.add('chokedScream', { gain: 1.2, rate: 0.7 }, 0)
    this.shots.add('stingerCluster', { gain: 1 }, 0)
    this.shots.add('jointCrack', { gain: 1, rate: 0.7 }, 0.9)
  }

  private perform(sounds: typeof hushingSounds) {
    this.engine.hush(0)
    for (const [name, wait, gain, rate] of sounds) this.shots.add(name, { gain, rate }, wait)
  }

  clearShots() {
    this.shots.clear()
  }

  attack(death: DeathName) {
    const { before, scream } = deathSounds[death]
    const wait = deathOf(death).hit
    this.engine.hush(wait)
    if (before) this.engine.play(before, { gain: 0.7 })
    this.shots.add('stingerDrop', { gain: 1.1 }, wait)
    this.shots.add(scream, { gain: 1.1 }, wait)
  }

  hear(event: GameEvent, self: string) {
    for (const cue of cuesFor(event, { self, monster: this.monster })) this.shots.add(...cue)
    if (event.type === 'chase') this.ring()
    else if (event.type === 'drone' && event.act === 'blast') this.engine.hush(BLAST_HUSH_SECONDS)
    else if (event.type === 'voice') this.calls?.answer(event.line)
    else if (event.type === 'oddity') this.haunts.hear(event)
  }

  private ring() {
    if (this.ringing > 0) return
    this.ringing = 6
    this.engine.play('bikeBell', this.monster)
  }

  tick(dt: number) {
    this.haunts.tick(dt)
    this.shots.tick(dt)
  }
}
