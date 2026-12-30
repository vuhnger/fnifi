import * as THREE from 'three'
import { roomAt } from '../../shared/map/building.ts'
import { isFlooded } from '../../shared/game/conditions.ts'
import type { SnapEvent } from '../../shared/player/camera.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { TAU, bearing } from '../../shared/common/math.ts'
import { type Hall, findHall } from '../../shared/objectives/halls.ts'
import { prepareBuilding } from '../../shared/game/preparation.ts'
import { INPUT_RATE } from '../../shared/game/protocol.ts'
import { EYE_STANDING, MAX_PLAYERS, MAX_STEP, getPace, LOW_BATTERY, measureDrunkenness } from '../../shared/game/rules.ts'
import { type Correction, type EventOf, type PlayerView, type Snapshot, isUnharmed } from '../../shared/game/state.ts'
import { isInPond } from '../../shared/map/pond.ts'
import { isInReplica } from '../../shared/map/terminals.ts'
import { isInSpace } from '../../shared/map/universe.ts'
import { type Body, World } from '../../shared/map/world.ts'
import type { Shout } from '../../shared/player/shouts.ts'
import type { HauntEvent } from '../../shared/oddities/depths.ts'
import { getProgress } from '../../shared/oddities/distortion.ts'
import { swellAt } from '../audio/monster/groans.ts'
import { Microphone } from '../audio/player/microphone.ts'
import type { Assets } from '../render/engine/assets.ts'
import { beamLength, beamLengthInWater, exposureReach } from '../render/player/beam.ts'
import { type GraphicsChoice, View } from '../render/view.ts'
import { blackboard } from '../../shared/objectives/grades.ts'
import type { Hud } from '../ui/hud/hud.ts'
import { cueArrangement } from './cues/arrangementCues.ts'
import { showBackdrop, updateBackdrop } from './backdrop.ts'
import { type Cadence, isFrameDue } from './cadence.ts'
import { Actions } from './player/actions.ts'
import { Attack, attackSeconds } from './player/attack.ts'
import { Compass } from './player/compass.ts'
import { Controls } from './player/controls.ts'
import { type EventHandlers, handleEvent } from './cues/events.ts'
import { separation } from './player/guide.ts'
import { Intro, type Screen } from './intro/intro.ts'
import { Hallucination } from './fear/hallucination.ts'
import { Projection } from './objectives/projection.ts'
import { syncReplica } from './objectives/replicaSync.ts'
import { recordLevel } from './session/depth.ts'
import { Gaze } from './player/gaze.ts'
import { Head } from './player/head.ts'
import { Lookout } from './player/lookout.ts'
import { pinMark } from './player/marks.ts'
import { canRelay } from './session/relay.ts'
import type { Session } from './session/session.ts'
import { type Settings, saveSettings } from './session/settings.ts'
import { takeSnapshot } from './player/snapshot.ts'
import type { Sounds } from './cues/sounds.ts'
import { type Target, findTarget } from './player/targets.ts'
import { listFigures, findHolder, findNearest } from './player/figures.ts'
import { Doubt } from './fear/doubt.ts'
import { type Threat, easeTension, getOcclusion, senseCrowd, senseDrone, senseFollower, senseLecturer, sensePossessed, senseSurgeon, senseThreat, senseToddler, unease, uneaseInWater, pickWorst } from './fear/threat.ts'
import { Walker } from './player/walker.ts'
import { Worsening } from './fear/worsening.ts'

export type Curtain = 'lobby' | 'playing' | 'paused' | 'won' | 'lost' | 'ending' | 'disconnected'

type Moment = { film: Hall | null; dt: number; session: Session; snapshot: Snapshot; self: PlayerView; watched: PlayerView; isActive: boolean }

const SHIVER = { from: 0.5, rarity: 1.5, beam: 0.4 }
const SEATED_SECONDS = 1.1
const FLICKER_RANGE = 22
const CURTAIN_SECONDS = 1.2
const INTRO_SECONDS = 5
const PREPARATION_MS = 8
const FACE_HEIGHT = { host: 1.72, figure: 0.78, toddler: 2.8 }
const CAMERA_LAMP = { beam: 1, throw: 14, beat: 0 }
const TRANCE = { beam: 0.55, dread: 0.8, breathsPerSecond: 0.3 }

function prepareWithinTime(milliseconds: number) {
  const end = performance.now() + milliseconds
  while (performance.now() < end && !prepareBuilding()) continue
}

