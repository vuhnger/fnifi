import * as THREE from 'three'
import type { Snapshot } from '../../../shared/game/state.ts'
import { DRAINED_LOOK, type Look, lookParts } from '../../../shared/player/look.ts'
import type { Cast } from '../characters/character.ts'
import { place } from '../characters/motion.ts'
import { Track } from '../engine/track.ts'
import { NAME_HEIGHT, type Label, createLabel, removeLabel } from '../player/label.ts'
import { Possessed } from './possessed.ts'

const VISIBLE_DISTANCE = 46

export class PossessedActor {
  readonly root = new THREE.Group()
  private readonly assets: Cast
  private readonly track = new Track()
  private body: Possessed
  private worn: Look = DRAINED_LOOK
  private plate: Label | null = null
  private name = ''

  constructor(assets: Cast) {
    this.assets = assets
    this.body = this.dress(DRAINED_LOOK)
    this.clear()
  }

  clear() {
    this.root.visible = false
  }

  distanceAhead(camera: THREE.Camera) {
    return this.root.visible ? this.body.distanceAhead(camera) : Infinity
  }

  wear(look: Look) {
    if (lookParts.every((part) => look[part] === this.worn[part])) return
    this.body.root.removeFromParent()
    this.body.dispose()
    this.worn = look
    this.body = this.dress(look)
  }

  private dress(look: Look) {
    const body = new Possessed(this.assets, look)
    this.root.add(body.root)
    return body
  }

  private tag(name: string) {
    if (this.plate && this.name === name) return
    if (this.plate) removeLabel(this.plate)
    this.name = name
    this.plate = createLabel(name, NAME_HEIGHT)
    this.root.add(this.plate)
  }

  push({ time, possession }: Snapshot) {
    if (possession) this.track.push(time, possession)
  }

  update(dt: number, { possession, players }: Snapshot, time: number, eye: THREE.Vector3, watchedId: string) {
    const pose = possession && this.track.at(time)
    const isOwn = players.some(({ id, taken }) => id === watchedId && taken === 'possessed')
    this.root.visible = false
    if (!possession || !pose || isOwn) return
    this.wear(possession.look)
    this.tag(possession.name)
    place(this.root, pose)
    this.root.visible = this.root.position.distanceTo(eye) < VISIBLE_DISTANCE
    this.body.act(possession.state)
    if (this.root.visible) this.body.update(dt, pose.speed)
  }
}
