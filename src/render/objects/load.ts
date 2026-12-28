import * as THREE from 'three'
import { heightAt } from '../../../shared/map/building.ts'
import type { ObjectiveView } from '../../../shared/game/state.ts'
import { isCarriedLoad } from '../../../shared/objectives/sites.ts'
import { flicker } from '../engine/shapes.ts'
import { GRIP } from '../player/friend.ts'
import { createTerminal, glowScreen } from './terminal.ts'

const CLOSENESS = 0.6
const IN_VIEW = new THREE.Vector3(0, -0.6, -0.46).multiplyScalar(CLOSENESS)
const facing = new THREE.Euler(0, 0, 0, 'YXZ')

export class Load {
  readonly root = createTerminal()

  constructor() {
    this.root.visible = false
  }

  update(objective: ObjectiveView | null, watched: string, camera: THREE.Camera, armsOf: (player: string) => THREE.Object3D | undefined, time: number) {
    const load = objective?.sites.find(({ kind }) => kind === 'load')
    this.root.visible = load !== undefined
    if (!load) return
    glowScreen(0.55 + flicker(time) * 0.35)
    if (isCarriedLoad(load)) {
      if (load.holder === watched) return this.holdBefore(camera)
      const arms = armsOf(load.holder!)
      if (arms) return this.placeInArms(arms)
    }
    this.root.scale.setScalar(1)
    this.root.rotation.set(0, load.yaw, 0)
    this.root.position.set(load.x, heightAt(load.floor, load.x, load.z), load.z)
  }

  private holdBefore(camera: THREE.Camera) {
    facing.setFromQuaternion(camera.quaternion, 'YXZ')
    this.root.scale.setScalar(CLOSENESS)
    this.root.rotation.set(-0.12, facing.y, 0, 'YXZ')
    this.root.position.copy(IN_VIEW).applyAxisAngle(THREE.Object3D.DEFAULT_UP, facing.y).add(camera.position)
  }

  private placeInArms(arms: THREE.Object3D) {
    arms.updateWorldMatrix(true, false)
    this.root.scale.setScalar(1)
    this.root.rotation.set(0, arms.rotation.y + Math.PI, 0)
    arms.localToWorld(this.root.position.set(0, GRIP.height, GRIP.reach))
  }
}