function filmedHall({ objective }: Snapshot) {
  const lecture = objective?.lecture
  return lecture?.stage === 'cut' ? (findHall(lecture.floor, lecture.room) ?? null) : null
}

const hand = new THREE.Vector3()
const facing = new THREE.Vector3()
const ears = new THREE.Vector3()
const BLACKOUTS: Partial<Record<HauntEvent['act'], number>> = { entered: 1, lid: 0.5, gone: 2.5, rose: 1.2, taken: 9 }

function ambienceAt(place: Body) {
  if (isInSpace(place)) return 'space'
  return isInPond(place) ? 'pond' : 'night'
}

export class Game {
  readonly view: View
  readonly controls: Controls
  private readonly actions: Actions
  private readonly attack: Attack
  private readonly lookout = new Lookout()
  private markedAt = 0
  private readonly compass = new Compass()
  session: Session | null = null
  private readonly microphone = new Microphone(() => this.session?.mute())
  private readonly sounds: Sounds
  private readonly hud: Hud
  private readonly settings: Settings
  private readonly onCurtain: (curtain: Curtain, snapshot: Snapshot | null) => void
  private world = new World()
  private walker = new Walker({ floor: 0, x: 0, z: 0 })
  private revision = -1
  private phase: Snapshot['phase'] | null = null
  private status: PlayerView['status'] = 'active'
  private taken: PlayerView['taken'] = null
  private isSeated = false
  private paused = false
  private sendIn = 0
  private flickerIn = 0
  private snap: SnapEvent | null = null
  private tension = 0
  private readonly doubt = new Doubt(Math.random)
  private time = 0
  private last = 0
  private curtain = 0
  private intro: Intro | null = null
  private finishIntro = () => {}
  private night = 0
  private readonly head = new Head()
  private readonly gaze = new Gaze()
  private readonly hallucination: Hallucination
  private readonly projection: Projection
  private readonly worsening: Worsening
  private readonly reactions: EventHandlers<Snapshot> = {
    door: ({ door, open, slam }) => this.view.building.doors.swing(door, open, slam),
    power: ({ on }) => this.setPower(on),
    warp: ({ floor, x, z }) => this.disturbLamps(floor, x, z, 1.4),
    stalker: ({ floor, x, z }) => this.disturbLamps(floor, x, z, 1.4),
    lecturer: ({ act, floor, x, z }) => {
      if (act === 'write' || act === 'leave') this.disturbLamps(floor, x, z, 1.8)
    },
    grades: ({ act }) => {
      if (act === 'restamp' || act === 'called') this.disturbLamps(blackboard.floor, blackboard.x, blackboard.z, 1.1)
    },
    radio: ({ digits }) => (this.actions.aired = digits),
    throw: (event) => {
      this.view.scares.throw(event)
      this.hallucination.watchThrow(event)
    },
    smash: (event) => this.view.scares.smash(event),
    deposit: (event) => this.feedMachine(event),
    ticket: (event) => this.feedMachine(event),
    scare: (event) => {
      if (event.player === this.session?.id) this.view.scares.play(event, this.view.stage.camera)
    },
    haunt: ({ act, player, floor, x, z }) => {
      const seconds = BLACKOUTS[act]
      if (seconds && player === this.session?.id) this.disturbLamps(floor, x, z, seconds)
    },
    seated: ({ player }, { players }) => {
      const self = players.find(({ id }) => id === player)
      if (self && player === this.session?.id) this.disturbLamps(self.floor, self.x, self.z, SEATED_SECONDS)
    },
    shout: ({ player, call }) => {
      this.view.actors.shout(player, call)
      if (player === this.session?.id) void this.recordShout(call)
    },
    lookalike: ({ act, player }) => {
      const figure = act === 'lunged' && player === this.session?.id && this.view.actors.releaseLookalike()
      if (figure) this.view.scares.lunge(figure, this.view.stage.camera.position)
    },
    touch: (event) => this.view.touches.play(event),
    mishap: (event) => this.view.mishaps.play(event),
    shine: ({ marks }) => this.view.trail.play(marks),
    drone: (event, snapshot) => {
      if (event.act !== 'blast') return
      const self = snapshot.players.find(({ id }) => id === this.session?.id)
      if (self) this.head.feelBlast(separation(event, this.lookout.watch(snapshot, self)))
      this.view.actors.drone.burst(event)
      this.view.scares.smash({ ...event, kind: 'bottle' })
      this.disturbLamps(event.floor, event.x, event.z, 2.5)
    },
    snap: (event) => void (event.player === this.session?.id && (this.snap = event)),
    caught: ({ player, by }, snapshot) => {
      const self = snapshot.players.find(({ id }) => id === player)
      if (this.curtain > 0) this.curtain = attackSeconds(snapshot, by)
      if (self && player === this.session?.id) this.attack.start(snapshot, self, this.world, by)
    },
  }

