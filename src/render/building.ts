import * as THREE from 'three'
import type { Floor } from '../../shared/building.ts'
import type { Assets } from './assets.ts'
import { CHUNK } from './batch.ts'
import { Doors } from './doors.ts'
import { buildDressing } from './dressing.ts'
import { BreakerBox, MachineFace } from './fixtures.ts'
import { Lamps } from './lamps.ts'
import { Landmarks } from './landmarks.ts'
import { type Materials, createMaterials } from './materials.ts'
import { createParts } from './models.ts'
import { buildOutside } from './outside.ts'
import { PROP_CHUNK, buildProps } from './props.ts'
import { type Build, Finish, type Quality, buildOf } from './quality.ts'
import { RevolvingDoors } from './revolving.ts'
import { buildNotices } from './notices.ts'
import { buildSigns } from './signs.ts'
import { buildStructure, holesAbove } from './structure.ts'

const OTHER_FLOOR = 26
const OPENING_REACH = 6

export class Building {
  readonly root = new THREE.Group()
  readonly materials: Materials
  readonly doors: Doors
  readonly entrances: RevolvingDoors
  readonly lamps: Lamps
  readonly landmarks: Landmarks
  readonly machine = new MachineFace()
  readonly breaker = new BreakerBox()
  private readonly chunks: { object: THREE.Object3D; floor: number; middle: number; half: number; prop: boolean; seenFrom: Floor[] }[] = []
  private readonly finish = new Finish(this.root)
  private view = 0
  private clutter = 0
  private readonly outside: ReturnType<typeof buildOutside>
  private time = 0

  constructor(assets: Assets, quality: Quality) {
    this.materials = createMaterials(assets)
    const parts = createParts(assets)
    const place = (object: THREE.Object3D, chunk: string, prop: boolean, size: number) => {
      const [floor, index] = chunk.split(':').map(Number)
      this.root.add(object)
      const opensAbove = (level: Floor) => holesAbove(level).some(({ x0, x1 }) => index * size < x1 + OPENING_REACH && (index + 1) * size > x0 - OPENING_REACH)
      const seenFrom = [floor, ...(opensAbove(floor) ? [floor + 1] : []), ...(opensAbove(floor - 1) ? [floor - 1] : [])]
      this.chunks.push({ object, floor, middle: (index + 0.5) * size, half: size / 2, prop, seenFrom })
    }
    for (const { mesh, key, chunk } of buildStructure(this.materials)) {
      const clear = key === 'glass' || key === 'frosted'
      mesh.castShadow = !clear
      mesh.receiveShadow = !clear
      place(mesh, chunk, false, CHUNK)
    }
    for (const { mesh, chunk } of buildProps(parts)) place(mesh, chunk, true, PROP_CHUNK)
    for (const { mesh, chunk } of buildDressing()) place(mesh, chunk, true, CHUNK)
    const signs = buildSigns()
    this.doors = new Doors(this.materials)
    this.entrances = new RevolvingDoors(this.materials)
    this.lamps = new Lamps(signs.exits)
    this.outside = buildOutside(this.materials)
    this.landmarks = new Landmarks(this.materials)
    this.root.add(signs.group, buildNotices(), this.landmarks.root, this.doors.root, this.entrances.root, this.lamps.root, this.outside.root, this.machine.root, this.breaker.root)
    this.tune(quality)
    this.wear(buildOf(quality))
  }

  tune({ view, clutter }: Quality) {
    this.view = view
    this.clutter = clutter
    this.outside.tune(view)
  }

  wear({ lamps, shadows, effects }: Build) {
    this.lamps.arrange(lamps, shadows)
    this.finish.set(!effects)
  }

  update(dt: number, floor: Floor, eye: THREE.Vector3) {
    this.time += dt
    for (const { object, floor: level, middle, half, prop, seenFrom } of this.chunks) {
      const reach = prop ? this.clutter : this.view
      object.visible = seenFrom.includes(floor) && Math.abs(middle - eye.x) - half < (level === floor ? reach : Math.min(reach, OTHER_FLOOR))
    }
    this.doors.show(eye.x, floor, this.view)
    this.doors.update(dt)
    if (this.doors.moving) this.lamps.refreshNear(eye.x, eye.z, 16)
    this.entrances.update(dt, this.time, eye.x, this.view)
    this.lamps.update(dt, floor, eye.x, eye.y, eye.z)
    this.landmarks.update(this.time, eye)
    this.outside.update(this.time, eye.x)
  }
}
