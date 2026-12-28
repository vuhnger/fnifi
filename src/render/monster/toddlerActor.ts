import * as THREE from 'three'
import { distance } from '../../../shared/common/math.ts'
import { EYE_STANDING, TODDLER } from '../../../shared/game/rules.ts'
import type { PlayerView, Snapshot, ToddlerView } from '../../../shared/game/state.ts'
import { groundAt } from '../../../shared/map/world.ts'
import type { Cast } from '../characters/character.ts'
import { VISIBLE_DISTANCE, place } from '../characters/motion.ts'
import { type Pose, Track } from '../engine/track.ts'
import { ToddlerFigure } from './toddler.ts'

const WAIST = 1

export class ToddlerActor {
  readonly body: ToddlerFigure
  private track = new Track()
  private last: Pose | null = null
  private readonly watched = new THREE.Vector3()
  private readonly held = new THREE.Vector3()

  constructor(cast: Cast) {
    this.body = new ToddlerFigure(cast)
    this.clear()
  }

  clear() {
    this.body.root.visible = false
    if (this.last) this.track = new Track()
    this.last = null
  }

  push({ time, finale }: Snapshot) {
    if (finale?.scene?.kind === 'toddler') this.track.push(time, { ...finale.scene, speed: 0 })
  }

  update(dt: number, { finale, players }: Snapshot, time: number, eye: THREE.Vector3, watchedId: string) {
    const scene = finale?.scene
    const pose = scene?.kind === 'toddler' ? this.track.at(time) : null
    if (scene?.kind !== 'toddler' || !pose) return this.clear()
    const { body } = this
    const isNew = this.last === null
    const speed = this.last && dt > 0 ? distance(this.last, pose) / dt : 0
    this.last = pose
    place(body.root, pose)
    body.root.visible = body.root.position.distanceTo(eye) < VISIBLE_DISTANCE.monster
    if (!body.root.visible) return
    this.act(scene, players, eye, watchedId)
    if (isNew) body.settle()
    body.update(dt, speed)
  }

  private act(scene: ToddlerView, players: readonly PlayerView[], eye: THREE.Vector3, watchedId: string) {
    const victim = players.find(({ id }) => id === scene.target)
    const target = victim ?? players.filter(({ status, floor }) => status === 'active' && floor === scene.floor).sort((one, other) => distance(one, scene) - distance(other, scene))[0]
    if (target?.id === watchedId) this.watched.copy(eye)
    else if (target) this.watched.set(target.x, groundAt(target.floor, target.x, target.z) + target.height + EYE_STANDING, target.z)
    const isHeld = victim?.taken === 'lifted'
    if (isHeld) this.held.copy(this.watched).setY(this.watched.y - EYE_STANDING + WAIST)
    this.body.act(scene.mood, scene.z > TODDLER.gate.z, target && distance(target, scene) < TODDLER.sight ? this.watched : null, isHeld ? this.held : null)
  }
}
