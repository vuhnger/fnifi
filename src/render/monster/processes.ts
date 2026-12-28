import * as THREE from 'three'
import type { Snapshot } from '../../../shared/game/state.ts'
import { FLOOR_HEIGHT } from '../../../shared/map/building.ts'
import { REPLICA_FLOOR } from '../../../shared/map/terminals.ts'
import type { ProcessView } from '../../../shared/monster/process.ts'
import type { Cast } from '../characters/character.ts'
import { place } from '../characters/motion.ts'
import { getFloorLevel } from '../engine/shapes.ts'
import { Track } from '../engine/track.ts'
import { ProcessBody } from './processBody.ts'

const MOST_PROCESSES = 6
const AFTERIMAGES = [
  { lag: 0.21, behind: 0.1, aside: 0.055, turn: 0.16 },
  { lag: 0.43, behind: 0.19, aside: -0.075, turn: -0.24 },
]
const FIRST_STEP = 0.9
const MOVING = 0.05

class ProcessActor {
  readonly root = new THREE.Group()
  private readonly body: ProcessBody
  private readonly afterimages: ProcessBody[]
  private readonly track = new Track()
  private isRunning = false
  private resumes = 0

  constructor(assets: Cast, order: number) {
    this.body = new ProcessBody(assets)
    this.afterimages = AFTERIMAGES.map(({ behind, aside, turn }) => {
      const image = new ProcessBody(assets).keepLimbs()
      image.root.position.set(aside, 0, -behind)
      image.root.rotation.y = turn
      return image
    })
    this.root.add(this.body.root, ...this.afterimages.map(({ root }) => root))
    this.bodies.forEach((body, index) => {
      body.play('run', 0)
      body.update(FIRST_STEP + order * 0.37 - (index ? AFTERIMAGES[index - 1].lag : 0), 1)
      body.punch(order + index)
    })
    this.root.visible = false
  }

  private get bodies() {
    return [this.body, ...this.afterimages]
  }

  push(time: number, { x, z, yaw, speed }: ProcessView) {
    this.track.push(time, { floor: REPLICA_FLOOR, x, y: getFloorLevel(REPLICA_FLOOR), z, yaw, speed })
  }

  distanceAhead(camera: THREE.Camera) {
    return this.root.visible ? this.body.distanceAhead(camera) : Infinity
  }

  update(dt: number, time: number, strike: number, eye: THREE.Vector3) {
    const pose = this.track.at(time)
    this.root.visible = pose !== null
    if (!pose) return
    place(this.root, pose)
    const isRunning = pose.speed > MOVING || strike > 0
    if (isRunning && !this.isRunning) this.bodies.forEach((body, index) => body.punch(++this.resumes * 3 + index))
    this.isRunning = isRunning
    if (!isRunning) return
    for (const body of this.bodies) {
      body.update(dt, Math.max(pose.speed, 1))
      body.stretchArms(eye, strike)
    }
  }
}

export class Processes {
  readonly root = new THREE.Group()
  private readonly actors: ProcessActor[]

  constructor(assets: Cast) {
    this.actors = Array.from({ length: MOST_PROCESSES }, (_, order) => new ProcessActor(assets, order))
    this.root.add(...this.actors.map(({ root }) => root))
    this.root.visible = false
  }

  push({ time, descent: { run } }: Pick<Snapshot, 'time' | 'descent'>) {
    run?.processes.forEach((process, index) => this.actors[index].push(time, process))
  }

  update(dt: number, { descent: { run } }: Pick<Snapshot, 'descent'>, time: number, eye: THREE.Vector3) {
    this.root.visible = run !== null && Math.abs(eye.y - getFloorLevel(REPLICA_FLOOR)) < FLOOR_HEIGHT
    if (!this.root.visible) return
    this.actors.forEach((actor, index) => {
      const process = run?.processes[index]
      if (process) actor.update(dt, time, process.strike, eye)
      else actor.root.visible = false
    })
  }

  distanceAhead(camera: THREE.Camera) {
    return this.root.visible ? Math.min(...this.actors.map((actor) => actor.distanceAhead(camera))) : Infinity
  }
}
