import * as THREE from 'three'
import { patchMaterial } from '../../characters/skin.ts'
import { IN_PLACE } from '../../engine/geometry.ts'
import { at, merged, painted, rod, slab } from '../../oddities/pieces/shapes.ts'
import type { DeathStage } from './deathStage.ts'
import { shapeLeg } from './woodenLeg.ts'

export const TABLE = 0.82
const DEPTH = -60
const HALF_WIDTH = 2.3
const HEIGHT = 2.9
const BEHIND = -1.3
const AHEAD = 3.3
const LAMP = at(0, 2.05, 0.55)
const PAD = 0x17120f
const STEEL = 0x8b8f8e
const ENAMEL = 0xa9a99a
const STRAP = 0x3a2415

const tiles = `
vec3 facing = abs(normalize(cross(dFdx(vBind), dFdy(vBind))));
float isLevel = step(0.7, facing.y);
vec2 laid = (isLevel > 0.5 ? vBind.xz : facing.x > 0.7 ? vBind.zy : vBind.xy) / mix(0.15, 0.2, isLevel);
vec2 inside = 0.5 - abs(fract(laid) - 0.5);
float blur = max(fwidth(laid.x), fwidth(laid.y));
float joint = 1.0 - smoothstep(0.012, 0.02 + blur, min(inside.x, inside.y));
float isTiled = max(step(vBind.y, 1.95), isLevel) * step(vBind.y, 2.5);
float single = hash13(vec3(floor(laid), 3.0 + isLevel));
float grime = fbm(vBind * 2.3);
float runs = fbm(vec3(vBind.x * 9.0 + vBind.z * 9.0, vBind.y * 0.7, 2.0));
vec3 glazed = mix(vec3(0.6, 0.66, 0.58), vec3(0.36, 0.36, 0.31), isLevel) * (0.82 + 0.25 * single);
vec3 plaster = vec3(0.3, 0.32, 0.28) * (0.6 + grime);
vec3 wall = mix(plaster, mix(glazed, vec3(0.13, 0.12, 0.09), joint), isTiled);
wall *= mix(1.0, 0.35, smoothstep(0.4, 0.62, grime + (1.0 - isLevel) * (runs - 0.45) * 0.7));
wall *= mix(0.5, 1.0, smoothstep(0.0, 0.35, vBind.y + isLevel));
float dried = smoothstep(0.52, 0.6, fbm(vec3(vBind.xz * 1.7, 5.0)) + 0.16 - 0.12 * length(vBind.xz - vec2(0.1, 0.9))) * isLevel * step(vBind.y, 1.0);
dried = max(dried, smoothstep(0.55, 0.62, runs * 0.6 + fbm(vBind * 5.0) * 0.55 - abs(vBind.y - 1.0) * 0.16) * (1.0 - isLevel));
diffuseColor.rgb = mix(wall, vec3(0.085, 0.012, 0.008) * (0.5 + grime), dried * 0.9);
`

const worn = `
float grime = fbm(vBind * 6.0);
float spots = smoothstep(0.56, 0.66, fbm(vBind * vec3(22.0, 9.0, 22.0)));
float scratched = noise3(vBind * vec3(240.0, 6.0, 240.0));
diffuseColor.rgb *= (0.6 + 0.7 * grime) * (0.88 + 0.2 * scratched);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.09, 0.012, 0.008), spots * 0.85);
`

function createWornMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.35, side: THREE.DoubleSide })
  patchMaterial(material, { toBind: { value: IN_PLACE } }, { color: worn, gloss: 'roughnessFactor = mix(roughnessFactor + scratched * 0.15, 0.2, spots);' })
  return material
}

function createShell() {
  const material = new THREE.MeshStandardMaterial({ side: THREE.BackSide, roughness: 0.3 })
  patchMaterial(material, { toBind: { value: IN_PLACE } }, { color: tiles, gloss: 'roughnessFactor = mix(0.95, 0.22 + joint * 0.6 + grime * 0.4, isTiled);' })
  return new THREE.Mesh(new THREE.BoxGeometry(HALF_WIDTH * 2, HEIGHT, AHEAD - BEHIND).translate(0, HEIGHT / 2, (AHEAD + BEHIND) / 2), material)
}

