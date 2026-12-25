import * as THREE from 'three'
import { CEILING_HEIGHT } from '../../../../shared/map/building.ts'
import { TAU, clamp } from '../../../../shared/common/math.ts'
import { between, createRng } from '../../../../shared/common/rng.ts'
import { at, merged, painted, rod, slab } from '../../engine/shapes.ts'
import { PlacedEffect } from '../../objects/touches/placed.ts'

const [TILE, CORE, VOID, CABLE, PAPER, TUBE, PIPE] = [0xa9a79c, 0x77705f, 0x040404, 0x17181a, 0xcfcdc4, 0x8a7355, 0x6d5a48]
const HALF = 0.3
const THICK = 0.018
const GRAVITY = 9.8
const HANG = 0.45
const FALL = Math.sqrt((2 * (CEILING_HEIGHT - 0.05)) / GRAVITY)
const ROLL = { radius: 0.065, width: 0.21, distance: 3.1, seconds: 4.6 }
export const TILE_LANDS = HANG + FALL

const matt = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })

function breakTile() {
  const rng = createRng(41)
  const rim = Array.from({ length: 7 }, (_, i) => {
    const angle = ((i + between(rng, -0.3, 0.3)) / 7) * TAU
    const far = HALF / Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle)))
    return at(Math.cos(angle) * far, 0, Math.sin(angle) * far)
  })
  const heart = at(0.05, 0, -0.04)
  const shards = rim.map((corner, i) => {
    const next = rim[(i + 1) % rim.length]!
    const shape = new THREE.Shape([heart, corner, next].map(({ x, z }) => new THREE.Vector2(x, z)))
    const away = corner.clone().add(next).multiplyScalar(between(rng, 0.08, 0.45))
    return painted(new THREE.ExtrudeGeometry(shape, { depth: THICK, bevelEnabled: false }).rotateX(Math.PI / 2), i % 3 ? TILE : CORE)
      .rotateY(between(rng, -0.5, 0.5)).rotateZ(between(rng, -0.05, 0.09)).translate(away.x, THICK + 0.004 + between(rng, 0, 0.012), away.z)
  })
  const crumbs = Array.from({ length: 26 }, () => {
    const [angle, far, size] = [rng() * TAU, between(rng, 0.1, 0.85), between(rng, 0.006, 0.022)]
    return slab(CORE, -size, 0, -size, size, size, size * 0.7).rotateY(rng() * 3).translate(Math.cos(angle) * far, 0.002, Math.sin(angle) * far)
  })
  return merged([...shards, ...crumbs])
}

function drawCable() {
  const curve = new THREE.CatmullRomCurve3([at(0, 0, 0), at(0.05, -0.2, 0.02), at(-0.03, -0.5, 0.05), at(0.04, -0.78, 0.01)])
  return merged([painted(new THREE.TubeGeometry(curve, 12, 0.008, 5), CABLE), rod(0x9c5a30, at(0.04, -0.78, 0.01), at(0.055, -0.82, 0.02), 0.003, 0.002, 4), rod(0x3f6fa0, at(0.04, -0.78, 0.01), at(0.02, -0.825, 0), 0.003, 0.002, 4)])
}

export class FallingTile extends PlacedEffect {
  private readonly tile = new THREE.Mesh(slab(TILE, 0, -THICK, -HALF, HALF * 2, 0, HALF), matt)
  private readonly hole = new THREE.Mesh(slab(VOID, -HALF, CEILING_HEIGHT - 0.006, -HALF, HALF, CEILING_HEIGHT + 0.02, HALF), matt)
  private readonly shards = new THREE.Mesh(breakTile(), matt)
  private readonly cable = new THREE.Mesh(drawCable(), matt)

  constructor() {
    super()
    this.cable.position.set(0.1, CEILING_HEIGHT, 0.06)
    this.root.add(this.tile, this.hole, this.shards, this.cable)
  }

  protected draw(age: number) {
    const fallen = Math.max(0, age - HANG)
    const hinge = clamp(age / HANG, 0, 1) ** 2 * 1.1
    this.tile.visible = fallen < FALL
    this.shards.visible = !this.tile.visible
    this.tile.position.set(-HALF, CEILING_HEIGHT - (GRAVITY * fallen ** 2) / 2, 0)
    this.tile.rotation.z = -hinge * Math.max(0, 1 - fallen / FALL)
    this.cable.rotation.set(Math.sin(age * 3.1) * 0.5 * Math.exp(-age * 0.3), age * 0.2, Math.cos(age * 2.7) * 0.4 * Math.exp(-age * 0.25))
  }
}

export class BrokenPipe extends PlacedEffect {
  constructor() {
    super()
    const top = CEILING_HEIGHT
    this.root.add(new THREE.Mesh(merged([
      rod(PIPE, at(-0.5, top - 0.06, 0), at(-0.03, top - 0.07, 0), 0.028, 0.028, 9),
      rod(PIPE, at(0.5, top - 0.06, 0), at(0.05, top - 0.12, 0.02), 0.028, 0.028, 9),
      rod(PIPE, at(-0.09, top - 0.069, 0), at(-0.03, top - 0.07, 0), 0.036, 0.036, 9),
      ...[-0.42, 0.42].map((x) => slab(CABLE, x - 0.012, top - 0.1, -0.04, x + 0.012, top, 0.04)),
    ]), matt))
  }

  protected draw() {}
}

export class RollingPaper extends PlacedEffect {
  private readonly roll = new THREE.Mesh(merged([rod(PAPER, at(-ROLL.width / 2, 0, 0), at(ROLL.width / 2, 0, 0), ROLL.radius, ROLL.radius, 18), rod(TUBE, at(-ROLL.width / 2 - 0.001, 0, 0), at(ROLL.width / 2 + 0.001, 0, 0), 0.021, 0.021, 10), slab(CORE, -0.107, 0.03, -0.002, 0.107, 0.034, 0.002)]), matt)
  private readonly trail = new THREE.Mesh(slab(PAPER, -ROLL.width / 2, 0.002, 0, ROLL.width / 2, 0.004, 1), matt)

  constructor() {
    super()
    this.root.add(this.roll, this.trail)
  }

  protected draw(age: number) {
    const gone = ROLL.distance * (1 - (1 - clamp(age / ROLL.seconds, 0, 1)) ** 2)
    this.roll.position.set(0, ROLL.radius, gone)
    this.roll.rotation.x = gone / ROLL.radius
    this.trail.scale.z = Math.max(0.01, gone)
  }
}
