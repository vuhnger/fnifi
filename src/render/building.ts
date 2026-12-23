import * as THREE from 'three'
import { type Floor, roomById, stairs } from '../../shared/building.ts'
import type { Assets } from './assets.ts'
import { CHUNK } from './batch.ts'
import { Doors } from './doors.ts'
import { BreakerBox, MachineFace } from './fixtures.ts'
import { Lamps } from './lamps.ts'
import { Landmarks } from './landmarks.ts'
import { type Materials, createMaterials } from './materials.ts'
import { createParts } from './models.ts'
import { buildOutside } from './outside.ts'
import { PROP_CHUNK, buildProps } from './props.ts'
import { type Quality, flatten } from './quality.ts'
import { buildSigns } from './signs.ts'
import { buildStructure } from './structure.ts'

const OTHER_FLOOR = 26
const openings = [...stairs.map(({ rect }) => rect), ...roomById(1, 'void').rects].map(({ x0, x1 }) => ({ x0: x0 - 6, x1: x1 + 6 }))

export class Building {
  readonly root = new THREE.Group()
  readonly materials: Materials
  readonly doors: Doors
  readonly lamps: Lamps
  readonly landmarks: Landmarks
  readonly machine = new MachineFace()
  readonly breaker = new BreakerBox()
  private readonly chunks: { object: THREE.Object3D; floor: number; middle: number; half: number; reach: number; open: boolean }[] = []
  private readonly view: number
  private readonly outside: ReturnType<typeof buildOutside>
  private time = 0

  constructor(assets: Assets, quality: Quality) {
    this.view = quality.view
    this.materials = createMaterials(assets)
    const parts = createParts(assets)
    const place = (object: THREE.Object3D, chunk: string, reach: number, size: number) => {
      const [floor, index] = chunk.split(':').map(Number)
      this.root.add(object)
      const open = openings.some(({ x0, x1 }) => index * size < x1 && (index + 1) * size > x0)
      this.chunks.push({ object, floor, middle: (index + 0.5) * size, half: size / 2, reach, open })
    }
    for (const { mesh, key, chunk } of buildStructure(this.materials)) {
      const clear = key === 'glass' || key === 'frosted'
      mesh.castShadow = !clear
      mesh.receiveShadow = !clear
      place(mesh, chunk, quality.view, CHUNK)
    }
    for (const { mesh, chunk } of buildProps(parts)) place(mesh, chunk, quality.clutter, PROP_CHUNK)
    const signs = buildSigns()
    this.doors = new Doors(this.materials)
    this.lamps = new Lamps(quality.lamps, quality.shadows, signs.exits)
    this.outside = buildOutside(this.materials, parts.tree)
    this.landmarks = new Landmarks(this.materials)
    this.root.add(signs.group, this.landmarks.root, this.doors.root, this.lamps.root, this.outside.root, this.machine.root, this.breaker.root)
    if (!quality.effects) flatten(this.root)
  }

  update(dt: number, floor: Floor, eye: THREE.Vector3) {
    this.time += dt
    for (const { object, floor: level, middle, half, reach, open } of this.chunks) object.visible = (level === floor || open) && Math.abs(middle - eye.x) - half < (level === floor ? reach : Math.min(reach, OTHER_FLOOR))
    this.doors.show(eye.x, floor, this.view)
    this.doors.update(dt)
    if (this.doors.moving) this.lamps.refreshNear(eye.x, eye.z, 16)
    this.lamps.update(dt, floor, eye.x, eye.y, eye.z)
    this.landmarks.update(this.time, eye)
    this.outside.update(this.time, eye.x)
  }
}
