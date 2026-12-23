import * as THREE from 'three'
import type { Floor } from '../../shared/building.ts'
import type { Watcher } from '../../shared/glimpse.ts'
import { RestlessDetails } from './areas/restlessDetails.ts'
import { Screens } from './areas/screens.ts'
import type { Assets } from './assets.ts'
import type { Stage } from './stage.ts'

export class Areas {
  readonly root = new THREE.Group()
  private readonly details = new RestlessDetails()
  private readonly screens: Screens

  constructor(assets: Assets) {
    this.screens = new Screens(assets)
    this.root.add(this.details.root, this.screens.root)
  }

  setNight(night: number, players: number) {
    this.details.setNight(night, players)
    this.screens.cue.setNight()
  }

  update(dt: number, floor: Floor, eye: THREE.Vector3, isCalm: boolean, watchers: readonly Watcher[]) {
    this.details.update(dt, floor, watchers)
    this.screens.update(dt, floor, eye, isCalm)
  }

  shoot(stage: Stage) {
    this.screens.shoot(stage)
  }
}
