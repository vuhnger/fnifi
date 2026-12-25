import * as THREE from 'three'
import { roomAt } from '../../shared/map/building.ts'
import type { SnapEvent } from '../../shared/player/camera.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { approach, distance, TAU, wrapAngle } from '../../shared/common/math.ts'
import { type Hall, hallIn } from '../../shared/objectives/halls.ts'
import { prepareObjectives } from '../../shared/objectives/objectives.ts'
import { CODE_DIGITS } from '../../shared/objectives/plays.ts'
import { INPUT_RATE } from '../../shared/game/protocol.ts'
import { EYE_STANDING, MAX_PLAYERS, MAX_STEP, paceOf, SURGEON_NIGHT, LOW_BATTERY, OPERATION_SECONDS } from '../../shared/game/rules.ts'
import { type Catcher, type Correction, type PlayerView, type Snapshot, type WorldState, canDrink, isUnharmed } from '../../shared/game/state.ts'
import { isShout } from '../../shared/player/shouts.ts'
import { isEmote } from '../../shared/player/emotes.ts'
import { isInSpace } from '../../shared/map/universe.ts'
import { World, isBeside } from '../../shared/map/world.ts'
import type { HauntEvent } from '../../shared/oddities/depths.ts'
import { progressOf } from '../../shared/oddities/distortion.ts'
import { swellAt } from '../audio/monster/groans.ts'
import type { Assets } from '../render/engine/assets.ts'
import { beamLength, exposureReach } from '../render/player/beam.ts'
import { operationNames } from '../render/monster/deaths/operations.ts'
import { FACE_SECONDS } from '../render/monster/scares.ts'
import { type GraphicsChoice, View } from '../render/view.ts'
import type { Hud } from '../ui/hud/hud.ts'
import { cueArrangement } from './cues/arrangementCues.ts'
import { showBackdrop, updateBackdrop } from './backdrop.ts'
import { type Cadence, isFrameDue } from './cadence.ts'
import { type Command, Controls } from './player/controls.ts'
import { DeathDeck } from './cues/deaths.ts'
import { type EventHandlers, handleEvent } from './cues/events.ts'
import { type Guide, findGuide, findSpaceGuide, followPath, goalsFor, separation, turnTowards } from './player/guide.ts'
import { Intro, type Screen } from './intro/intro.ts'
import { Hallucination } from './fear/hallucination.ts'
import { Projection } from './objectives/projection.ts'
import { Gaze } from './player/gaze.ts'
import { Head, watchedPlayer } from './player/head.ts'
import { canRelay } from './session/relay.ts'
import type { Session } from './session/session.ts'
import type { Settings } from './session/settings.ts'
import { takeSnapshot } from './player/snapshot.ts'
import type { Sounds } from './cues/sounds.ts'
import { type Target, findTarget, isHold } from './player/targets.ts'
import { type Tool, heldTool, isCarried, nextTool, tools, useTool } from './player/tools.ts'
import { Doubt } from './fear/doubt.ts'
import { type Threat, easeTension, occlusionOf, senseInvigilator, sensePossessed, senseSurgeon, senseThreat, unease, worstOf } from './fear/threat.ts'
import { Walker } from './player/walker.ts'
import { Worsening } from './fear/worsening.ts'

export type Curtain = 'lobby' | 'playing' | 'paused' | 'won' | 'lost' | 'ending' | 'disconnected'

type Moment = { film: Hall | null; dt: number; session: Session; snapshot: Snapshot; self: PlayerView; watched: PlayerView; isActive: boolean }

const FLICKER_RANGE = 22
const GUIDE_SECONDS = 1
const ARROW_RATE = 4
const ARROW_REST = 1.2
const CURTAIN_SECONDS = 1.2
const INTRO_SECONDS = 5
const DEATH_ROOM = 4
const DRINK_SECONDS = 6
const SEIZED_SECONDS = 1.8
const CAMERA_LAMP = { beam: 1, throw: 14, beat: 0 }
const TRANCE = { beam: 0.55, dread: 0.8, breathsPerSecond: 0.3 }

