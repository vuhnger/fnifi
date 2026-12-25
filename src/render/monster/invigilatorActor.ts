import type * as THREE from 'three'
import type { Snapshot } from '../../../shared/game/state.ts'
import type { Cast } from '../characters/character.ts'
import { VISIBLE_DISTANCE, place } from '../characters/motion.ts'
import { Track } from '../engine/track.ts'
import { Invigilator } from './invigilator.ts'


export class InvigilatorActor {
  readonly body: Invigilator
  private readonly track = new Track()

  constructor(assets: Cast) {
    this.body = new Invigilator(assets)
    this.body.root.visible = false
  }

  push({ time, invigilator }: Snapshot) {
    if (invigilator) this.track.push(time, invigilator)
  }

  update(dt: number, { invigilator }: Snapshot, time: number, eye: THREE.Vector3) {
    const { body } = this
    const pose = invigilator && this.track.at(time)
    body.root.visible = false
    if (!invigilator || !pose) return
    place(body.root, pose)
    body.root.visible = body.root.position.distanceTo(eye) < VISIBLE_DISTANCE.monster
    body.act(invigilator.state)
    if (body.root.visible) body.update(dt, pose.speed)
  }
}