  constructor(host: HTMLElement, assets: Assets, frameCap: number, sounds: Sounds, hud: Hud, settings: Settings, onCurtain: (curtain: Curtain, snapshot: Snapshot | null) => void) {
    this.sounds = sounds
    this.hud = hud
    this.settings = settings
    this.onCurtain = onCurtain
    this.controls = new Controls(host, settings)
    this.actions = new Actions(this.controls, hud, this.lookout, () => this.pause(true))
    this.view = new View(host, assets, settings, frameCap, (footfall) => sounds.step(footfall))
    this.attack = new Attack(this.view, sounds, settings)
    this.hallucination = new Hallucination(this.view, sounds, (...spot) => this.disturbLamps(...spot))
    this.projection = new Projection(this.view)
    this.worsening = new Worsening(hud, this.view.building)
    showBackdrop(this.view)
  }

  run() {
    this.last = performance.now()
    const loop = (now: number) => {
      requestAnimationFrame(loop)
      const { cadence } = this
      if (!isFrameDue(cadence, now - this.last)) return
      const elapsed = Math.max(0, now - this.last) / 1000
      this.last = now
      if (typeof cadence === 'number') this.view.pace(elapsed)
      if (cadence === 'menu') prepareWithinTime(PREPARATION_MS)
      this.frame(Math.min(elapsed, MAX_STEP))
    }
    requestAnimationFrame(loop)
  }

  private get isFrozen() {
    return this.paused && this.session?.code === null
  }

  private get cadence(): Cadence {
    const isWatched = this.intro !== null || (this.phase === 'playing' ? !this.paused : this.curtain > 0)
    if (isWatched) return this.settings.frames
    if (this.view.isRetuning) return 60
    return this.isFrozen ? 'frozen' : 'menu'
  }

  async begin(session: Session) {
    this.session?.leave()
    this.session = session
    this.revision = -1
    this.phase = null
    this.paused = false
    this.view.seat(session.code === null ? 0 : MAX_PLAYERS - 1)
    await this.view.warm()
    this.sounds.begin(Math.floor(Math.random() * 1e9))
    if (session.code !== null && this.settings.voice) void this.microphone.open()
    else session.mute()
  }

  get voice() {
    return this.microphone.state
  }

  async lendVoice(isLent: boolean) {
    this.settings.voice = isLent
    saveSettings(this.settings)
    if (isLent) return this.microphone.open()
    this.microphone.close()
    this.session?.mute()
  }

  private async recordShout(call: Shout) {
    const { session } = this
    const clip = await this.microphone.record()
    if (clip) session?.sendClip(call, clip)
  }

  showIntro(screen: Screen) {
    this.intro = new Intro(this.view, this.sounds.engine, this.world, screen, this.settings.calm)
    return new Promise<void>((resolve) => (this.finishIntro = resolve))
  }

  endIntro() {
    if (!this.intro) return
    this.intro.end()
    this.intro = null
    this.revision = -1
    this.finishIntro()
  }

  private playIntro(dt: number) {
    const { intro, session } = this
    if (!intro) return false
    session?.update(dt)
    const isInterrupted = session !== null && (session.closed || session.snapshot.phase !== 'lobby')
    if (isInterrupted || !intro.update(dt)) this.endIntro()
    return !isInterrupted
  }

  quit() {
    this.endIntro()
    this.microphone.close()
    this.session?.leave()
    this.session = null
    this.phase = null
    this.paused = false
    this.controls.enable(false)
    this.sounds.end()
    this.hud.show(false)
    this.view.scares.clear()
    this.view.tint('plain')
    this.gaze.release()
    this.view.stage.focus = 0
    this.view.footage.aim(this.view.stage.camera, null)
    showBackdrop(this.view)
  }

  pause(on: boolean) {
    if (!this.session || this.phase !== 'playing' || this.paused === on) return
    this.paused = on
    this.controls.enable(!on)
    this.hud.pause(on)
    this.onCurtain(on ? 'paused' : 'playing', this.session.snapshot)
  }

  retune(choice: GraphicsChoice) {
    this.view.choose(choice)
  }

