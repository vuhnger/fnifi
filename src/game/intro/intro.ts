import { heightAt } from '../../../shared/map/building.ts'
import { EYE_STANDING } from '../../../shared/game/rules.ts'
import type { World } from '../../../shared/map/world.ts'
import type { AudioEngine, LoopHandle } from '../../audio/engine/engine.ts'
import { throbAt } from '../../audio/map/ambience.ts'
import { holdCamera, type Mount } from '../../render/engine/handheld.ts'
import { beamLength, exposureReach } from '../../render/player/beam.ts'
import type { View } from '../../render/view.ts'
import { showBackdrop } from '../backdrop.ts'
import { type Bed, beds, hits } from './cues.ts'
import { INTRO_SECONDS, type ShotName, shotAt } from './shots.ts'
import { type Play, takes } from './takes.ts'

export type Screen = { show(shot: ShotName, age: number, isBlack: boolean): void }

const GROUND = 0
const HEAR_HEIGHT = 1.2
const heartbeats = hits.filter(({ sound }) => sound === 'heartbeat')
const beatAt = (time: number) => Math.max(0, ...heartbeats.map(({ start }) => throbAt(time - start)))

export class Intro {
  private readonly view: View
  private readonly engine: AudioEngine
  private readonly world: World
  private readonly screen: Screen
  private readonly isCalm: boolean
  private readonly loops = new Map<Bed, LoopHandle>()
  private time = 0
  private played = 0
  private shot: ShotName | null = null
  private play: Play = () => ({ isBlack: true })
  private mount: Mount = { x: 0, y: 0, z: 0, pitch: 0, heading: 0 }

  constructor(view: View, engine: AudioEngine, world: World, screen: Screen, isCalm: boolean) {
    this.view = view
    this.engine = engine
    this.world = world
    this.screen = screen
    this.isCalm = isCalm
    engine.hasten([...beds, ...hits].sort((a, b) => a.start - b.start).map(({ sound }) => sound))
    showBackdrop(view)
  }

  update(dt: number) {
    this.time += dt
    if (this.time >= INTRO_SECONDS) return false
    const { name, age } = shotAt(this.time)
    if (name !== this.shot) this.cut(name)
    const move = this.play(age, dt)
    this.film(dt, name, age, move)
    this.sound()
    this.screen.show(name, age, move.isBlack ?? false)
    return true
  }

  end() {
    for (const loop of this.loops.values()) loop.stop(0.4)
    this.loops.clear()
    this.view.touches.clear()
    this.view.scares.clear()
    this.view.phantom.hide()
    this.view.stage.beat = 0
    this.view.stage.resize()
    showBackdrop(this.view)
    this.screen.show('end', INTRO_SECONDS, true)
  }

  private cut(name: ShotName) {
    const { stage, phantom, touches, items, building } = this.view
    const { x, z, yaw, pitch = 0, eye = EYE_STANDING, isDark = false, stage: prepare } = takes[name]
    this.shot = name
    this.mount = { x, y: heightAt(GROUND, x, z) + eye, z, pitch, heading: yaw + Math.PI }
    phantom.hide()
    touches.clear()
    items.sync([])
    building.entrances.open = false
    for (const part of [building.lamps, building.landmarks]) part.setPower(!isDark)
    this.play = prepare(this.view)
    holdCamera(stage.camera, this.mount, this.time, {})
    stage.snap()
  }

  private film(dt: number, name: ShotName, age: number, move: ReturnType<Play>) {
    const { stage, building, items, touches, scares, phantom } = this.view
    const { camera } = stage
    const { yaw, fov, pitch = 0 } = takes[name]
    const { beam = 0, dread = 0, shake = 0 } = move
    if (camera.fov !== fov) {
      camera.fov = fov
      camera.updateProjectionMatrix()
    }
    holdCamera(camera, this.mount, age, { ...move, shake: this.isCalm ? 0 : shake })
    stage.beam = this.isCalm && beam > 0 ? 1 : beam
    stage.dread = dread
    stage.beat = this.isCalm ? 0 : beatAt(this.time)
    stage.throw = exposureReach(beamLength(this.world, GROUND, camera.position, yaw + (move.turn ?? 0), pitch), phantom.body.distanceAhead(camera))
    building.update(dt, GROUND, camera.position)
    items.update(camera.position)
    touches.update(dt, camera.position)
    scares.update(dt)
    this.view.render(dt)
  }

  private sound() {
    const { engine, time } = this
    const { x, y, z } = this.view.stage.camera.position
    engine.listener(x, y, z, this.mount.heading - Math.PI, this.mount.pitch)
    for (; this.played < hits.length && hits[this.played].start <= time; this.played++) {
      const { sound, gain, rate, at } = hits[this.played]
      engine.play(sound, { gain, rate, ...(at && { ...at, y: HEAR_HEIGHT }) })
    }
    for (const bed of beds) {
      const isDue = time >= bed.start && time < bed.start + bed.seconds
      const loop = this.loops.get(bed)
      if (isDue && !loop) this.loops.set(bed, engine.loop(bed.sound, { gain: bed.gain, rate: bed.rate, ...(bed.at && { x: bed.at.x, z: bed.at.z, y: HEAR_HEIGHT }) }))
      if (isDue || !loop) continue
      loop.stop(0.4)
      this.loops.delete(bed)
    }
  }
}
