import * as THREE from 'three'
import { decayNight } from '../../../../shared/oddities/distortion.ts'
import type { Watcher } from '../../../../shared/oddities/glimpse.ts'
import { Arrangements } from './arrangements.ts'
import { Clipboards } from './clipboards.ts'
import { Clocks } from './clocks.ts'
import { RestlessDetails } from './restlessDetails.ts'
import { Screens } from './screens.ts'
import { SecondTorch } from './secondTorch.ts'
import type { Assets } from '../../engine/assets.ts'
import type { Stage } from '../../engine/stage.ts'

type Moment = { watched: Watcher; watchers: readonly Watcher[]; eye: THREE.Vector3; beam: number; isCalm: boolean }

export class Areas {
  readonly root = new THREE.Group()
  readonly arrangements: Arrangements
  private readonly details: RestlessDetails
  private readonly clocks: Clocks
  private readonly screens: Screens
  private readonly clipboards = new Clipboards()
  private readonly torch = new SecondTorch()

  constructor(assets: Assets) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.1 })
    this.arrangements = new Arrangements(material)
    this.details = new RestlessDetails(material)
    this.clocks = new Clocks(material)
    this.screens = new Screens(assets)
    this.root.add(this.arrangements.root, this.details.root, this.clocks.root, this.screens.root, this.clipboards.root, this.torch.root)
  }

  get isHushed() {
    return this.clocks.isStopped || this.screens.cue.isShowing
  }

  setNight(night: number, players: number, variant: number) {
    this.arrangements.arrange(variant, decayNight(night), players)
    this.details.setNight(decayNight(night), players)
    this.screens.cue.setNight()
    this.clipboards.setNight(night)
  }

  update(dt: number, { watched, watchers, eye, beam, isCalm }: Moment) {
    this.arrangements.update(dt, watched, watchers)
    this.details.update(dt, watched.floor, watchers)
    this.clocks.update(dt, watched)
    this.torch.update(dt, watched, beam > 0)
    this.screens.update(dt, watched.floor, eye, isCalm)
  }

  shoot(stage: Stage) {
    this.screens.shoot(stage)
  }
}