  frame(dt: number) {
    const { session, view } = this
    this.time += dt
    if (this.playIntro(dt)) return
    if (!session) return updateBackdrop(view, dt, this.time)
    if (session.closed) {
      this.quit()
      return this.onCurtain('disconnected', null)
    }
    if (!this.isFrozen) session.update(dt)
    const { snapshot } = session
    const self = snapshot.players.find((player) => player.id === session.id)
    if (snapshot.phase !== this.phase || (snapshot.phase === 'playing' && snapshot.night !== this.night)) this.enter(snapshot, self)
    this.absorb(session)
    this.visit(snapshot, self)
    for (const event of session.drain()) {
      this.sounds.hear(event, session.id)
      this.hud.hear(event, session.id, snapshot)
      handleEvent(this.reactions, event, snapshot)
    }
    const correction = session.correction()
    if (correction && !this.taken) this.relocate(correction, self)
    if (this.curtain > 0 && (this.curtain -= dt) <= 0) this.onCurtain(snapshot.phase as Curtain, snapshot)
    if (this.isFrozen) return view.render(0)
    if (self) this.play({ film: filmedHall(snapshot), dt, session, snapshot, self, watched: this.lookout.watch(snapshot, self), isActive: snapshot.phase === 'playing' && self.status === 'active' && !self.taken && !session.isReconnecting })
    this.sounds.tick(dt)
  }

  private relocate(correction: Correction, self: PlayerView | undefined) {
    if (self?.held && isInPond(self)) return
    const isElsewhere = correction.body.floor !== this.walker.body.floor
    this.walker.correct(correction, this.world)
    if (isElsewhere) this.compass.refresh()
  }

  private enter(snapshot: Snapshot, self: PlayerView | undefined) {
    const from = this.phase
    this.phase = snapshot.phase
    this.curtain = 0
    if (snapshot.phase === 'playing') return this.startNight(snapshot, self)
    this.controls.enable(false)
    this.hud.show(false)
    if (from === null || snapshot.phase === 'lobby') return this.onCurtain(snapshot.phase, snapshot)
    this.curtain = snapshot.phase === 'lost' && snapshot.loss === 'caught' ? attackSeconds(snapshot) : CURTAIN_SECONDS
  }

  private startNight(snapshot: Snapshot, self: PlayerView | undefined) {
    const { scares, building } = this.view
    scares.clear()
    this.hallucination.reset()
    this.night = snapshot.night
    this.attack.reset()
    this.actions.reset()
    this.lookout.reset()
    this.markedAt = 0
    this.status = 'active'
    this.taken = null
    this.isSeated = false
    this.paused = false
    if (self) {
      this.walker = new Walker(self)
      this.walker.yaw = self.yaw
    }
    this.view.touches.clear()
    this.view.mishaps.clear()
    this.view.trail.clear()
    building.isCalm = this.view.actors.drone.isCalm = this.settings.calm
    const progress = getProgress(snapshot.night, snapshot.elapsed)
    building.setNight(snapshot.night)
    building.worsen(progress)
    this.worsening.reset(progress)
    building.arrange(snapshot.night, snapshot.players.length, snapshot.variant)
    building.water.root.visible = snapshot.condition === 'flood'
    this.setPower(snapshot.powered)
    this.controls.enable(true)
    this.hud.show(true)
    if (snapshot.elapsed < INTRO_SECONDS) this.hud.night(snapshot)
    this.onCurtain('playing', snapshot)
  }

  private setPower(isOn: boolean) {
    const { lamps, landmarks, breaker } = this.view.building
    lamps.setPower(isOn)
    landmarks.setPower(isOn)
    breaker.set(isOn)
    this.view.touches.setPower(isOn)
  }

  private feedMachine({ kind, machine }: EventOf<'deposit' | 'ticket'>) {
    const { scares, building, stage: { camera } } = this.view
    scares.feed(kind, building.machines.mouths[machine], hand.copy(camera.position).setY(camera.position.y - 0.4))
  }

  private disturbLamps(floor: PlayerView['floor'], x: number, z: number, seconds: number) {
    if (!this.settings.calm) this.view.building.lamps.disturb(floor, x, z, seconds)
  }

  private absorb({ world }: Session) {
    if (world.revision === this.revision) return
    this.revision = world.revision
    this.world.sync(world)
    this.view.building.openPassages(world.doors)
    this.view.items.sync(world.items)
  }

