import * as THREE from 'three'
import { CEILING_HEIGHT, type Floor, FLOOR_HEIGHT, heightAt } from '../../../shared/map/building.ts'
import { props } from '../../../shared/map/furniture/furniture.ts'
import { distance } from '../../../shared/common/math.ts'
import { pick } from '../../../shared/common/rng.ts'
import { SCARE } from '../../../shared/game/rules.ts'
import type { GameEvent } from '../../../shared/game/state.ts'
import type { Effects } from '../engine/effects.ts'
import type { Building } from '../map/building.ts'
import type { Pantemannen } from './pantemannen.ts'
import { type Variant, variants } from './variants.ts'

export type Scare = Extract<GameEvent, { type: 'scare' }>

const ESCAPE = 1.2
const FLIGHT_SPEED = 3.6
const corner = new THREE.Vector3()
const toward = new THREE.Vector3()
const randomVariant = () => pick(Math.random, variants)

export class Sights {
  readonly glow = new THREE.PointLight(0xa9d4e8, 0, 7, 1.6)
  readonly screens: THREE.Mesh[]
  private readonly ghost: Pantemannen
  private readonly building: Building
  private readonly effects: Effects

  constructor(ghost: Pantemannen, building: Building, effects: Effects) {
    this.ghost = ghost
    this.building = building
    this.effects = effects
    const screen = new THREE.PlaneGeometry(0.53, 0.315)
    const lit = new THREE.MeshBasicMaterial({ color: 0xcfe6ee, side: THREE.DoubleSide })
    this.screens = Array.from({ length: 6 }, () => new THREE.Mesh(screen, lit))
    for (const mesh of this.screens) mesh.visible = false
  }

  play(scare: Scare, camera: THREE.Camera) {
    const { kind, floor, x, z, ref } = scare
    const eye = camera.position
    if (kind === 'phantom' || kind === 'window') this.stand(scare, eye, kind === 'window' ? 3 : 1.9)
    else if (kind === 'behind') this.wait(scare, camera)
    else if (kind === 'ceiling') this.cling(scare, camera)
    else if (kind === 'rush') this.rush(scare, eye)
    else if (kind === 'monitors') this.wake(ref)
    else if (kind === 'flicker') this.building.lamps.disturb(floor, x, z, 2.4)
    else if (kind === 'uproar') this.disturbAround(eye, 4.5)
  }

  private summon(variant: Variant, floor: Floor, x: number, z: number, yaw: number) {
    this.ghost.become(variant)
    this.ghost.crawl(0)
    this.ghost.root.visible = true
    this.ghost.root.position.set(x, heightAt(floor, x, z), z)
    this.ghost.root.rotation.set(0, yaw, 0)
  }

  private readonly hide = () => {
    this.ghost.root.visible = false
  }

  private readonly vanish = () => {
    this.disturbAround(this.ghost.root.position, 0.9)
    this.hide()
  }

  private disturbAround({ x, y, z }: THREE.Vector3, seconds: number) {
    this.building.lamps.disturb(Math.floor((y + 0.1) / FLOOR_HEIGHT), x, z, seconds)
  }

  private measureDistance(eye: THREE.Vector3) {
    return distance(this.ghost.root.position, eye)
  }

  private stand({ floor, x, z, yaw }: Scare, eye: THREE.Vector3, seconds: number) {
    this.summon(randomVariant(), floor, x, z, yaw)
    this.ghost.play('idle', 0)
    this.ghost.glint(0.9)
    this.effects.add(seconds, (dt) => {
      this.ghost.watch(eye)
      this.ghost.update(dt)
    }, this.vanish)
  }

  private wait({ floor, x, z, yaw }: Scare, camera: THREE.Camera) {
    this.summon(randomVariant(), floor, x, z, yaw)
    this.ghost.play('idle', 0)
    this.ghost.glint(0.6)
    let seen = 0
    this.effects.add(14, (dt) => {
      const gap = this.measureDistance(camera.position)
      this.ghost.watch(camera.position)
      this.ghost.update(dt)
      if (this.ghost.isInView(camera)) seen += dt
      return seen > 0.45 || gap < 0.9 || gap > 9
    }, this.vanish)
  }

  private cling({ floor, x, z, yaw }: Scare, camera: THREE.Camera) {
    this.summon(randomVariant(), floor, x, z, yaw)
    this.ghost.play('idle', 0)
    this.ghost.glint(0.9)
    this.ghost.crawl(1, CEILING_HEIGHT)
    let seen = 0
    let travelled = 0
    this.effects.add(14, (dt) => {
      if (this.ghost.isInView(camera)) seen += dt
      const isFleeing = seen > 0.8 || this.measureDistance(camera.position) < 3.5
      const speed = isFleeing ? FLIGHT_SPEED : 0
      travelled += speed * dt
      this.ghost.root.position.set(x - Math.sin(yaw) * travelled, heightAt(floor, x, z), z - Math.cos(yaw) * travelled)
      this.ghost.watch(camera.position)
      this.ghost.update(dt, -speed)
      return travelled >= SCARE.flight
    }, this.vanish)
  }

  private rush({ floor, x, z, yaw }: Scare, eye: THREE.Vector3) {
    this.summon('gape', floor, x, z, yaw)
    this.ghost.play('run', 0)
    this.ghost.mouth = 1
    this.ghost.glint(1)
    this.building.lamps.disturb(floor, x, z, 2)
    this.effects.add(3, (dt) => {
      const { root } = this.ghost
      toward.copy(eye).sub(root.position).setY(0)
      root.rotation.y = Math.atan2(toward.x, toward.z)
      root.position.addScaledVector(toward.normalize(), dt * 9)
      this.ghost.watch(eye)
      this.ghost.update(dt, 9)
      return this.measureDistance(eye) < ESCAPE
    }, this.hide)
  }

  private wake(ref: number) {
    const first = props.find((prop) => prop.id === ref)
    if (!first) return
    const nearby = props
      .filter((prop) => prop.model === first.model && prop.floor === first.floor)
      .sort((a, b) => distance(a, first) - distance(b, first))
    this.screens.forEach((mesh, index) => {
      const prop = nearby[index]
      if (!prop || distance(prop, first) > 6) return
      mesh.visible = true
      mesh.position.set(0, 0.292, -0.026).applyAxisAngle(THREE.Object3D.DEFAULT_UP, prop.yaw)
      mesh.position.add(corner.set(prop.x, prop.floor * FLOOR_HEIGHT + prop.y, prop.z))
      mesh.rotation.y = prop.yaw + Math.PI
    })
    this.glow.position.set(first.x - Math.sin(first.yaw), first.floor * FLOOR_HEIGHT + 1.3, first.z - Math.cos(first.yaw))
    this.effects.add(4.5, (_, left) => {
      this.glow.intensity = left > 4.2 && left % 0.1 > 0.05 ? 0 : 7
    }, () => {
      this.glow.intensity = 0
      for (const mesh of this.screens) mesh.visible = false
    })
  }
}
