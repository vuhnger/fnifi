import * as THREE from 'three'
import { TAU } from '../../../../shared/common/math.ts'
import { between, createRng, type Rng } from '../../../../shared/common/rng.ts'
import { patchMaterial } from '../../characters/skin.ts'
import { IN_PLACE } from '../../engine/geometry.ts'
import { at, merged, painted, rod, slab } from '../../oddities/pieces/shapes.ts'

export const TRAY = 0.95
export const MOUTH = 1.2
const WORM = at(0, TRAY + 0.13, 1.4)
const WORM_RADIUS = 0.24
const WORM_REACH = 0.38
const TURNS = 3
const PLATE = 0.8
const STEEL = 0x8f9391
const DARK = 0x2b2c2b
const ENAMEL = 0xa9a99a
const RED = 0x7a1a12
const FLESH = [0x6e1a12, 0x4c0f09, 0x74241a, 0x5c140d, 0x64160e, 0x8d5546]
const CORE = 0x2c0604

const lathe = (color: number, profile: [number, number][], sides = 32) =>
  painted(new THREE.LatheGeometry(profile.map(([radius, x]) => new THREE.Vector2(radius, x)), sides).rotateZ(-Math.PI / 2).translate(0, WORM.y, WORM.z), color)

const plate = (corners: [number, number, number][]) => {
  const geometry = new THREE.BufferGeometry().setFromPoints(corners.map((corner) => at(...corner))).setIndex([0, 1, 2, 0, 2, 3, 2, 1, 0, 3, 2, 0])
  const flat = geometry.toNonIndexed()
  flat.computeVertexNormals()
  flat.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(24), 2))
  return painted(flat, STEEL)
}

const back = TRAY + 0.5
const shapeHousing = () => [
  slab(STEEL, -0.36, TRAY - 0.02, -0.75, 0.36, TRAY, MOUTH - 0.04),
  ...[-0.36, 0.35].map((x) => slab(STEEL, x, TRAY, -0.75, x + 0.01, TRAY + 0.07, MOUTH - 0.04)),
  ...[-1, 1].map((side) => plate([[side * 0.36, TRAY, MOUTH - 0.1], [side * 0.38, TRAY, 1.66], [side * 0.5, back, 1.8], [side * 0.42, TRAY + 0.16, MOUTH - 0.04]])),
  plate([[-0.38, TRAY - 0.1, 1.66], [0.38, TRAY - 0.1, 1.66], [0.5, back, 1.8], [-0.5, back, 1.8]]),
  slab(DARK, -0.38, TRAY - 0.24, MOUTH - 0.05, 0.38, TRAY - 0.2, 1.6),
  slab(STEEL, -0.38, TRAY - 0.24, MOUTH - 0.06, 0.38, TRAY - 0.02, MOUTH - 0.04),
  lathe(STEEL, [[0.215, 0.38], [0.215, 0.64], [0.25, 0.66], [0.25, 0.76], [0.2, 0.77], [0.19, 0.76]]),
  ...Array.from({ length: 8 }, (_, i) => {
    const angle = (i / 8) * TAU
    return rod(STEEL, at(0.66, WORM.y + Math.cos(angle) * 0.25, WORM.z + Math.sin(angle) * 0.25), at(0.76, WORM.y + Math.cos(angle) * 0.25, WORM.z + Math.sin(angle) * 0.25), 0.03)
  }),
  lathe(DARK, [[0, 0.755], [0.195, 0.755]]),
  slab(ENAMEL, -1.15, TRAY - 0.45, 1.08, -0.45, TRAY + 0.28, 1.68),
  rod(STEEL, at(-0.5, WORM.y, WORM.z), at(-0.38, WORM.y, WORM.z), 0.1),
  rod(DARK, at(-0.62, TRAY + 0.28, 1.2), at(-0.62, TRAY + 0.31, 1.2), 0.05),
  ...[[-0.33, -0.6], [0.33, -0.6], [-0.33, 1.1], [0.33, 1.1], [-1.1, 1.62], [-0.5, 1.62]].map(([x, z]) => rod(STEEL, at(x, 0, z), at(x, TRAY - 0.02, z), 0.028)),
  slab(STEEL, 0.62, 0, 1.12, 1.12, 0.03, 1.6),
  rod(STEEL, at(0.92, 0, 1.36), at(0.92, TRAY - 0.42, 1.36), 0.04),
]

const shapeLever = () => [rod(STEEL, at(0, 0, 0), at(0, 0.24, 0), 0.011), painted(new THREE.SphereGeometry(0.035, 16, 12).translate(0, 0.26, 0), RED)]

function shapeWorm() {
  const steps = 96
  const positions: number[] = []
  const index: number[] = []
  const thickness = 0.012
  for (let i = 0; i <= steps; i++) {
    const angle = (i / steps) * TURNS * TAU
    const x = THREE.MathUtils.lerp(-WORM_REACH, WORM_REACH, i / steps)
    for (const [radius, off] of [[0.06, -thickness * 2], [WORM_RADIUS, -thickness], [WORM_RADIUS, thickness], [0.06, thickness * 2]]) positions.push(x + off, Math.cos(angle) * radius, Math.sin(angle) * radius)
    if (i === steps) break
    for (let side = 0; side < 3; side++) {
      const corner = i * 4 + side
      index.push(corner, corner + 1, corner + 4, corner + 1, corner + 5, corner + 4)
    }
  }
  const blade = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)).setIndex(index).toNonIndexed()
  blade.computeVertexNormals()
  blade.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((blade.attributes.position.count) * 2), 2))
  return merged([painted(blade, STEEL), rod(STEEL, at(-WORM_REACH, 0, 0), at(WORM_REACH + 0.3, 0, 0), 0.065, 0.065, 18)])
}

