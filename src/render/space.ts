import * as THREE from 'three'
import type { UniverseView } from '../../shared/state.ts'
import { isInSpace } from '../../shared/universe.ts'
import { Gates } from './space/gate.ts'
import { time } from './space/glsl.ts'
import { createPaths } from './space/paths.ts'
import { createPlanets } from './space/planets.ts'
import { createSky, createSuns } from './space/sky.ts'
import { createStations } from './space/stations.ts'

export class Space {
  readonly root = new THREE.Group()
  private readonly far = new THREE.Group()
  private readonly sky = createSky()
  private readonly stations = createStations()
  private readonly gates = new Gates()

  constructor() {
    this.far.add(this.sky, createSuns(), createPlanets(), createPaths(), ...this.stations.map(({ root }) => root))
    this.root.add(this.far, this.gates.root)
  }

  update(seconds: number, floor: number, eye: THREE.Vector3, { isOpen, planets }: UniverseView) {
    time.value = seconds
    this.far.visible = isInSpace({ floor })
    this.gates.update(eye, isOpen)
    if (!this.far.visible) return
    this.sky.position.copy(eye)
    planets.forEach((planet, index) => this.stations[index].show(planet))
  }
}
