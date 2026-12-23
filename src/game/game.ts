import * as THREE from 'three'
import { type Floor, MACHINE, heightAt, roomAt } from '../../shared/building.ts'
import { lockers } from '../../shared/furniture.ts'
import { INPUT_RATE } from '../../shared/protocol.ts'
import { EYE_STANDING, isBottle, MAX_STEP } from '../../shared/rules.ts'
import type { GameEvent, PlayerView, Snapshot } from '../../shared/state.ts'
import { World } from '../../shared/world.ts'
import type { Assets } from '../render/assets.ts'
import { type QualityName } from '../render/quality.ts'
import { FACE_SECONDS } from '../render/scares.ts'
import { variantFor } from '../render/variants.ts'
import { View } from '../render/view.ts'
import type { Hud } from '../ui/hud.ts'
import { Controls } from './controls.ts'
import { type Guide, findGuide, goalsFor, turnTowards } from './guide.ts'
import { relaySite } from './relay.ts'
import type { Session } from './session.ts'
import type { Settings } from './settings.ts'
import type { Sounds } from './sounds.ts'
import { type Target, findTarget, isHold } from './targets.ts'
import { Walker } from './walker.ts'
import { CODE_DIGITS } from '../../shared/plays.ts'

export type Curtain = 'lobby' | 'playing' | 'paused' | 'won' | 'lost' | 'ending' | 'disconnected'

const LOCKER_LEAN = 0.3
const BEAM_REACH = 16
const LOW_BATTERY = 0.15
const FLICKER_RANGE = 11
const GUIDE_SECONDS = 1

const watch = new THREE.Vector3()
const facing = new THREE.Vector3()