  private visit({ descent: { run } }: Snapshot, self: PlayerView | undefined) {
    syncReplica(this.world, run)
    if (run && self && isInReplica(self)) recordLevel(run.level)
  }

  private play(moment: Moment) {
    const { dt, snapshot, self, watched, film } = moment
    const { camera } = this.view.stage
    this.applyStatus(self)
    this.applyTaking(self)
    this.applySeat(self)
    this.move(moment)
    this.hallucination.update(dt, { ...moment, isActive: moment.isActive && !film, walker: this.walker, world: this.world })
    const perceived = { ...moment, snapshot: this.hallucination.picture(snapshot, self.id) }
    this.head.vertigo = this.hallucination.vertigo
    if (!this.attack.isOn) this.head.follow(dt, camera, this.walker, self, watched, this.settings.calm)
    else if (this.attack.isSeized) this.faceSeizer(moment)
    ears.copy(camera.position)
    this.stare(moment)
    this.view.footage.aim(camera, film)
    const target = this.findTarget(moment)
    this.updateCompass(moment)
    if (snapshot.phase === 'playing') this.actions.obey({ ...moment, target, walker: this.walker, isAttacked: this.attack.isOn, isPaused: this.paused })
    this.report(moment)
    this.hearMarks(snapshot)
    const threat = senseThreat(snapshot, self.id, watched.floor, camera.position, camera.getWorldDirection(facing), this.world)
    const surgeon = senseSurgeon(snapshot, self.id, watched.floor, camera.position, facing, this.world)
    const follower = senseFollower(snapshot, watched.floor, camera.position, facing, this.world)
    const friend = sensePossessed(snapshot, self.id, watched.floor, camera.position, facing, this.world)
    const drone = senseDrone(perceived.snapshot, self.id, watched.floor, camera.position, facing, this.world)
    const lecturer = senseLecturer(snapshot, self.id, watched.floor, camera.position, facing, this.world)
    const imagined = this.hallucination.sense(self.id, watched.floor, camera.position, facing, this.world)
    const crowd = senseCrowd(snapshot.finale, watched.floor, camera.position, facing, this.world)
    const toddler = senseToddler(snapshot.finale, self.id, watched.floor, camera.position, facing, this.world)
    const worst = [surgeon, follower, friend, drone, crowd, toddler, lecturer, imagined].reduce<Threat>((most, other) => pickWorst(most, other), threat)
    const felt = this.doubt.feel(dt, worst, snapshot, self)
    this.tension = Math.max(easeTension(this.tension, felt, dt), unease(snapshot.depths), uneaseInWater(snapshot.dive, watched))
    this.flicker(moment, felt)
    this.draw(perceived, { ...threat, isChasing: worst.isChasing })
    this.listen(perceived, { ...threat, isChasing: worst.isChasing })
    if (!this.paused) this.updateHud(moment, target)
  }

  private faceSeizer({ dt, snapshot: { possession, finale }, self }: Moment) {
    const { camera } = this.view.stage
    const [figure, holder] = [findNearest(self, listFigures(finale)), findHolder({ finale })]
    if (possession) this.head.face(dt, camera, possession, FACE_HEIGHT.host)
    else if (holder) this.head.face(dt, camera, holder, FACE_HEIGHT.toddler)
    else if (figure) this.head.face(dt, camera, figure, FACE_HEIGHT.figure)
  }

  private applyStatus(self: PlayerView) {
    const { walker } = this
    if (self.status === this.status) return
    const locker = self.locker === null ? null : lockers[self.locker]
    if (this.status === 'hidden' || this.status === 'downed' || this.status === 'dead') walker.place(self, locker?.yaw ?? walker.yaw)
    if (self.status === 'hidden' && locker) {
      walker.place(self, locker.yaw)
      walker.pitch = 0
    }
    if (self.status === 'active' && this.attack.isOn) this.attack.end()
    this.status = self.status
    this.view.stage.snap()
  }

  private applyTaking(self: PlayerView) {
    if (self.taken === this.taken) return
    if (self.taken !== 'dragged') {
      this.walker.place(self, self.yaw)
      this.walker.pitch = 0
      this.view.stage.snap()
    }
    this.taken = self.taken
  }

  private applySeat(self: PlayerView) {
    const isSeated = self.seat !== null
    if (isSeated === this.isSeated) return
    this.isSeated = isSeated
    this.walker.place(self, self.seat ?? this.walker.yaw)
    this.walker.pitch = 0
  }

