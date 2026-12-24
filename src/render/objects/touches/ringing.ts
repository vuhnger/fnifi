import * as THREE from 'three'
import { slab } from '../../oddities/pieces/shapes.ts'
import { PlacedEffect } from './placed.ts'

const RINGS_PER_SECOND = 5

export class RingingPhone extends PlacedEffect {
  private readonly lamp = new THREE.Mesh(slab(0xffffff, 0.06, 0.112, -0.1, 0.11, 0.124, -0.08), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.02, 0.01) }))

  constructor() {
    super()
    this.root.add(this.lamp)
  }

  protected draw(age: number) {
    this.lamp.visible = age % (1 / RINGS_PER_SECOND) < 0.5 / RINGS_PER_SECOND
  }
}