const LEVER = at(-0.62, TRAY + 0.3, 1.2)

const pick = (rng: Rng) => FLESH[Math.floor(rng() * FLESH.length)]

function shapeStrands() {
  const rng = createRng(126)
  return merged(Array.from({ length: 58 }, () => {
    const angle = rng() * TAU
    const spread = Math.sqrt(rng()) * 0.17
    const [y, z] = [Math.cos(angle) * spread, Math.sin(angle) * spread]
    const out = between(rng, 0.04, 0.13)
    const wander = () => between(rng, -0.014, 0.014)
    const path = new THREE.CatmullRomCurve3([
      at(PLATE - 0.05, WORM.y + y, WORM.z + z), at(PLATE + out * 0.6, WORM.y + y - 0.005, WORM.z + z),
      at(PLATE + out, WORM.y + y - 0.07, WORM.z + z + wander()), at(PLATE + out + wander(), WORM.y + y - 0.2, WORM.z + z * 0.8 + wander()), at(PLATE + out + wander(), TRAY - 0.36, WORM.z + z * 0.7 + wander()),
    ])
    return painted(new THREE.TubeGeometry(path, 14, between(rng, 0.006, 0.0085), 6), pick(rng))
  }))
}

export function shapeMince(seed: number, radius: number, height: number, count: number) {
  const rng = createRng(seed)
  const worms = Array.from({ length: count }, (_, i) => {
    const share = Math.sqrt((i + 0.5) / count)
    const angle = i * 2.39996
    const heading = rng() * TAU
    const points = [-1, -0.4, 0.3, 1].map((step) => {
      const x = Math.cos(angle) * share * radius + Math.cos(heading + step * 0.9) * step * 0.021
      const z = Math.sin(angle) * share * radius + Math.sin(heading + step * 0.9) * step * 0.021
      const rim = Math.min(1, Math.hypot(x, z) / radius)
      return at(x, height * (1 - rim ** 2.2) + between(rng, -0.003, 0.008), z)
    })
    return painted(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 7, between(rng, 0.0064, 0.0084), 5), pick(rng))
  })
  const core = painted(new THREE.SphereGeometry(1, 20, 12).scale(radius * 0.96, height * 0.92, radius * 0.96), CORE)
  return merged([core, ...worms])
}

const BOWL_RADIUS = 0.17
const shapeBowl = () => painted(new THREE.LatheGeometry([[0, 0.004], [0.09, 0.004], [0.15, 0.05], [BOWL_RADIUS, 0.09], [BOWL_RADIUS + 0.008, 0.092], [0.156, 0.045], [0.095, 0], [0, 0]].map(([radius, y]) => new THREE.Vector2(radius, y)), 32), ENAMEL)

const extruding = `
float drop = max(vBind.x - ${(PLATE - 0.05).toFixed(3)}, 0.0) + max(${(WORM.y + 0.1).toFixed(3)} - vBind.y, 0.0);
if (drop > grown) discard;
diffuseColor.rgb *= 0.45 + 1.1 * fbm(vec3(vBind.yz * 60.0 + vec2(turned * 1.4, 0.0), vBind.x * 60.0 - turned * 1.4));
`

export class Grinder {
  readonly root = new THREE.Group()
  readonly bowl = new THREE.Group()
  private readonly worm: THREE.Mesh
  private readonly lever: THREE.Mesh
  private readonly heap: THREE.Mesh
  private readonly dials = { grown: { value: 0 }, turned: { value: 0 } }

  constructor(material: THREE.Material, flesh: THREE.Material) {
    this.worm = new THREE.Mesh(shapeWorm(), material)
    this.worm.position.copy(WORM)
    this.lever = new THREE.Mesh(merged(shapeLever()), material)
    this.lever.position.copy(LEVER)
    const strandMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25 })
    patchMaterial(strandMaterial, { toBind: { value: IN_PLACE }, ...this.dials }, { color: extruding })
    this.heap = new THREE.Mesh(shapeMince(7, 0.135, 0.11, 380), flesh)
    this.heap.position.y = 0.062
    this.bowl.add(new THREE.Mesh(shapeBowl(), material), this.heap)
    this.root.add(new THREE.Mesh(merged(shapeHousing()), material), this.worm, this.lever, new THREE.Mesh(shapeStrands(), strandMaterial))
  }

  run(turned: number, pulled: number, grown: number, heaped: number) {
    this.worm.rotation.x = -turned
    this.lever.rotation.z = THREE.MathUtils.lerp(-0.7, 0.6, pulled)
    this.dials.turned.value = turned
    this.dials.grown.value = grown
    this.fill(heaped)
  }

  fill(share: number) {
    this.heap.visible = share > 0.02
    this.heap.scale.set(0.55 + 0.45 * Math.sqrt(share), Math.max(0.05, share), 0.55 + 0.45 * Math.sqrt(share))
  }
}