  private beTaken(dt: number, self: PlayerView, snapshot: Snapshot) {
    const { walker } = this
    if (self.taken === 'dragged') walker.beHauled(dt, self, snapshot.monster)
    if (self.taken === 'possessed') walker.beMoved(dt, self, self.yaw, 0)
    if (self.taken === 'lifted') walker.beMoved(dt, self, bearing(self, findHolder(snapshot) ?? self), 0)
  }

  private move({ dt, self, snapshot, isActive }: Moment) {
    const { walker, controls, sounds } = this
    const { x: turn, y: tilt } = controls.look()
    if (this.attack.isOn) return this.attack.update(dt, self)
    if (self.taken) return this.beTaken(dt, self, snapshot)
    if (this.paused) return
    if (snapshot.lookout) return this.lookout.aim(turn, tilt)
    walker.look(turn, tilt)
    if (self.status === 'downed') return walker.beMoved(dt, self, walker.yaw, walker.pitch)
    const { guardRobot, monster } = snapshot
    if (guardRobot?.state === 'seize' && guardRobot.target === self.id && monster.target !== self.id) walker.face(dt, guardRobot)
    if (!isActive || this.isSeated) return
    if (isInPond(walker.body)) return this.swim(dt, self, snapshot)
    walker.tipsy = this.drunkenness(self)
    walker.isSkiing = self.emote?.emote === 'ski'
    const intent = controls.intent()
    if (walker.step(dt, { ...intent, sprint: intent.sprint && !self.laden, crouch: intent.crouch || self.emote?.emote === 'row' }, this.world, getPace(self))) sounds.ownStep(walker.crouched, walker.sprinting, isFlooded(snapshot.condition, walker.body))
    if (walker.hasLanded) sounds.ownLanding()
  }

  private swim(dt: number, self: PlayerView, { dive }: Snapshot) {
    const { walker, controls, sounds, world } = this
    if (self.held && isInPond(self)) return walker.beTowed(dt, self)
    walker.pull = dive?.pull ?? 0
    if (walker.step(dt, controls.intent(), world, getPace(self))) sounds.ownStroke(walker.sprinting)
  }

  private findTarget({ session, snapshot, self, isActive }: Moment) {
    if (!(isActive || self.taken === 'lifted') || this.paused || this.isSeated) return null
    const { body, yaw, pitch } = this.walker
    return findTarget({ ...body, eye: this.view.stage.camera.position.y, yaw, pitch }, {
      world: this.world, items: session.world.items, players: snapshot.players, self, night: snapshot.night, quota: snapshot.quota, deposited: snapshot.deposited, prize: snapshot.prize, powered: snapshot.powered || snapshot.finale !== null, exitOpen: snapshot.exitOpen, microwave: snapshot.microwave, printer: snapshot.printer, lift: snapshot.lift, traps: snapshot.traps, objective: snapshot.objective, universe: snapshot.universe, descent: snapshot.descent, finale: snapshot.finale, bike: snapshot.bike, monster: snapshot.monster, dive: snapshot.dive, answering: this.view.touches.answering,
    })
  }

  private updateCompass({ dt, session, snapshot, self, isActive }: Moment) {
    this.compass.update(dt, isActive, { body: this.walker.body, height: this.walker.height, world: this.world, self, items: session.world.items, imagine: () => this.hallucination.fool(snapshot) })
  }

  private report({ dt, session, self, watched, isActive }: Moment) {
    this.sendIn -= dt
    if (this.sendIn > 0) return
    this.sendIn = 1 / INPUT_RATE
    const { body, yaw, pitch, crouched, height } = this.walker
    const { floor, x, z } = isActive ? body : self
    const { stage, scares, actors, phantom, pond } = this.view
    const { camera } = stage
    const reach = isInPond(watched) ? beamLengthInWater(camera.position, camera.getWorldDirection(facing)) : beamLength(this.world, watched.floor, camera.position, yaw, pitch)
    stage.throw = exposureReach(reach, Math.min(scares.distanceAhead(camera), actors.distanceAhead(camera), phantom.body.distanceAhead(camera), pond.distanceAhead(camera)))
    session.input({ floor, x, z, yaw, pitch, crouched, height, light: this.actions.light })
  }

  private flicker({ dt, snapshot, watched }: Moment, { place, distance, isPresent }: Threat) {
    const { night, powered } = snapshot
    this.flickerIn -= dt
    if (this.flickerIn > 0 || night < 2 || !powered || !isPresent || place.floor !== watched.floor || distance > FLICKER_RANGE) return
    this.flickerIn = 1.6 + Math.random() * 3
    this.disturbLamps(place.floor, place.x, place.z, 0.25 + Math.random() * 0.4)
  }

