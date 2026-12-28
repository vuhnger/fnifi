import { isTowerSpot } from '../../../shared/game/rules.ts'
import { FILAMENT_PRINTER, MACHINES, MICROWAVE, isMachineOn } from '../../../shared/map/building.ts'
import { CLIP_RATE } from '../../../shared/game/protocol.ts'
import { gestureAt } from '../../../shared/monster/gestures.ts'
import { type GameEvent, type PlayerView, type Snapshot, isPubClosed } from '../../../shared/game/state.ts'
import { Soundscape, type SoundscapeState } from '../../audio/map/ambience.ts'
import { AreaSounds } from '../../audio/map/areas.ts'
import { BikeSounds } from '../../audio/monster/bike.ts'
import { Bubbling } from '../../audio/map/bubbling.ts'
import { Calls } from '../../audio/monster/calls.ts'
import { AudioEngine, type SoundOptions } from '../../audio/engine/engine.ts'
import { FormSounds } from '../../audio/monster/forms.ts'
import { Flies } from '../../audio/map/flies.ts'
import { GestureSounds } from '../../audio/monster/gestures.ts'
import { Groans } from '../../audio/monster/groans.ts'
import { Illusions } from '../../audio/oddities/illusions.ts'
import { occlusionBetween, spotAbove as at } from '../../audio/engine/places.ts'
import { ProcessSounds } from '../../audio/monster/process.ts'
import { DroneSounds } from '../../audio/monster/drone.ts'
import { DjSounds } from '../../audio/objects/dj.ts'
import { MachineHum } from '../../audio/objects/machineHum.ts'
import { ShotQueue } from '../../audio/engine/queue.ts'
import { DepthSounds } from '../../audio/map/depths.ts'
import { FollowerSounds } from '../../audio/monster/follower.ts'
import { LecturerSounds } from '../../audio/monster/lecturer.ts'
import { SurgeonSounds } from '../../audio/monster/surgeon.ts'
import { PossessedSounds } from '../../audio/monster/possessed.ts'
import { GuardRobotSounds } from '../../audio/monster/guardRobot.ts'
import { CrowdSounds } from '../../audio/monster/crowd.ts'
import { ToddlerSounds } from '../../audio/monster/toddler.ts'
import { LectureSounds } from '../../audio/objectives/lecture.ts'
import { PubSounds } from '../../audio/objectives/pub.ts'
import { decodeClip } from '../../audio/player/clips.ts'
import { Crying } from '../../audio/oddities/crying.ts'
import { Weeping } from '../../audio/oddities/weeping.ts'
import { type DeathName, getDeath } from '../../render/monster/deaths/deaths.ts'
import type { OperationName } from '../../render/monster/deaths/operations.ts'
import type { Replica } from '../../../shared/map/replica.ts'
import type { Footfall } from '../../render/characters/motion.ts'
import { listCues, monsterStepGain } from './cues.ts'
import { type TimedSound, blastSounds, devouringSounds, deathSounds, drowningSounds, freezingSounds, gradingSounds, operationSounds } from './deaths.ts'
import { Haunts } from '../fear/haunts.ts'

const BLAST_HUSH_SECONDS = 2.5
const CLIP_SPEED = 0.94

export class Sounds {
  readonly engine: AudioEngine
  readonly haunts: Haunts
  private readonly shots: ShotQueue
  private readonly microwave: MachineHum
  private readonly printer: MachineHum
  private readonly machines: { machine: (typeof MACHINES)[number]; hum: MachineHum }[]
  private readonly dj: DjSounds
  private scape: Soundscape | null = null
  private illusions: Illusions | null = null
  private readonly bike: BikeSounds
  private readonly bubbling: Bubbling
  private readonly flies: Flies
  private readonly areas: AreaSounds
  private readonly gestures: GestureSounds
  private readonly groans: Groans
  private readonly drone: DroneSounds
  private readonly process: ProcessSounds
  private isVisiting = false
  private calls: Calls | null = null
  private surgeon: SurgeonSounds | null = null
  private follower: FollowerSounds | null = null
  private depths: DepthSounds | null = null
  private lecturer: LecturerSounds | null = null
  private guardRobot: GuardRobotSounds | null = null
  private possessed: PossessedSounds | null = null
  private crowd: CrowdSounds | null = null
  private toddler: ToddlerSounds | null = null
  private lecture: LectureSounds | null = null
  private pub: PubSounds | null = null
  private weeping: Weeping | null = null
  private crying: Crying | null = null
  private forms: FormSounds | null = null
  private monster: SoundOptions = {}
  private isCrawling = false
  private isStalking = false
  private wall = 0
  private surgeonWall = 0
  private ringing = 0