const dome = () => painted(new THREE.LatheGeometry([[0.1, 0.2], [0.24, 0.17], [0.4, 0.06], [0.43, 0], [0.41, 0], [0.38, 0.05], [0.22, 0.14], [0, 0.17]].map(([radius, y]) => new THREE.Vector2(radius, y)), 32).translate(LAMP.x, LAMP.y, LAMP.z), ENAMEL)

const shapeLamp = () => [
  dome(),
  rod(STEEL, at(0, LAMP.y + 0.18, LAMP.z), at(0, HEIGHT - 0.25, LAMP.z), 0.025),
  rod(STEEL, at(0, HEIGHT - 0.25, LAMP.z), at(0, HEIGHT - 0.25, 1.7), 0.03),
  rod(STEEL, at(0, HEIGHT - 0.3, 1.7), at(0, HEIGHT, 1.7), 0.05),
  rod(STEEL, at(-0.3, LAMP.y, LAMP.z), at(0.3, LAMP.y, LAMP.z), 0.012),
]

const shapeBench = () => [
  slab(PAD, -0.31, TABLE - 0.09, -0.45, 0.31, TABLE, 0.62),
  slab(PAD, -0.31, TABLE - 0.09, 0.64, 0.31, TABLE, 1.75),
  slab(STEEL, -0.33, TABLE - 0.13, -0.47, 0.33, TABLE - 0.09, 1.77),
  ...[-0.29, 0.29].flatMap((x) => [-0.35, 1.6].map((z) => rod(STEEL, at(x, 0, z), at(x, TABLE - 0.1, z), 0.022))),
  ...[-0.34, 0.34].map((x) => rod(STEEL, at(x, TABLE - 0.06, -0.3), at(x, TABLE - 0.06, 1.6), 0.013)),
]

const shapeTrolley = () => [
  ...[0.45, 0.88].map((y) => slab(ENAMEL, 1.35, y, 1.9, 1.85, y + 0.02, 2.7)),
  ...[1.37, 1.83].flatMap((x) => [1.92, 2.68].map((z) => rod(STEEL, at(x, 0, z), at(x, 0.95, z), 0.012))),
  ...[0, 1, 2, 3, 4, 5].map((i) => rod(STEEL, at(1.45 + (i % 2) * 0.03, 0.91, 2 + i * 0.1), at(1.73, 0.91, 2.03 + i * 0.1), 0.008, 0.003)),
  painted(new THREE.CylinderGeometry(0.13, 0.09, 0.1, 20, 1, true).translate(1.58, 0.52, 2.25), ENAMEL),
]

const shapeRack = () => [
  rod(STEEL, at(-1.9, 2.02, AHEAD - 0.12), at(1.9, 2.02, AHEAD - 0.12), 0.016),
  ...[-1.6, -1.15, -0.7, -0.25, 0.3, 0.75, 1.2, 1.65].map((x, i) => shapeLeg().rotateY(Math.sin(i * 5.1) * 0.7).scale(i % 2 ? -1 : 1, 1 + Math.sin(i * 3.3) * 0.12, 1).translate(x, 1.86, AHEAD - 0.16)),
]

const shapeStrap = (y: number, z: number, height: number) => painted(new THREE.TorusGeometry(0.31, 0.012, 6, 24, Math.PI).scale(1, height / 0.31, 2.6).translate(0, y, z), STRAP)

export class OperatingRoom {
  readonly root = new THREE.Group()
  readonly material = createWornMaterial()
  private readonly bench: THREE.Mesh
  private readonly strap: THREE.Mesh

  constructor() {
    this.bench = new THREE.Mesh(merged(shapeBench()), this.material)
    this.strap = new THREE.Mesh(shapeStrap(TABLE - 0.02, 0.56, 0.27), this.material)
    const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.36, 32).rotateX(Math.PI / 2).translate(LAMP.x, LAMP.y + 0.04, LAMP.z), new THREE.MeshBasicMaterial({ color: 0xfff4dc }))
    this.root.add(createShell(), new THREE.Mesh(merged([...shapeLamp(), ...shapeTrolley(), ...shapeRack()]), this.material), this.bench, this.strap, bulb)
  }

  furnish({ bench, strap }: Record<'bench' | 'strap', boolean>) {
    this.bench.visible = bench
    this.strap.visible = strap
  }

  enter(stage: DeathStage) {
    stage.moveTo(DEPTH)
    stage.place(this.root.position, [0, 0, 0])
    this.root.rotation.y = stage.yaw
    this.root.updateMatrixWorld(true)
  }
}