  private beamStrength({ self, isActive, snapshot: { chill } }: Moment) {
    if (!(isActive || self.taken) || !self.light || self.battery <= 0) return 0
    const isFailing = self.battery < LOW_BATTERY && Math.sin(this.time * 31) + Math.sin(this.time * 7.3) > 1.1
    if (isFailing) return 0.12
    const isShivering = chill >= SHIVER.from && !this.settings.calm && Math.sin(this.time * 27) + Math.sin(this.time * 5.7) > SHIVER.rarity
    return isShivering ? SHIVER.beam : 1
  }

  private draw(moment: Moment, { isSeen, isChasing }: Threat) {
    const { dt, session, snapshot, self, watched, film } = moment
    const { stage, building, items, sites, actors, scares, oddities, mourners, echoes, traps, laptops, load, exam, space, replica, breath, pub } = this.view
    const eye = stage.camera.position
    this.develop(snapshot.night)
    stage.dread = this.tension
    stage.beat = this.settings.calm ? 0 : Math.max(this.sounds.throb, this.hallucination.vertigo)
    stage.beam = this.beamStrength(moment)
    this.distort(film, self)
    building.machines.offerTickets(snapshot.prize)
    building.machines.show(snapshot.quota > 0 ? `${snapshot.deposited} / ${snapshot.quota}` : 'PANT', snapshot.powered)
    building.showMicrowave(snapshot.microwave, snapshot.powered, dt)
    building.printer.show(snapshot.printer, watched.floor, dt)
    building.lamps.scene = snapshot.finale?.scene ?? null
    building.showPond(snapshot.pond, snapshot.players)
    building.showPub(snapshot.objective?.pub ?? null, dt)
    building.lamps.lightBoard(!!snapshot.objective?.grades)
    building.showPenguins(snapshot.penguins, snapshot.players)
    building.entrances.open = snapshot.exitOpen
    building.lift.show(snapshot.lift, snapshot.powered, this.world.doorLocked)
    const watchers = snapshot.players.filter(isUnharmed)
    building.memes.watch(dt, watchers)
    building.lamps.keepTime(snapshot.elapsed)
    building.swell = swellAt(snapshot.night, snapshot.elapsed)
    this.worsening.update(dt, getProgress(snapshot.night, snapshot.elapsed), this.attack.isOn || isChasing)
    building.update(dt, watched.floor, eye)
    building.areas.update(dt, { watched, watchers, eye, beam: stage.beam, isCalm: snapshot.powered && !isChasing })
    space.update(this.time, watched.floor, eye, snapshot.universe)
    replica.update(dt, watched.floor, this.world.replica, snapshot.descent.run)
    stage.setAmbience(film ? 'camera' : ambienceAt(watched))
    this.drawPond(moment)
    items.update(eye)
    sites.sync(snapshot.objective, session.world.shutters, this.time)
    this.projection.update(dt, snapshot, this.time, this.settings.calm)
    actors.update(dt, snapshot, session.id, eye, session.delay, isSeen, watched.id)
    pub.update(dt, snapshot.objective, snapshot.players, self, stage.camera, (id, share, glass) => actors.sip(id, share, glass))
    load.update(snapshot.objective, watched.id, stage.camera, (id) => actors.findRoot(id), this.time)
    exam.show(dt, snapshot.objective, watched)
    if (film) actors.film()
    this.hallucination.draw(dt, snapshot.night, eye)
    traps.update(dt, snapshot.traps, eye)
    laptops.sync(snapshot.laptops, this.time, eye)
    this.view.touches.update(dt, eye)
    this.view.mishaps.update(dt)
    this.view.trail.update(dt)
    scares.update(dt)
    breath.update(dt, stage.camera, this.attack.isOn ? 0 : snapshot.chill, stage.beam)
    oddities.sync(snapshot.oddities, snapshot.powered)
    oddities.update(dt, this.time, eye)
    mourners.sync(this.hallucination.statuesAmong(snapshot.mourners, eye), eye)
    echoes.update(dt, snapshot, { eye, direction: stage.camera.getWorldDirection(facing), isClear: (spot) => this.world.clear(spot.floor, watched, spot, EYE_STANDING) })
    if (!film || this.view.footage.isDue(dt)) this.view.render(dt)
  }

