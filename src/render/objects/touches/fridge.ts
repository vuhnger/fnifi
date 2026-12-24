import * as THREE from 'three'
import { props } from '../../../../shared/map/furniture/furniture.ts'
import { placement } from '../../map/props/props.ts'
import { at, ease, merged, rod, slab } from '../../oddities/pieces/shapes.ts'

const STEEL = 0x767b7e
const LINING = 0xa9b0b0
const NEAR = 22
const OPEN = -1.75
const MOVE_SECONDS = 0.7

const createDoor = () =>
  merged([
    slab(STEEL, 0, 0.1, 0, 0.73, 1.98, 0.035),
    slab(LINING, 0.03, 0.14, -0.012, 0.7, 1.94, 0),
    slab(0x151617, 0.615, 0.8, 0.035, 0.645, 1.4, 0.075),
  ])

const createShelves = () =>
  merged([
    ...[0.5, 0.86, 1.22, 1.58].map((y) => slab(0x5d6365, -0.32, y, -0.28, 0.32, y + 0.012, 0.27)),
    slab(0x8c9390, -0.24, 0.512, -0.14, 0.02, 0.62, 0.2),
    slab(0x6d2a22, 0.08, 0.512, -0.1, 0.28, 0.6, 0.18),
    slab(0xb7b19a, -0.28, 0.872, -0.12, -0.04, 1.0, 0.16),
    rod(0x40512c, at(0.1, 0.872, 0.08), at(0.1, 1.06, 0.08), 0.045),
    rod(0x6a3d1c, at(0.22, 0.872, 0.02), at(0.22, 1.03, 0.02), 0.04),
    slab(0x9d9a8c, -0.2, 1.232, -0.1, 0.22, 1.36, 0.2),
    rod(0x8d8f88, at(-0.18, 1.592, 0.06), at(-0.18, 1.74, 0.06), 0.06),
  ])

type Unit = { id: number; root: THREE.Group; door: THREE.Mesh; lamp: THREE.Mesh; age: number; seconds: number }

export class Fridges {
  readonly root = new THREE.Group()
  private readonly units: Unit[]

  constructor() {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.35 })
    const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.62, 0.62) })
    const [door, shelves, lamp] = [createDoor(), createShelves(), new THREE.PlaneGeometry(0.66, 1.8).translate(0, 1.04, -0.31)]
    this.units = props.filter(({ model }) => model === 'fridge').map((prop) => {
      const unit = { id: prop.id, root: new THREE.Group(), door: new THREE.Mesh(door, material), lamp: new THREE.Mesh(lamp, lit), age: Infinity, seconds: 0 }
      unit.root.applyMatrix4(placement(prop))
      unit.door.position.set(-0.365, 0, 0.315)
      unit.lamp.visible = false
      unit.root.add(unit.door, unit.lamp, new THREE.Mesh(shelves, material))
      return unit
    })
    this.root.add(...this.units.map(({ root }) => root))
  }

  open(id: number, seconds: number) {
    const unit = this.units.find((other) => other.id === id)
    if (unit) Object.assign(unit, { age: 0, seconds })
  }

  clear() {
    for (const unit of this.units) unit.age = Infinity
  }

  update(dt: number, eye: THREE.Vector3) {
    for (const unit of this.units) {
      unit.age += dt
      const share = ease(Math.min(unit.age, unit.seconds - unit.age) / MOVE_SECONDS)
      unit.root.visible = unit.root.position.distanceTo(eye) < NEAR
      unit.lamp.visible = share > 0
      unit.door.rotation.y = OPEN * share
    }
  }
}
