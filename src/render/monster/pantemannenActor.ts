import * as THREE from 'three'
import { FLOOR_HEIGHT, heightAt } from '../../../shared/map/building.ts'
import { getSpot } from '../../../shared/monster/crawler.ts'
import { gestureAt } from '../../../shared/monster/gestures.ts'
import { clamp, distance, wrapAngle } from '../../../shared/common/math.ts'
import type { Snapshot } from '../../../shared/game/state.ts'
import { perform } from '../characters/acting.ts'
import type { Bike } from '../characters/bike.ts'
import { type Footfall, Stride, VISIBLE_DISTANCE, aimAhead, place } from '../characters/motion.ts'
import { type Pose, Track } from '../engine/track.ts'
import { Spider } from './forms/spider.ts'
import { strideAt } from './movement/movement.ts'
import type { Wardrobe } from './forms/wardrobe.ts'
import { pickVariant } from './variants.ts'

const UNSEEN_SECONDS = 9
const HEAD_BEAM = 34
const RISE = { near: 1.4, far: 2.8 }

export const gallopNear = (gap: number) => THREE.MathUtils.smoothstep(gap, RISE.near, RISE.far)

export const treads = ({ riding, cling, form }: Pick<Snapshot['monster'], 'riding' | 'cling' | 'form'>) => !riding && cling <= 0 && form === 'man'

export class PantemannenActor {
  private readonly wardrobe: Wardrobe
  private readonly bike: Bike
  private readonly lamp: THREE.SpotLight
  private readonly onStep: (footfall: Footfall) => void
  private readonly track = new Track()
  private readonly stride = new Stride()
  private monster: ReturnType<Wardrobe['wear']>
  private visit = 0
  private unseen = 0
  private lean = 0
  private away = true
  private clinging = 0
  private height = 0

  constructor(wardrobe: Wardrobe, bike: Bike, lamp: THREE.SpotLight, onStep: (footfall: Footfall) => void) {
    this.wardrobe = wardrobe
    this.monster = wardrobe.man
    this.bike = bike
    this.lamp = lamp
    this.onStep = onStep
  }

  clear() {
    this.monster.root.visible = this.bike.root.visible = false
  }

  push({ time, monster }: Snapshot) {
    this.track.push(time, monster.side ? { ...monster, y: getSpot(monster, monster.cling).y } : monster)
  }

  distanceAhead(camera: THREE.Camera) {
    return this.monster.distanceAhead(camera)
  }

  update(dt: number, { night, monster: view, bike: parked, players }: Snapshot, time: number, eye: THREE.Vector3, isSeen: boolean) {
    const pose = this.track.at(time) ?? view
    const isGone = view.state === 'absent'
    const isRiding = view.riding && !isGone
    this.monster = this.wardrobe.wear(view.form, view.breed)
    this.disguise(dt, night, isGone, isSeen)
    this.monster.root.visible = !isGone
    const prey = view.isGalloping && players.find(({ id }) => id === view.target)
    this.wardrobe.man.gallop = prey ? gallopNear(distance(prey, pose)) : 0
    if (isRiding) this.ride(dt, pose)
    else this.park(parked)
    this.bike.loot(parked.isLooted)
    this.bike.root.visible = this.bike.root.position.distanceTo(eye) < VISIBLE_DISTANCE.monster && Math.abs(this.bike.root.position.y - eye.y) < FLOOR_HEIGHT + 1.4
    this.lamp.intensity = isRiding ? HEAD_BEAM : 0
    this.bike.shine(isRiding ? 1 : 0)
    if (!isGone) this.move(dt, view, pose, time, eye, isSeen)
  }

  private disguise(dt: number, night: number, isGone: boolean, isSeen: boolean) {
    this.unseen = isSeen ? 0 : this.unseen + dt
    if ((this.away && !isGone) || (night >= 3 && this.unseen > UNSEEN_SECONDS)) {
      this.visit++
      this.unseen = 0
      this.wardrobe.man.become(pickVariant(night, this.visit))
    }
    this.away = isGone
  }

  private ride(dt: number, pose: Pose) {
    const { bike } = this
    const before = bike.root.rotation.y
    place(bike.root, pose)
    this.lean += (clamp(wrapAngle(pose.yaw - before) / Math.max(dt, 0.008) / 3, -0.5, 0.5) - this.lean) * Math.min(1, dt * 6)
    bike.root.rotation.z = -this.lean * 0.35
    bike.steer(this.lean)
    bike.roll(pose.speed * dt, true)
  }

  private park({ floor, x, z, yaw }: Snapshot['bike']) {
    this.bike.root.position.set(x, heightAt(floor, x, z), z)
    this.bike.root.rotation.set(0, yaw, 0.13)
    this.bike.steer(0.4)
  }

  private move(dt: number, view: Snapshot['monster'], pose: Pose, time: number, eye: THREE.Vector3, isSeen: boolean) {
    const { monster, bike, lamp } = this
    this.clinging += ((view.cling >= 0 ? 1 : 0) - this.clinging) * Math.min(1, dt * 7)
    this.height += (Math.max(0, view.cling) - this.height) * Math.min(1, dt * 9)
    monster.crawl(this.clinging < 0.02 ? 0 : this.clinging, this.height, pose.floor)
    if (monster instanceof Spider) monster.side = view.side ?? 'up'
    monster.root.rotation.z = view.riding ? bike.root.rotation.z : 0
    monster.gesticulation.follow(gestureAt(time, view), dt)
    if (perform(monster, view, pose, dt, eye, isSeen) && view.riding) monster.ride(bike)
    if (view.riding) {
      bike.lamp.getWorldPosition(lamp.position)
      aimAhead(lamp, pose.yaw, 0.6)
    }
    if (treads(view) && this.stride.step(pose.speed * dt, strideAt(pose.speed) / 2)) this.onStep({ monster: true, x: pose.x, y: monster.root.position.y + this.height, z: pose.z, speed: pose.speed })
  }
}