const attackSeconds = (night: number, by?: Catcher) => (by === 'surgeon' || night === SURGEON_NIGHT ? OPERATION_SECONDS : FACE_SECONDS)

function filmedHall({ objective }: Snapshot) {
  const lecture = objective?.lecture
  return lecture?.stage === 'cut' ? (hallIn(lecture.floor, lecture.room) ?? null) : null
}

const mouth = new THREE.Vector3()
const facing = new THREE.Vector3()
const ears = new THREE.Vector3()
const BLACKOUTS: Partial<Record<HauntEvent['act'], number>> = { entered: 1, lid: 0.5, gone: 2.5, rose: 1.2, taken: 9 }

export class Game {
  readonly view: View
  readonly controls: Controls
  session: Session | null = null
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
  private isSeized = false
  private light = true
  private tool: Tool = 'bottle'
  private paused = false
  private holding = false
  private sendIn = 0
  private flickerIn = 0
  private aired: string | null = null
  private snap: SnapEvent | null = null
  private guide: Guide | null = null
  private guideIn = 0
  private arrow = 0
  private attack = 0
  private tension = 0
  private readonly doubt = new Doubt(Math.random)
  private time = 0
  private last = 0
  private curtain = 0
  private intro: Intro | null = null
  private finishIntro = () => {}
  private readonly deaths = new DeathDeck(Math.random)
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
    radio: ({ digits }) => (this.aired = digits),
    throw: (event) => {
      this.view.scares.throw(event)
      this.hallucination.watchThrow(event)
    },
    smash: (event) => this.view.scares.smash(event),
    deposit: ({ kind, machine }) => this.view.scares.feed(kind, this.view.building.machines.mouths[machine], mouth.copy(this.view.stage.camera.position).setY(this.view.stage.camera.position.y - 0.4)),
    scare: (event) => {
      if (event.player === this.session?.id) this.view.scares.play(event, this.view.stage.camera)
    },
    haunt: ({ act, player, floor, x, z }) => {
      const seconds = BLACKOUTS[act]
      if (seconds && player === this.session?.id) this.disturbLamps(floor, x, z, seconds)
    },
    shout: ({ player, call }) => this.view.actors.shout(player, call),
    touch: (event) => this.view.touches.play(event),
    mishap: (event) => this.view.mishaps.play(event),
    shine: ({ marks }) => this.view.trail.play(marks),
    drone: (event, { players }) => {
      if (event.act !== 'blast') return
      const self = players.find(({ id }) => id === this.session?.id)
      if (self) this.head.feelBlast(separation(event, watchedPlayer({ players }, self)))
      this.view.actors.drone.burst(event)
      this.view.scares.smash({ ...event, kind: 'bottle' })
      this.disturbLamps(event.floor, event.x, event.z, 2.5)
    },
    snap: (event) => void (event.player === this.session?.id && (this.snap = event)),
    caught: ({ player, by }, { night, players }) => {
      const self = players.find(({ id }) => id === player)
      if (this.curtain > 0) this.curtain = attackSeconds(night, by)
      if (self && player === this.session?.id) this.startAttack(night, self, by)
    },
  }

  constructor(host: HTMLElement, assets: Assets, frameCap: number, sounds: Sounds, hud: Hud, settings: Settings, onCurtain: (curtain: Curtain, snapshot: Snapshot | null) => void) {
    this.sounds = sounds
    this.hud = hud
    this.settings = settings
    this.onCurtain = onCurtain
    this.controls = new Controls(host, settings)
    this.view = new View(host, assets, settings, frameCap, (footfall) => sounds.step(footfall))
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
      if (cadence === 'menu') prepareObjectives()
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
    this.hud.show(!on)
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
    for (const event of session.drain()) {
      this.sounds.hear(event, session.id)
      this.hud.hear(event, session.id, snapshot)
      handleEvent(this.reactions, event, snapshot)
    }
    const correction = session.correction()
    if (correction && !this.taken) this.relocate(correction)
    if (this.curtain > 0 && (this.curtain -= dt) <= 0) this.onCurtain(snapshot.phase as Curtain, snapshot)
    if (this.isFrozen) return view.render(0)
    if (self) this.play({ film: filmedHall(snapshot), dt, session, snapshot, self, watched: watchedPlayer(snapshot, self), isActive: snapshot.phase === 'playing' && self.status === 'active' && !self.taken && !session.isReconnecting })
    this.sounds.tick(dt)
  }

  private relocate(correction: Correction) {
    const isElsewhere = isInSpace(correction.body) !== isInSpace(this.walker.body)
    this.walker.correct(correction, this.world)
    if (isElsewhere) this.guideIn = 0
  }

  private enter(snapshot: Snapshot, self: PlayerView | undefined) {
    const from = this.phase
    this.phase = snapshot.phase
    this.curtain = 0
    if (snapshot.phase === 'playing') return this.startNight(snapshot, self)
    this.controls.enable(false)
    this.hud.show(false)
    if (from === null || snapshot.phase === 'lobby') return this.onCurtain(snapshot.phase, snapshot)
    this.curtain = snapshot.phase === 'lost' && snapshot.loss === 'caught' ? attackSeconds(snapshot.night) : CURTAIN_SECONDS
  }

  private startNight(snapshot: Snapshot, self: PlayerView | undefined) {
    const { scares, building } = this.view
    scares.clear()
    this.hallucination.reset()
    this.night = snapshot.night
    this.attack = 0
    this.aired = null
    this.light = true
    this.tool = 'bottle'
    this.status = 'active'
    this.taken = null
    this.isSeated = this.isSeized = false
    this.paused = false
    if (self) {
      this.walker = new Walker(self)
      this.walker.yaw = self.yaw
    }
    this.view.touches.clear()
    this.view.mishaps.clear()
    this.view.trail.clear()
    building.isCalm = this.view.actors.drone.isCalm = this.settings.calm
    const progress = progressOf(snapshot.night, snapshot.elapsed)
    building.setNight(snapshot.night)
    building.worsen(progress)
    this.worsening.reset(progress)
    building.areas.setNight(snapshot.night, snapshot.players.length, snapshot.variant)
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

  private disturbLamps(floor: PlayerView['floor'], x: number, z: number, seconds: number) {
    if (!this.settings.calm) this.view.building.lamps.disturb(floor, x, z, seconds)
  }

  private startAttack(night: number, self: PlayerView, by?: Catcher) {
    const { scares, stage: { camera } } = this.view
    const reachFrom = (yaw: number) => distance(self, this.world.reach(self.floor, self, yaw, DEATH_ROOM))
    this.isSeized = by === 'possessed'
    this.attack = this.isSeized ? SEIZED_SECONDS : attackSeconds(night, by)
    if (this.isSeized) return this.sounds.seize()
    if (by === 'invigilator') {
      scares.shush(camera, reachFrom, this.settings.calm)
      this.sounds.shush()
    } else if (by === 'drone') {
      scares.blast(camera, reachFrom, this.settings.calm)
      this.sounds.stagger()
    } else if (by !== 'surgeon') {
      const death = this.deaths.draw()
      scares.attack(camera, death, reachFrom, this.settings.calm)
      this.sounds.attack(death)
    } else {
      const operation = operationNames[Math.floor(Math.random() * operationNames.length)]
      scares.operate(camera, operation, reachFrom, this.settings.calm)
      this.sounds.operate(operation)
    }
  }

  private endAttack() {
    this.attack = 0
    this.view.scares.clear()
    this.sounds.clearShots()
  }

  private absorb({ world }: Session) {
    if (world.revision === this.revision) return
    this.revision = world.revision
    this.world.sync(world)
    this.view.building.openPassages(world.doors)
    this.view.items.sync(world.items)
  }

  private play(moment: Moment) {
    const { dt, snapshot, self, watched, film } = moment
    const { camera } = this.view.stage
    this.applyStatus(self)
    this.applyTaking(self)
    this.applySeat(self)
    this.move(moment)
    this.hallucination.update(dt, { snapshot, self, walker: this.walker, world: this.world })
    this.head.vertigo = this.hallucination.vertigo
    if (this.attack <= 0) this.head.follow(dt, camera, this.walker, self, watched, this.settings.calm)
    else if (!this.isSeized) this.head.shake(camera, this.view.scares.shake)
    else if (snapshot.possession) this.head.face(dt, camera, snapshot.possession)
    ears.copy(camera.position)
    this.stare(moment)
    this.view.footage.aim(camera, film)
    const target = this.findTarget(moment)
    this.updateGuide(moment)
    if (snapshot.phase === 'playing') this.obey(moment, target)
    this.report(moment)
    const threat = senseThreat(snapshot, self.id, watched.floor, camera.position, camera.getWorldDirection(facing), this.world)
    const listener = senseInvigilator(snapshot, watched.floor, camera.position, facing, this.world)
    const surgeon = senseSurgeon(snapshot, self.id, watched.floor, camera.position, facing, this.world)
    const friend = sensePossessed(snapshot, self.id, watched.floor, camera.position, facing, this.world)
    const imagined = this.hallucination.sense(self.id, watched.floor, camera.position, facing, this.world)
    const worst = [surgeon, listener, friend, imagined].reduce(worstOf, threat)
    const felt = this.doubt.feel(dt, worst, snapshot, self)
    this.tension = Math.max(easeTension(this.tension, felt, dt), unease(snapshot.depths))
    this.flicker(moment, felt)
    this.draw(moment, { ...threat, isChasing: worst.isChasing })
    this.listen(moment, { ...threat, isChasing: worst.isChasing })
    if (!this.paused) this.updateHud(moment, target)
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
    if (self.status === 'active' && this.attack > 0) this.endAttack()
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

  private move({ dt, self, snapshot, isActive }: Moment) {
    const { walker, controls, sounds } = this
    const { x: turn, y: tilt } = controls.look()
    if (this.attack > 0) {
      this.attack -= dt
      if (canDrink(self) && self.bleed < DRINK_SECONDS) this.endAttack()
      return
    }
    if (self.taken === 'dragged') return walker.beHauled(dt, self, snapshot.monster)
    if (self.taken === 'possessed') return walker.beMoved(dt, self, self.yaw, 0)
    if (this.paused || self.taken) return
    walker.look(turn, tilt)
    if (!isActive || this.isSeated) return
    walker.isSkiing = self.emote?.emote === 'ski'
    const intent = controls.intent()
    if (walker.step(dt, { ...intent, sprint: intent.sprint && !self.laden }, this.world, paceOf(self))) sounds.ownStep(walker.crouched, walker.sprinting)
    if (walker.hasLanded) sounds.ownLanding()
  }

  private findTarget({ session, snapshot, self, isActive }: Moment) {
    if (!isActive || this.paused || this.isSeated) return null
    const { body, yaw, pitch } = this.walker
    return findTarget({ ...body, eye: this.view.stage.camera.position.y, yaw, pitch }, {
      world: this.world, items: session.world.items, players: snapshot.players, self, night: snapshot.night, powered: snapshot.powered || snapshot.finale !== null, exitOpen: snapshot.exitOpen, microwave: snapshot.microwave, printer: snapshot.printer, lift: snapshot.lift, traps: snapshot.traps, objective: snapshot.objective, universe: snapshot.universe, finale: snapshot.finale, bike: snapshot.bike, monster: snapshot.monster, answering: this.view.touches.answering,
    })
  }

  private updateGuide({ dt, session, snapshot, self, isActive }: Moment) {
    this.guideIn -= dt
    if (!isActive || this.guideIn <= 0) {
      this.guideIn = isActive ? GUIDE_SECONDS : 0
      this.guide = isActive ? this.chooseGuide(this.hallucination.fool(snapshot), self, session.world.items) : null
    }
    if (!this.guide) return
    const { body } = this.walker
    this.guide = { ...this.guide, ...followPath(body, this.guide.path) }
    if (isBeside(body, this.guide.ahead, ARROW_REST)) return
    this.arrow += wrapAngle(turnTowards(body, 0, this.guide.ahead) - this.arrow) * approach(dt, ARROW_RATE)
  }

  private chooseGuide(snapshot: Snapshot, self: PlayerView, items: WorldState['items']) {
    const { body } = this.walker
    return isInSpace(body) ? findSpaceGuide(body, snapshot.universe) : findGuide(body, goalsFor(snapshot, self, items), this.world, this.guide)
  }

  private report({ dt, session, self, watched, isActive }: Moment) {
    this.sendIn -= dt
    if (this.sendIn > 0) return
    this.sendIn = 1 / INPUT_RATE
    const { body, yaw, pitch, crouched, height } = this.walker
    const { floor, x, z } = isActive ? body : self
    const { stage, scares, actors, phantom } = this.view
    const { camera } = stage
    stage.throw = exposureReach(beamLength(this.world, watched.floor, camera.position, yaw, pitch), Math.min(scares.distanceAhead(camera), actors.distanceAhead(camera), phantom.body.distanceAhead(camera)))
    session.input({ floor, x, z, yaw, pitch, crouched, height, light: this.light })
  }

  private flicker({ dt, snapshot, watched }: Moment, { place, distance, isPresent }: Threat) {
    const { night, powered } = snapshot
    this.flickerIn -= dt
    if (this.flickerIn > 0 || night < 2 || !powered || !isPresent || place.floor !== watched.floor || distance > FLICKER_RANGE) return
    this.flickerIn = 1.6 + Math.random() * 3
    this.disturbLamps(place.floor, place.x, place.z, 0.25 + Math.random() * 0.4)
  }

  private beamStrength({ self, isActive }: Moment) {
    if (!(isActive || self.taken) || !self.light || self.battery <= 0) return 0
    const isFailing = self.battery < LOW_BATTERY && Math.sin(this.time * 31) + Math.sin(this.time * 7.3) > 1.1
    return isFailing ? 0.12 : 1
  }

  private draw(moment: Moment, { isSeen, isChasing }: Threat) {
    const { dt, session, snapshot, self, watched, film } = moment
    const { stage, building, items, sites, actors, scares, oddities, mourners, echoes, traps, laptops, load, space } = this.view
    const eye = stage.camera.position
    this.develop(snapshot.night)
    stage.dread = this.tension
    stage.beat = this.settings.calm ? 0 : Math.max(this.sounds.throb, this.hallucination.vertigo)
    stage.beam = this.beamStrength(moment)
    this.distort(film, self)
    building.machines.show(snapshot.quota > 0 ? `${snapshot.deposited} / ${snapshot.quota}` : 'PANT', snapshot.powered)
    building.showMicrowave(snapshot.microwave, snapshot.powered, dt)
    building.printer.show(snapshot.printer, watched.floor, dt)
    building.showPond(snapshot.pond, snapshot.players)
    building.showPenguins(snapshot.penguins, snapshot.players)
    building.entrances.open = snapshot.exitOpen
    building.lift.show(snapshot.lift, snapshot.powered, this.world.doorLocked)
    const watchers = snapshot.players.filter(isUnharmed)
    building.memes.watch(dt, watchers)
    building.lamps.keepTime(snapshot.elapsed)
    building.swell = swellAt(snapshot.night, snapshot.elapsed)
    this.worsening.update(dt, progressOf(snapshot.night, snapshot.elapsed), this.attack > 0 || isChasing)
    building.update(dt, watched.floor, eye)
    building.areas.update(dt, { watched, watchers, eye, beam: stage.beam, isCalm: snapshot.powered && !isChasing })
    space.update(this.time, watched.floor, eye, snapshot.universe)
    stage.setAmbience(film ? 'camera' : isInSpace(watched) ? 'space' : 'night')
    items.update(eye)
    sites.sync(snapshot.objective, session.world.shutters, this.time)
    this.projection.update(dt, snapshot, this.time, this.settings.calm)
    actors.update(dt, snapshot, session.id, eye, session.delay, isSeen, watched.id)
    load.update(snapshot.objective, watched.id, stage.camera, (id) => actors.rootOf(id), this.time)
    if (film) actors.film()
    this.hallucination.draw(dt, snapshot.night, eye)
    traps.update(dt, snapshot.traps, eye)
    laptops.sync(snapshot.laptops, this.time, eye)
    this.view.touches.update(dt, eye)
    this.view.mishaps.update(dt)
    this.view.trail.update(dt)
    scares.update(dt)
    oddities.sync(snapshot.oddities, snapshot.powered)
    oddities.update(dt, this.time, eye)
    mourners.sync(this.hallucination.statuesAmong(snapshot.mourners, eye), eye)
    echoes.update(dt, snapshot, { eye, direction: stage.camera.getWorldDirection(facing), isClear: (spot) => this.world.clear(spot.floor, watched, spot, EYE_STANDING) })
    if (!film || this.view.footage.isDue(dt)) this.view.render(dt)
  }

  private stare({ dt, self, snapshot: { objective } }: Moment) {
    const lecture = objective?.lecture
    const { stage, lectureScreen } = this.view
    const isDrawn = self.seat !== null && lecture?.stage === 'watch' && !lecture.missing.includes(self.id)
    this.gaze.update(dt, stage.camera, lectureScreen.surface, isDrawn)
    stage.focus = this.gaze.zoom
  }

  private distort(film: Hall | null, { taken }: PlayerView) {
    const { view, settings } = this
    const isEntranced = taken === 'possessed'
    view.tint(film ? 'film' : isEntranced ? 'trance' : 'plain')
    if (film) Object.assign(view.stage, CAMERA_LAMP, { focus: view.footage.zoomFor(view.stage.camera) })
    else if (isEntranced) Object.assign(view.stage, { beam: TRANCE.beam, dread: TRANCE.dread, beat: settings.calm ? 0 : 0.5 + 0.5 * Math.sin(this.time * TAU * TRANCE.breathsPerSecond) })
  }

  private develop(night: number) {
    const { snap } = this
    this.snap = null
    if (snap) this.hud.print.show(takeSnapshot(this.view, this.world, night, snap), snap, this.settings.calm)
  }

  private listen({ dt, snapshot, self, watched: { floor } }: Moment, { isChasing, occlusion }: Threat) {
    const { sounds, walker, world } = this
    const { x, y, z } = ears
    sounds.engine.listener(x, y, z, walker.yaw, walker.pitch)
    sounds.update(dt, snapshot, {
      night: snapshot.night, powered: snapshot.powered, tension: this.tension, chased: isChasing, floor, x, z,
      room: roomAt(floor, x, z)?.kind ?? 'corridor', stamina: walker.stamina, hidden: self.status === 'hidden', stench: self.stench, isHushed: this.view.building.areas.isHushed, isPossessed: self.taken === 'possessed',
    }, occlusion)
    const { moved } = this.view.building.areas.arrangements
    if (moved) sounds.engine.play(...cueArrangement(moved))
    sounds.haunts.sync(snapshot.oddities, (spot) => occlusionOf(spot, floor, world.clear(floor, { x, z }, spot, EYE_STANDING)))
  }

  private updateHud({ dt, session, snapshot, self, watched }: Moment, target: Target | null) {
    const { guide, walker } = this
    this.hud.update(dt, {
      world: this.world,
      snapshot, self, target, guide,
      body: walker.body,
      yaw: walker.yaw,
      turn: walker.yaw + this.arrow,
      digits: this.controls.digits,
      tool: this.tool,
      emotes: this.controls.emotes,
      relay: canRelay(snapshot, this.aired),
      stamina: walker.stamina,
      attacked: this.attack > 0,
      spectating: watched.id === self.id ? null : watched.name,
      isReconnecting: session.isReconnecting,
    })
  }

  private obey(moment: Moment, target: Target | null) {
    const { controls } = this
    this.enterCode(moment, target)
    const { laden, taken, seat } = moment.self
    if (!moment.isActive || laden || taken || seat !== null || this.attack > 0) controls.emotes.close()
    this.tool = heldTool(this.tool, moment.self.bag)
    for (const command of controls.commands()) {
      if (command === 'pause') return this.pause(true)
      if (this.paused || this.attack > 0) continue
      if (moment.self.taken === 'possessed') this.resist(command, moment.session)
      else this.perform(command, moment, target)
    }
    if (this.holding && !controls.using) {
      this.holding = false
      moment.session.act({ type: 'release' })
    }
  }

  private enterCode({ session, self }: Moment, target: Target | null) {
    const { controls } = this
    if (target?.kind === 'keypad' && controls.digits.length < CODE_DIGITS) return
    if (target?.kind === 'station') this.answer(session, target, Number(controls.digits[0]))
    if (target?.kind === 'keypad' && target.usable) session.act({ ...target.action, digits: controls.digits.slice(0, CODE_DIGITS) })
    if (target?.kind !== 'keypad' && target?.kind !== 'station') this.selectTool(tools[Number(controls.digits.at(-1)) - 1], self.bag)
    controls.digits = ''
  }

  private selectTool(tool: Tool | undefined, bag: PlayerView['bag']) {
    if (tool && isCarried(tool, bag)) this.tool = tool
  }

  private answer(session: Session, { planet: { question }, action }: Extract<Target, { kind: 'station' }>, digit: number) {
    if (!question || !(digit >= 1 && digit <= question.choices.length)) return
    session.act({ ...action, choice: digit - 1 })
  }

  private perform(command: Command, moment: Moment, target: Target | null) {
    const { session, snapshot, self } = moment
    const { yaw, pitch } = this.walker
    if (command === 'jump') this.jump(self)
    this.express(command, session)
    if (command === 'light' && !self.laden) this.light = !this.light
    if (command === 'next' || command === 'previous') this.tool = nextTool(this.tool, command === 'next' ? 1 : -1, self.bag)
    const use = command === 'throw' ? useTool(this.tool, self, { yaw, pitch }) : null
    if (use) session.act(use)
    if (command === 'relay' && canRelay(snapshot, this.aired)) session.act({ type: 'relay' })
    if (command === 'use') this.use(moment, target)
  }

  private jump({ status, held, seat }: PlayerView) {
    if (status === 'active' && !held && seat === null) this.walker.jump()
  }

  private resist(command: Command, session: Session) {
    if (command === 'use' && !this.hud.dismiss()) session.act({ type: 'struggle' })
  }

  private express(command: Command, session: Session) {
    if (isShout(command)) session.act({ type: 'shout', call: command })
    if (isEmote(command)) session.act({ type: 'emote', emote: command })
  }

  private use({ session, self }: Moment, target: Target | null) {
    if (this.hud.dismiss()) {
      this.controls.using = false
      return
    }
    if (self.status === 'hidden') return session.act({ type: 'unhide' })
    if (self.seat !== null) return session.act({ type: 'rise' })
    if (!target || target.kind === 'keypad' || target.kind === 'station' || (target.kind === 'site' && !target.usable) || (target.kind === 'locker' && target.isLaden)) return
    session.act(target.action)
    this.holding = isHold(target)
  }
}