  private drawPond({ dt, snapshot: { dive, players, condition }, watched }: Moment) {
    const { stage, pond } = this.view
    const { camera, beam } = stage
    const isDiving = isInPond(watched)
    pond.root.visible = isDiving
    pond.hatch.visible = dive !== null && !isDiving
    if (dive && isDiving) pond.update({ dt, seconds: this.time, camera, beam, dive, players })
    stage.setMedium(isDiving && !pond.isDry(camera.position) ? 'water' : condition === 'fog' ? 'fog' : 'clear')
  }

  private stare({ dt, self, snapshot: { objective } }: Moment) {
    const lecture = objective?.lecture
    const { stage, lectureScreen } = this.view
    const isDrawn = self.seat !== null && lecture?.stage === 'watch' && !lecture.missing.includes(self.id)
    this.gaze.update(dt, stage.camera, lectureScreen.surface, isDrawn)
    stage.focus = this.gaze.zoom
  }

  private drunkenness(self: PlayerView) {
    return this.settings.calm ? 0 : measureDrunkenness(self)
  }

  private distort(film: Hall | null, self: PlayerView) {
    const { view, settings } = this
    const isEntranced = self.taken === 'possessed'
    view.stage.daze = film ? 0 : this.drunkenness(self) * (0.6 + 0.4 * Math.sin(this.time * 0.9))
    view.tint(film ? 'film' : isEntranced ? 'trance' : 'plain')
    if (film) Object.assign(view.stage, CAMERA_LAMP, { focus: view.footage.getZoom(view.stage.camera) })
    else if (isEntranced) Object.assign(view.stage, { beam: TRANCE.beam, dread: TRANCE.dread, beat: settings.calm ? 0 : 0.5 + 0.5 * Math.sin(this.time * TAU * TRANCE.breathsPerSecond) })
  }

  private develop(night: number) {
    const { snap } = this
    this.snap = null
    if (snap) this.hud.print.show(takeSnapshot(this.view, this.world, night, snap), snap, this.settings.calm)
  }

  private listen({ dt, snapshot, self, watched }: Moment, { isChasing, occlusion }: Threat) {
    const { sounds, walker, world, view: { pond } } = this
    const { floor } = watched
    const { x, y, z } = ears
    sounds.engine.listener(x, y, z, walker.yaw, walker.pitch)
    sounds.update(dt, snapshot, {
      night: snapshot.night, powered: snapshot.powered && !isInPond(watched), tension: this.tension, chased: isChasing, floor, x, y, z, lungs: watched.air, isDry: pond.isDry(ears),
      room: isInReplica({ floor }) ? 'nest' : (roomAt(floor, x, z)?.kind ?? 'corridor'), replica: world.replica, stamina: walker.stamina, hidden: self.status === 'hidden', stench: self.stench, isHushed: this.view.building.areas.isHushed, isPossessed: self.taken === 'possessed',
    }, occlusion)
    const { moved } = this.view.building.areas.arrangements
    if (moved) sounds.engine.play(...cueArrangement(moved))
    sounds.haunts.sync(snapshot.oddities, (spot) => getOcclusion(spot, floor, world.clear(floor, { x, z }, spot, EYE_STANDING)))
  }

  private hearMarks({ marks }: Snapshot) {
    const latest = Math.max(this.markedAt, ...marks.map(({ since }) => since))
    if (latest > this.markedAt) this.sounds.engine.play('depositBeep', { gain: 0.35, rate: 1.7 })
    this.markedAt = latest
  }

  private updateHud({ dt, session, snapshot, self, watched }: Moment, target: Target | null) {
    const { walker, compass, actions } = this
    this.hud.update(dt, {
      world: this.world,
      snapshot, self, target,
      guide: compass.guide,
      body: walker.body,
      yaw: walker.yaw,
      turn: walker.yaw + compass.arrow,
      rescue: compass.rescue,
      rescueTurn: walker.yaw + compass.rescueArrow,
      digits: this.controls.digits,
      tool: actions.tool,
      emotes: this.controls.emotes,
      aim: this.lookout.place,
      pins: snapshot.lookout || isInSpace(walker.body) || isInPond(walker.body) ? [] : snapshot.marks.map((mark) => pinMark(this.view.stage.camera, walker.body, mark)),
      watched: watched.id,
      relay: canRelay(snapshot, actions.aired),
      stamina: walker.stamina,
      attacked: this.attack.isOn,
      spectating: watched.id === self.id ? null : watched.name,
      isReconnecting: session.isReconnecting,
    })
  }
}