  constructor(volume: number) {
    this.engine = new AudioEngine(volume)
    this.haunts = new Haunts(this.engine)
    this.bike = new BikeSounds(this.engine)
    this.bubbling = new Bubbling(this.engine)
    this.flies = new Flies(this.engine)
    this.areas = new AreaSounds(this.engine)
    this.gestures = new GestureSounds(this.engine)
    this.groans = new Groans(this.engine)
    this.drone = new DroneSounds(this.engine)
    this.process = new ProcessSounds(this.engine)
    this.shots = new ShotQueue(this.engine)
    this.microwave = new MachineHum(this.engine, 'microwaveHum', MICROWAVE)
    this.printer = new MachineHum(this.engine, 'printing', FILAMENT_PRINTER)
    this.machines = MACHINES.filter(isTowerSpot).map((machine) => ({ machine, hum: new MachineHum(this.engine, 'fridges', machine) }))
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
    this.follower = new FollowerSounds(this.engine, seed)
    this.depths = new DepthSounds(this.engine, seed)
    this.lecturer = new LecturerSounds(this.engine, seed)
    this.guardRobot = new GuardRobotSounds(this.engine, seed)
    this.possessed = new PossessedSounds(this.engine, seed)
    this.crowd = new CrowdSounds(this.engine, seed)
    this.toddler = new ToddlerSounds(this.engine, seed)
    this.lecture = new LectureSounds(this.engine, seed)
    this.pub = new PubSounds(this.engine, seed)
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
    this.depths?.end()
    this.guardRobot?.end()
    this.microwave.end()
    this.printer.end()
    for (const { hum } of this.machines) hum.end()
    this.dj.end()
    this.drone.end()
    this.process.end()
    this.weeping?.end()
    this.crying?.end()
    this.toddler?.end()
    this.bike.end()
    this.scape = this.illusions = this.calls = this.surgeon = this.follower = this.depths = this.lecturer = this.guardRobot = this.possessed = this.crowd = this.toddler = this.lecture = this.pub = this.weeping = this.crying = this.forms = null
  }

  step({ monster, isSurgeon, speed, ...spot }: Footfall) {
    if (isSurgeon) this.engine.play('monsterStep', { ...spot, gain: monsterStepGain(speed), occluded: this.surgeonWall })
    else if (monster) this.engine.play(this.isCrawling ? 'crawl' : 'monsterStep', { ...spot, gain: monsterStepGain(speed, this.isStalking), occluded: this.wall })
    else this.engine.play('footstep', { ...spot, gain: speed > 3.4 ? 0.9 : 0.5 })
  }

  ownStep(crouched: boolean, sprinting: boolean, isWading: boolean) {
    if (isWading) this.engine.play('wetClicks', { gain: crouched ? 0.15 : 0.6, rate: 1.1 + Math.random() * 0.3 })
    this.engine.play('footstep', { gain: crouched ? 0.12 : sprinting ? 0.75 : 0.36, rate: 0.94 + Math.random() * 0.12 })
    this.illusions?.ownStep()
  }

  ownStroke(isHurried: boolean) {
    this.engine.play('wetClicks', { gain: isHurried ? 0.5 : 0.22, rate: 0.42 + Math.random() * 0.12 })
  }

  ownLanding() {
    this.engine.play('footstep', { gain: 1, rate: 0.78 })
  }

  update(dt: number, { monster, surgeon, follower, chill, lecturer, guardRobot, drone, possession, finale, objective, traps, microwave, printer, dive, elapsed, time, descent: { run }, players }: Snapshot, state: SoundscapeState & Pick<PlayerView, 'stench'> & { y: number; lungs: number; isDry: boolean; isHushed: boolean; isPossessed: boolean; replica: Replica | null }, occluded: number) {
    this.wall = occluded
    this.surgeonWall = surgeon ? occlusionBetween(state, surgeon) : 0
    this.isCrawling = monster.cling >= 0
    this.isStalking = monster.state === 'stalk'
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
    for (const { machine, hum } of this.machines) hum.update(state.powered && isMachineOn(state.night, machine) && Math.abs(machine.floor - state.floor) <= 1, state)
    this.dj.update(elapsed, state.powered && !isPubClosed(objective?.pub), state)
    this.surgeon?.update(dt, surgeon, traps, state)
    this.follower?.update(dt, { follower, chill }, state)
    this.depths?.update(dt, { ...state, dive })
    this.lecturer?.update(dt, lecturer, state)
    this.guardRobot?.update(dt, guardRobot, state)
    this.drone.update(drone, state)
    this.isVisiting = run !== null
    this.process.update(run, players, state, state.replica)
    this.possessed?.update(dt, possession, state, state.isPossessed)
    this.crowd?.update(dt, finale?.scene ?? null, state)
    this.toddler?.update(dt, finale?.scene ?? null, state)
    this.lecture?.update(dt, objective?.lecture ?? null, state)
    this.pub?.update(dt, objective, state)
    this.weeping?.update(dt, state, monster)
    this.crying?.update(dt, state, monster)
    this.forms?.update(dt, monster, occluded)
    this.gestures.update(gestureAt(time, monster), monster, occluded)
    this.bike.update(monster, occluded)
    this.ringing -= dt
  }

  operate(operation: OperationName) {
    this.perform(operationSounds[operation])
  }

  devour() {
    this.perform(devouringSounds)
  }

  freeze() {
    this.perform(freezingSounds)
  }

  drown() {
    this.perform(drowningSounds)
  }

  grade() {
    this.perform(gradingSounds)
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

  private perform(sounds: readonly TimedSound[]) {
    this.engine.hush(0)
    for (const [name, wait, gain, rate] of sounds) this.shots.add(name, { gain, rate }, wait)
  }

  clearShots() {
    this.shots.clear()
  }

  attack(death: DeathName) {
    const { before, scream } = deathSounds[death]
    const wait = getDeath(death).hit
    this.engine.hush(wait)
    if (before) this.engine.play(before, { gain: 0.7 })
    this.shots.add('stingerDrop', { gain: 1.1 }, wait)
    this.shots.add(scream, { gain: 1.1 }, wait)
  }

  hear(event: GameEvent, self: string) {
    if (event.type === 'mimic' && event.clip) return this.engine.playClip('shoutCome', decodeClip(event.clip), CLIP_RATE, { ...at(event, 1.6), rate: CLIP_SPEED })
    for (const cue of listCues(event, { self, monster: this.monster, isVisiting: this.isVisiting })) this.shots.add(...cue)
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
