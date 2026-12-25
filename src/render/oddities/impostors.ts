import * as THREE from 'three'
import { type Look, seatLook } from '../../../shared/player/look.ts'
import type { FigureView } from '../../../shared/oddities/depths.ts'
import { DEPTHS } from '../../../shared/game/rules.ts'
import type { Snapshot } from '../../../shared/game/state.ts'
import { approach, wrapAngle } from '../../../shared/common/math.ts'
import type { Cast } from '../characters/character.ts'
import { type Footfall, Stride, gaitOf, isRunning, lay, place } from '../characters/motion.ts'
import { Track } from '../engine/track.ts'
import { type Label, createLabel, removeLabel } from '../player/label.ts'
import { Wearer } from '../player/wearer.ts'

const LABEL_HEIGHT = 2.02
const NECK_LENGTH = 1.6
const TURN_RATE = 3
const VISIBLE_RANGE = 40

class Impostor {
  readonly root = new THREE.Group()
  private readonly cast: Cast
  private readonly neck = new THREE.Vector3()
  private readonly stride = new Stride()
  private track = new Track()
  private wearer!: Wearer
  private label: Label | null = null
  private look: Look | null = null
  private name = ''
  private yaw = 0
  id = 0

  constructor(cast: Cast) {
    this.cast = cast
    this.root.visible = false
    this.dress(seatLook(0), '')
  }

  dress(look: Look, name: string) {
    if (look === this.look && name === this.name) return
    this.look = look
    this.name = name
    this.wearer?.root.removeFromParent()
    this.wearer?.dispose()
    if (this.label) removeLabel(this.label)
    this.wearer = new Wearer(this.cast, look)
    this.neck.copy(this.wearer.bone('Head').position).multiplyScalar(NECK_LENGTH)
    this.label = createLabel(name, LABEL_HEIGHT)
    this.root.add(this.wearer.root, this.label)
  }

  meet({ id, yaw }: FigureView) {
    if (id === this.id) return
    this.id = id
    this.yaw = yaw
    this.track = new Track()
  }

  push(time: number, view: FigureView) {
    this.track.push(time, view)
  }

  update(dt: number, { mood }: FigureView, time: number, eye: THREE.Vector3, onStep: (footfall: Footfall) => void) {
    const pose = this.track.at(time)
    this.root.visible = pose !== null && Math.hypot(pose.x - eye.x, pose.z - eye.z) < VISIBLE_RANGE
    if (!pose) return
    this.yaw = wrapAngle(this.yaw + wrapAngle(pose.yaw - this.yaw) * approach(dt, TURN_RATE))
    place(this.root, { ...pose, yaw: this.yaw })
    const isLying = mood === 'lure'
    lay(this.wearer.root, isLying)
    this.label!.visible = !isLying
    this.wearer.play(isLying ? 'idle' : gaitOf(pose.speed, false))
    this.wearer.update(isLying ? 0 : dt, pose.speed)
    if (mood !== 'still') this.wearer.bone('Head').position.copy(this.neck)
    if (!isLying && this.stride.step(pose.speed * dt, isRunning(pose.speed) ? 1.25 : 0.78)) onStep({ monster: false, x: pose.x, y: this.root.position.y, z: pose.z, speed: pose.speed })
  }
}

export class Impostors {
  readonly root = new THREE.Group()
  private readonly pool: Impostor[]
  private readonly onStep: (footfall: Footfall) => void

  constructor(cast: Cast, onStep: (footfall: Footfall) => void) {
    this.onStep = onStep
    this.pool = Array.from({ length: DEPTHS.figures.most }, () => new Impostor(cast))
    this.root.add(...this.pool.map((impostor) => impostor.root))
  }

  push({ time, depths }: Snapshot) {
    for (const view of depths?.figures ?? []) this.pool.find(({ id }) => id === view.id)?.push(time, view)
  }

  seat({ depths, players }: Snapshot) {
    const figures = depths?.figures ?? []
    const free = this.pool.filter(({ id }) => !figures.some((view) => view.id === id))
    for (const view of figures) {
      if (this.pool.some(({ id }) => id === view.id)) continue
      const copied = players.find(({ id }) => id === view.player)
      const impostor = free.shift()
      if (!impostor || !copied) continue
      impostor.dress(copied.look, copied.name)
      impostor.meet(view)
    }
  }

  update(dt: number, { depths }: Snapshot, time: number, eye: THREE.Vector3) {
    for (const impostor of this.pool) {
      const view = depths?.figures.find(({ id }) => id === impostor.id)
      if (view) impostor.update(dt, view, time, eye, this.onStep)
      else impostor.root.visible = false
    }
  }
}