const wrap = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))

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
  private light = true
  private paused = false
  private holding = false
  private sendIn = 0
  private flickerIn = 0
  private aired: string | null = null
  private guide: Guide | null = null
  private guideIn = 0
  private attack = 0
  private tension = 0
  private time = 0
  private last = 0
  private curtain = 0
  private roll = 0

  constructor(host: HTMLElement, assets: Assets, sounds: Sounds, hud: Hud, settings: Settings, onCurtain: (curtain: Curtain, snapshot: Snapshot | null) => void) {
    this.sounds = sounds
    this.hud = hud
    this.settings = settings
    this.onCurtain = onCurtain
    this.controls = new Controls(host)
    this.view = new View(host, assets, settings.quality, (footfall) => sounds.step(footfall))
    hud.onDigit = (digit) => (this.controls.digits += digit)
    hud.onRelay = () => this.controls.send('relay')
    this.idle()
  }

  run() {
    this.last = performance.now()
    const loop = (now: number) => {
      requestAnimationFrame(loop)
      const elapsed = Math.max(0, now - this.last) / 1000
      this.last = now
      this.view.pace(elapsed)
      this.frame(Math.min(elapsed, MAX_STEP))
    }
    requestAnimationFrame(loop)
  }

  async begin(session: Session) {
    this.session?.leave()
    this.session = session
    this.revision = -1
    this.phase = null
    this.paused = false
    this.view.seat(session.code === null ? 0 : 3)
    await this.view.warm()
    this.sounds.begin(Math.floor(Math.random() * 1e9))
  }

  quit() {
    this.session?.leave()
    this.session = null
    this.phase = null
    this.paused = false
    this.controls.enable(false)
    this.sounds.end()
    this.hud.show(false)
    this.view.scares.clear()
    this.idle()
  }

  pause(on: boolean) {
    if (!this.session || this.phase !== 'playing' || this.paused === on) return
    this.paused = on
    this.controls.enable(!on)
    this.onCurtain(on ? 'paused' : 'playing', this.session.snapshot)
  }

  retune(quality: QualityName) {
    void this.view.retune(quality)
  }

  frame(dt: number) {
    const { session, view } = this
    this.time += dt
    if (!session) return this.drift(dt)
    if (session.closed) {
      this.quit()
      return this.onCurtain('disconnected', null)
    }
    const frozen = this.paused && session.code === null
    if (!frozen) session.update(dt)
    const { snapshot } = session
    const self = snapshot.players.find((player) => player.id === session.id)
    if (snapshot.phase !== this.phase) this.enter(snapshot, self)
    this.absorb(session)
    for (const event of session.drain()) this.react(event, session.id, snapshot)
    const correction = session.correction()
    if (correction) this.walker.place(correction)
    if (this.curtain > 0 && (this.curtain -= dt) <= 0) this.onCurtain(snapshot.phase as Curtain, snapshot)
    if (frozen) return view.stage.render(0)
    if (self) this.play(dt, session, snapshot, self)
    this.sounds.tick(dt)
  }

  private idle() {
    const { stage, building } = this.view
    building.lamps.setNight(2)
    building.landmarks.setNight(2)
    building.lamps.setPower(true)
    building.landmarks.setPower(true)
    building.machine.show('PANT', true)
    this.view.items.sync([])
    this.view.sites.sync(null, [], 0)
    this.view.actors.clear()
    this.view.oddities.sync([], true)
    stage.beam = 0
    stage.dread = 0.12
  }

  private drift(dt: number) {
    const { stage, building } = this.view
    const sway = Math.sin(this.time * 0.13)
    stage.camera.position.set(MACHINE.x + 4.6, 1.5, MACHINE.z + 1.9 + sway * 0.25)
    watch.set(MACHINE.x, 1.15, MACHINE.z + (innerWidth > innerHeight ? 1.5 : 0) + sway * 0.1)
    stage.camera.lookAt(watch)
    building.update(dt, 0, stage.camera.position)
    stage.render(dt)
  }

  private enter(snapshot: Snapshot, self: PlayerView | undefined) {
    const from = this.phase
    this.phase = snapshot.phase
    this.curtain = 0
    if (snapshot.phase === 'playing') {
      this.view.scares.clear()
      this.attack = 0
      this.aired = null
      this.light = true
      this.status = 'active'
      this.paused = false
      if (self) this.walker = new Walker(self)
      if (self) this.walker.yaw = self.yaw
      this.dress(snapshot)
      this.controls.enable(true)
      this.hud.show(true)
      this.hud.night(snapshot)
      return this.onCurtain('playing', snapshot)
    }
    this.controls.enable(false)
    this.hud.show(false)
    if (from === null || snapshot.phase === 'lobby') return this.onCurtain(snapshot.phase, snapshot)
    this.curtain = snapshot.phase === 'lost' && snapshot.loss === 'caught' ? FACE_SECONDS : 1.2
  }

  private dress({ night, powered }: Snapshot) {
    const { lamps, landmarks } = this.view.building
    lamps.setNight(night)
    landmarks.setNight(night)
    this.power(powered)
  }

  private power(on: boolean) {
    const { lamps, landmarks, breaker } = this.view.building
    lamps.setPower(on)
    landmarks.setPower(on)
    breaker.set(on)
  }

  private absorb({ world }: Session) {
    if (world.revision === this.revision) return
    this.revision = world.revision
    this.world.sync(world)
    this.view.building.doors.sync(world.doors)
    this.view.items.sync(world.items)
  }

  private react(event: GameEvent, self: string, snapshot: Snapshot) {
    const { scares, building, stage } = this.view
    this.sounds.hear(event, self)
    this.hud.hear(event, self, snapshot)
    if (event.type === 'door') building.doors.swing(event.door, event.open, event.slam)
    else if (event.type === 'power') this.power(event.on)
    else if (event.type === 'warp' && !this.settings.calm) building.lamps.disturb(event.floor, event.x, event.z, 1.4)
    else if (event.type === 'radio') this.aired = event.digits
    else if (event.type === 'throw') scares.throw(event)
    else if (event.type === 'smash') scares.smash(event.floor, event.x, event.z)
    else if (event.type === 'deposit') scares.feed(event.kind, watch.copy(stage.camera.position).setY(stage.camera.position.y - 0.4))
    else if (event.type === 'scare' && event.player === self) scares.play(event, stage.camera.position)
    else if (event.type === 'caught' && event.player === self) {
      this.attack = FACE_SECONDS
      scares.attack(stage.camera, variantFor(snapshot.night, 1), this.settings.calm)
      this.sounds.attack()
    }
  }

  private play(dt: number, session: Session, snapshot: Snapshot, self: PlayerView) {
    const { view, controls, walker } = this
    const { stage, building } = view
    const active = snapshot.phase === 'playing' && self.status === 'active'
    if (self.status !== this.status) {
      if (this.status === 'hidden' || this.status === 'downed') walker.place(self, self.locker === null ? walker.yaw : lockers[self.locker].yaw)
      if (self.status === 'hidden' && self.locker !== null) {
        walker.place(self, lockers[self.locker].yaw)
        walker.pitch = 0
      }
      this.status = self.status
      stage.snap()
    }
    const { x: turn, y: tilt } = controls.look()
    if (this.attack > 0) this.attack -= dt
    else if (!this.paused) {
      walker.look(turn, tilt)
      if (active && walker.step(dt, controls.intent(), this.world)) this.sounds.ownStep(walker.crouched, walker.sprinting)
      if (active && walker.hasLanded) this.sounds.ownLanding()
    }
    this.aim(dt, snapshot, self)
    const eye = stage.camera.position
    const floor = this.spectated(snapshot, self).floor
    const target = active && !this.paused ? findTarget({ floor: walker.body.floor, x: walker.body.x, z: walker.body.z, eye: eye.y, yaw: walker.yaw, pitch: walker.pitch }, {
      world: this.world, items: session.world.items, players: snapshot.players, self, powered: snapshot.powered, exitOpen: snapshot.exitOpen, objective: snapshot.objective,
    }) : null
    this.guideIn -= dt
    if (this.guideIn <= 0 || !active) {
      this.guideIn = GUIDE_SECONDS
      this.guide = active ? findGuide(walker.body, goalsFor(snapshot, self, session.world.items), this.world) : null
    }
    if (snapshot.phase === 'playing') this.obey(session, snapshot, self, target)
    this.sendIn -= dt
    if (this.sendIn <= 0) {
      this.sendIn = 1 / INPUT_RATE
      const lit = this.world.reach(floor, { x: eye.x, z: eye.z }, walker.yaw, BEAM_REACH)
      const ahead = Math.hypot(lit.x - eye.x, lit.z - eye.z) / Math.max(0.2, Math.cos(walker.pitch))
      const edge = (walker.pitch < 0 ? eye.y - heightAt(floor, eye.x, eye.z) : 1.6) / Math.max(0.01, Math.abs(Math.sin(walker.pitch)))
      stage.throw = Math.min(ahead, edge)
      const body = active ? walker.body : self
      session.input({ floor: body.floor, x: body.x, z: body.z, yaw: walker.yaw, pitch: walker.pitch, crouched: walker.crouched, height: walker.height, light: this.light })
    }

    const { monster } = snapshot
    const present = monster.state !== 'absent'
    const distance = present ? Math.hypot(monster.x - eye.x, monster.z - eye.z) + (monster.floor === floor ? 0 : 14) : 99
    const open = present && monster.floor === floor && this.world.clear(floor, { x: eye.x, z: eye.z }, monster, EYE_STANDING)
    stage.camera.getWorldDirection(facing)
    const seen = open && watch.set(monster.x, heightAt(monster.floor, monster.x, monster.z) + 1.4, monster.z).sub(eye).normalize().dot(facing) > 0.6
    const chased = monster.state === 'chase' && monster.target === session.id
    const goal = chased ? 1 : seen ? Math.max(0.35, 0.95 - distance / 28) : Math.max(0, 0.45 - distance / 40)
    this.tension += (goal - this.tension) * (1 - Math.exp(-dt * (goal > this.tension ? 2.5 : 0.35)))
    stage.dread = this.tension
    this.haunt(dt, snapshot, distance, floor)

    const low = self.battery < LOW_BATTERY && Math.sin(this.time * 31) + Math.sin(this.time * 7.3) > 1.1
    stage.beam = active && self.light && self.battery > 0 ? (low ? 0.12 : 1) : 0
    building.machine.show(`${snapshot.deposited} / ${snapshot.quota}`, snapshot.powered)
    building.entrances.open = snapshot.exitOpen
    building.update(dt, floor, eye)
    view.items.update(eye)
    view.sites.sync(snapshot.objective, session.world.shutters, this.time)
    view.actors.update(dt, snapshot, session.id, eye, session.delay, seen)
    view.scares.update(dt)
    view.oddities.sync(snapshot.oddities, snapshot.powered)
    view.oddities.update(dt, this.time, eye)
    stage.render(dt)

    this.sounds.engine.listener(eye.x, eye.y, eye.z, walker.yaw, walker.pitch)
    this.sounds.update(dt, snapshot, {
      night: snapshot.night, powered: snapshot.powered, tension: this.tension, chased, floor, x: eye.x, z: eye.z,
      room: roomAt(floor, eye.x, eye.z)?.kind ?? 'corridor', stamina: walker.stamina, hidden: self.status === 'hidden',
    }, !present || open ? 0 : monster.floor === floor ? 0.65 : 0.85)
    this.sounds.haunts.sync(snapshot.oddities, (spot) => (spot.floor !== floor ? 0.85 : this.world.clear(floor, { x: eye.x, z: eye.z }, spot, EYE_STANDING) ? 0 : 0.55))
    this.hud.update(dt, { snapshot, self, target, guide: this.guide, turn: this.guide ? turnTowards(walker.body, walker.yaw, this.guide.ahead) : 0, digits: controls.digits, relay: relaySite(snapshot, self.id, this.aired) !== null, stamina: walker.stamina, attacked: this.attack > 0, spectating: self.status === 'dead' ? this.spectated(snapshot, self).name : null })
  }

  private haunt(dt: number, { night, monster, powered }: Snapshot, distance: number, floor: number) {
    this.flickerIn -= dt
    if (this.flickerIn > 0 || night < 2 || !powered || monster.floor !== floor || distance > FLICKER_RANGE * 2 || monster.state === 'absent') return
    this.flickerIn = 1.6 + Math.random() * 3
    if (!this.settings.calm) this.view.building.lamps.disturb(floor as Floor, monster.x, monster.z, 0.25 + Math.random() * 0.4)
  }

  private spectated(snapshot: Snapshot, self: PlayerView) {
    if (self.status !== 'dead' && self.status !== 'left') return self
    return snapshot.players.find(({ status }) => status === 'active' || status === 'hidden') ?? self
  }

  private aim(dt: number, snapshot: Snapshot, self: PlayerView) {
    const { walker } = this
    const { camera } = this.view.stage
    if (this.attack > 0) {
      const { shake } = this.view.scares
      camera.rotation.z = (Math.random() - 0.5) * 0.05 * shake
      return
    }
    const other = this.spectated(snapshot, self)
    let { x, z } = other === self ? walker.body : other
    let height = walker.eye + walker.height
    let { yaw, pitch } = walker
    let lean = 0
    if (other !== self) {
      height = EYE_STANDING
      ;({ yaw, pitch } = other)
    } else if (self.status === 'hidden' && self.locker !== null) {
      const locker = lockers[self.locker]
      walker.yaw = locker.yaw + Math.max(-0.7, Math.min(0.7, wrap(walker.yaw - locker.yaw)))
      walker.pitch = Math.max(-0.4, Math.min(0.4, walker.pitch))
      ;({ yaw, pitch } = walker)
      x = locker.x + Math.sin(locker.yaw) * LOCKER_LEAN
      z = locker.z + Math.cos(locker.yaw) * LOCKER_LEAN
      height = 1.58
    } else if (self.status !== 'active') {
      height = 0.35
      lean = 0.5
    } else if (!this.settings.calm) {
      const swing = walker.phase * Math.PI
      height += Math.abs(Math.sin(swing)) * 0.055 * walker.sway
      lean = Math.sin(swing) * 0.006 * walker.sway
    }
    this.roll += (lean - this.roll) * (1 - Math.exp(-dt * 9))
    const ground = heightAt(other.floor, x, z)
    if (other !== self) {
      camera.position.lerp(watch.set(x, ground + height, z), camera.position.distanceTo(watch) > 6 ? 1 : 1 - Math.exp(-dt * 12))
      yaw = camera.rotation.y - Math.PI + wrap(yaw - camera.rotation.y + Math.PI) * (1 - Math.exp(-dt * 9))
    } else camera.position.set(x, ground + height, z)
    camera.rotation.set(pitch, yaw + Math.PI, this.roll, 'YXZ')
  }

  private obey(session: Session, snapshot: Snapshot, self: PlayerView, target: Target | null) {
    const { controls, walker } = this
    if (target?.kind !== 'keypad') controls.digits = ''
    else if (controls.digits.length >= CODE_DIGITS) {
      if (target.usable) session.act({ ...target.action, digits: controls.digits.slice(0, CODE_DIGITS) })
      controls.digits = ''
    }
    for (const command of controls.commands()) {
      if (command === 'pause') return this.pause(true)
      if (this.paused || this.attack > 0) continue
      if (command === 'jump' && self.status === 'active') walker.jump()
      if (command === 'light') this.light = !this.light
      if (command === 'throw' && self.bag.some(isBottle)) session.act({ type: 'throw', yaw: walker.yaw, pitch: walker.pitch })
      if (command === 'relay') {
        const site = relaySite(snapshot, self.id, this.aired)
        if (site !== null) session.act({ type: 'relay', site })
      }
      if (command !== 'use') continue
      if (this.hud.dismiss()) controls.using = false
      else if (self.status === 'hidden') session.act({ type: 'unhide' })
      else if (target && target.kind !== 'keypad') {
        if (target.kind === 'site' && !target.usable) continue
        session.act(target.action)
        this.holding = isHold(target)
      }
    }
    if (this.holding && !controls.using) {
      this.holding = false
      session.act({ type: 'release' })
    }
  }
}
