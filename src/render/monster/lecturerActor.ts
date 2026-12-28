import * as THREE from 'three'
import type { LecturerView, PlayerView, Snapshot } from '../../../shared/game/state.ts'
import { VISIBLE_DISTANCE, place } from '../characters/motion.ts'
import type { Assets } from '../engine/assets.ts'
import { Track } from '../engine/track.ts'
import { groundAt } from '../../../shared/map/world.ts'
import { Professor } from './professor.ts'

const EYE_HEIGHT = 1.55

export class LecturerActor {
  readonly body: Professor
  private readonly track = new Track()
  private readonly watched = new THREE.Vector3()

  constructor(assets: Assets) {
    this.body = new Professor(assets)
    this.clear()
  }

  clear() {
    this.body.root.visible = false
  }

  push({ time, lecturer }: Snapshot) {
    if (lecturer) this.track.push(time, lecturer)
  }

  update(dt: number, { lecturer, players }: Snapshot, time: number, eye: THREE.Vector3, selfId: string) {
    const { body } = this
    const pose = lecturer ? this.track.at(time) : null
    this.clear()
    if (!lecturer || !pose) return
    place(body.root, pose)
    body.root.visible = lecturer.state !== 'leave' && body.root.position.distanceTo(eye) < VISIBLE_DISTANCE.monster
    if (!body.root.visible) return
    body.act(lecturer.state)
    body.watch(lecturer.state === 'write' ? null : this.lookAt(lecturer, players, eye, selfId))
    body.glaze(eye)
    body.update(dt, pose.speed)
  }

  private lookAt({ target }: LecturerView, players: readonly PlayerView[], eye: THREE.Vector3, selfId: string) {
    const player = target === selfId ? undefined : players.find(({ id }) => id === target)
    return player ? this.watched.set(player.x, groundAt(player.floor, player.x, player.z) + EYE_HEIGHT, player.z) : eye
  }
}
