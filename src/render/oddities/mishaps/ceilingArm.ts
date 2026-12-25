import * as THREE from 'three'
import { CEILING_HEIGHT } from '../../../../shared/map/building.ts'
import { ball } from '../../map/areas/arrangements/pieces.ts'
import { at, ease, merged, rod, slab } from '../../engine/shapes.ts'
import { PlacedEffect } from '../../objects/touches/placed.ts'

const [TILE, VOID, SKIN, BRUISE, NAIL] = [0xa9a79c, 0x040404, 0x4b4137, 0x2c201d, 0x0d0908]
const HALF = 0.3
const [UPPER, FORE, PALM] = [0.8, 0.78, 0.12]
const FINGERS = [[-0.036, 0.17, 0.3], [-0.013, 0.2, 0.06], [0.012, 0.195, -0.08], [0.034, 0.165, -0.28]] as const
export const ARM = { opens: 0.9, reaches: 2.8, leaves: 7.6, gone: 8.2 } as const

const flesh = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 })
const down = (color: number, y0: number, y1: number, radius: number, end: number, x = 0, z = 0) => rod(color, at(x, -y0, z), at(x, -y1, z), radius, end, 10)

const drawUpper = () => merged([down(SKIN, -1.2, 0, 0.05, 0.043), down(SKIN, 0, UPPER, 0.04, 0.026), ball(SKIN, 0, -UPPER * 0.45, 0.012, 0.043, 4.6), ball(SKIN, 0.004, -UPPER * 0.5, -0.014, 0.038, 5), ball(SKIN, 0, -UPPER, -0.008, 0.037, 1.3), ball(BRUISE, 0, -UPPER - 0.004, -0.03, 0.02, 1.5)])
const drawFore = () => merged([down(SKIN, 0, FORE, 0.029, 0.019), ball(SKIN, 0.008, -FORE * 0.27, 0.004, 0.041, 4.2), ball(SKIN, -0.012, -FORE * 0.3, -0.006, 0.034, 5), ball(SKIN, 0.016, -FORE + 0.005, 0, 0.018), ...[-0.009, 0.008].map((x) => down(BRUISE, FORE * 0.45, FORE, 0.004, 0.004, x, 0.019))])
const drawPalm = () => merged([ball(SKIN, 0, -PALM * 0.55, 0, 0.045, 1.5, 0.5), ...FINGERS.map(([x]) => ball(BRUISE, x, -PALM, 0.004, 0.0125))])
const drawJoint = (length: number, isTip: boolean) => merged([down(SKIN, 0, length, 0.0095, isTip ? 0.0055 : 0.008), ball(BRUISE, 0, 0, 0, 0.0105), ...(isTip ? [down(NAIL, length * 0.72, length * 1.2, 0.0058, 0.0014, 0, -0.003)] : [])])

function hang(parent: THREE.Object3D, geometry: THREE.BufferGeometry, x: number, y: number) {
  const mesh = new THREE.Mesh(geometry, flesh)
  mesh.position.set(x, y, 0)
  mesh.castShadow = true
  parent.add(mesh)
  return mesh
}

export class CeilingArm extends PlacedEffect {
  private readonly tile = new THREE.Mesh(slab(TILE, -HALF, -0.018, -HALF, HALF, 0, HALF), flesh)
  private readonly upper = hang(this.root, drawUpper(), 0, CEILING_HEIGHT)
  private readonly fore = hang(this.upper, drawFore(), 0, -UPPER)
  private readonly palm = hang(this.fore, drawPalm(), 0, -FORE)
  private readonly fingers = [...FINGERS.map(([x, length, spread]) => this.addFinger(x, -PALM, length, spread)), this.addFinger(-0.045, -0.045, 0.14, -0.9)]

  constructor() {
    super()
    this.root.add(this.tile, new THREE.Mesh(slab(VOID, -HALF, CEILING_HEIGHT - 0.006, -HALF, HALF, CEILING_HEIGHT + 0.02, HALF), flesh))
  }

  private addFinger(x: number, y: number, length: number, spread: number) {
    const near = hang(this.palm, drawJoint(length * 0.52, false), x, y)
    near.rotation.z = -spread * 0.6
    return { near, far: hang(near, drawJoint(length * 0.48, true), 0, -length * 0.52) }
  }

  protected draw(age: number) {
    const opened = ease(age / ARM.opens)
    const out = age < ARM.leaves ? ease((age - ARM.opens) / (ARM.reaches - ARM.opens)) : 1 - ease((age - ARM.leaves) / (ARM.gone - ARM.leaves))
    this.upper.visible = age > ARM.opens && age < ARM.gone
    this.tile.position.set(opened * HALF * 1.7, CEILING_HEIGHT - 0.008, opened * 0.05)
    this.tile.rotation.y = opened * 0.16
    this.upper.position.y = CEILING_HEIGHT + (1 - out) * (UPPER + FORE + 0.4)
    const search = Math.max(0, age - ARM.reaches)
    this.upper.rotation.set(Math.sin(search * 0.9) * 0.16, search * 0.35, Math.sin(search * 1.3) * 0.13)
    this.fore.rotation.set(-0.12 - (1 - Math.cos(search * 1.7)) * 0.34, 0, Math.sin(search * 2.3) * 0.12)
    this.palm.rotation.set(Math.sin(search * 3.1) * 0.35 - 0.1, Math.sin(search * 1.9) * 0.5, 0)
    this.fingers.forEach(({ near, far }, index) => {
      const curl = 0.22 + (1 + Math.sin(age * 5.3 - index * 0.75)) * 0.3
      near.rotation.x = -curl
      far.rotation.x = -curl * 1.3
    })
  }
}
