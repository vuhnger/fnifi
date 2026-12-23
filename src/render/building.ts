import * as THREE from 'three'
import type { Floor } from '../../shared/building.ts'
import type { Assets } from './assets.ts'
import { CHUNK } from './batch.ts'
import { Doors } from './doors.ts'
import { BreakerBox, MachineFace } from './fixtures.ts'
import { Lamps } from './lamps.ts'
import { Landmarks } from './landmarks.ts'
import { type Materials, createMaterials } from './materials.ts'
import { createParts } from './models.ts'
import { buildOutside } from './outside.ts'
import { buildProps } from './props.ts'
import { buildSigns } from './signs.ts'
import { buildStructure } from './structure.ts'

const SAME_FLOOR = 60
const OTHER_FLOOR = 26

export type Quality = { lamps: number; shadows: boolean; clutter: number }

export class Building {
  readonly root = new THREE.Group()
  readonly materials: Materials
  readonly doors: Doors
  readonly lamps: Lamps
  readonly landmarks: Landmarks
  readonly machine = new MachineFace()
  readonly breaker = new BreakerBox()
  private readonly chunks: { object: THREE.Object3D; floor: number; middle: number; reach: number }[] = []
  private readonly outside: ReturnType<typeof buildOutside>
  private time = 0

  constructor(assets: Assets, quality: Quality) {
    this.materials = createMaterials(assets)
    const parts = createParts(assets)
    const place = (object: THREE.Object3D, chunk: string, reach: number) => {
      const [floor, index] = chunk.split(':').map(Number)
      this.root.add(object)
      this.chunks.push({ object, floor, middle: (index + 0.5) * CHUNK, reach })
    }
    for (const { mesh, key, chunk } of buildStructure(this.materials)) {
      const clear = key === 'glass' || key === 'frosted'
      mesh.castShadow = !clear
      mesh.receiveShadow = !clear
      place(mesh, chunk, SAME_FLOOR)
    }
    for (const { mesh, chunk } of buildProps(parts)) place(mesh, chunk, quality.clutter)
    const signs = buildSigns()
    this.doors = new Doors(this.materials)
    this.lamps = new Lamps(quality.lamps, quality.shadows, signs.exits)
    this.outside = buildOutside(this.materials, parts.tree)
    this.landmarks = new Landmarks(this.materials)
    this.root.add(signs.group, this.landmarks.root, this.doors.root, this.lamps.root, this.outside.root, this.machine.root, this.breaker.root)
  }

  update(dt: number, floor: Floor, eye: THREE.Vector3) {
    this.time += dt
    for (const { object, floor: level, middle, reach } of this.chunks) object.visible = Math.abs(middle - eye.x) - CHUNK / 2 < (level === floor ? reach : Math.min(reach, OTHER_FLOOR))
    this.doors.show(eye.x, SAME_FLOOR)
    this.doors.update(dt)
    if (this.doors.moving) this.lamps.refreshNear(eye.x, eye.z, 16)
    this.lamps.update(dt, floor, eye.x, eye.y, eye.z)
    this.landmarks.update(this.time, eye)
    this.outside.update(this.time, eye.x)
  }
}
