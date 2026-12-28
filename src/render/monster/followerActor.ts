import * as THREE from 'three'
import { heightAt } from '../../../shared/map/building.ts'
import { EYE_STANDING } from '../../../shared/game/rules.ts'
import type { Snapshot } from '../../../shared/game/state.ts'
import type { Cast } from '../characters/character.ts'
import { VISIBLE_DISTANCE, place } from '../characters/motion.ts'
import { type Pose, Track } from '../engine/track.ts'
import { Follower } from './follower.ts'

export class FollowerActor {
  readonly body: Follower
  private track = new Track()
  private readonly watched = new THREE.Vector3()

  constructor(assets: Cast) {
    this.body = new Follower(assets)
    this.body.root.visible = false
  }

  push({ time, follower }: Snapshot) {
    if (follower) this.track.push(time, follower)
    else this.track = new Track()
  }

  pose(view: Pose, eye: THREE.Vector3) {
    const { body } = this
    place(body.root, view)
    body.root.visible = true
    body.act('lit')
    body.watch(eye)
    body.update(0)
  }

  update(dt: number, { follower, players }: Snapshot, time: number, eye: THREE.Vector3) {
    const { body } = this
    const pose = follower && this.track.at(time)
    body.root.visible = false
    if (!follower || !pose) return
    place(body.root, pose)
    body.root.visible = body.root.position.distanceTo(eye) < VISIBLE_DISTANCE.monster
    if (!body.root.visible) return
    const victim = players.find(({ id }) => id === follower.target)
    const isHeld = follower.state === 'lit' || !victim
    body.act(follower.state)
    body.watch(isHeld ? eye : this.watched.set(victim.x, heightAt(victim.floor, victim.x, victim.z) + EYE_STANDING, victim.z))
    body.update(dt, pose.speed)
  }
}
