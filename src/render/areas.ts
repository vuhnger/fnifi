import * as THREE from 'three'
import type { Floor } from '../../shared/building.ts'
import { Screens } from './areas/screens.ts'
import type { Assets } from './assets.ts'
import type { Stage } from './stage.ts'

export class Areas {
  readonly root = new THREE.Group()
  private readonly screens: Screens

  constructor(assets: Assets) {
    this.screens = new Screens(assets)
    this.root.add(this.screens.root)
  }

  setNight() {
    this.screens.cue.setNight()
  }

  update(dt: number, floor: Floor, eye: THREE.Vector3, isCalm: boolean) {
    this.screens.update(dt, floor, eye, isCalm)
  }

  shoot(stage: Stage) {
    this.screens.shoot(stage)
  }
}
