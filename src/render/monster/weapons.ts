import * as THREE from 'three'
import type { SurgeonWeapon } from '../../../shared/game/state.ts'
import { at, merged, painted, rod } from '../oddities/pieces/shapes.ts'
import { patchMaterial } from '../characters/skin.ts'

export const KNIFE_TIP = 0.41
export const SAW_TEETH = 0.0575
const STEEL = 0xa9adb0
const DULL = 0x6a6e70
const EBONY = 0x1c1512
const GLASS = 0xc3cbc6
const FLUID = 0x6f6a34

const stained = `
float smear = fbm(vBind * vec3(60.0, 14.0, 60.0));
float wet = smoothstep(0.47, 0.56, smear + soaked * 0.1 - 0.04);
float rust = smoothstep(0.5, 0.7, fbm(vBind * 90.0 + 3.0));
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.5, 0.3, 0.18), rust * 0.6);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.1, 0.008, 0.006), wet * soaked);
`

export function createInstrumentMaterial(soaked: number) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.4 })
  patchMaterial(material, { toBind: { value: new THREE.Matrix4() }, soaked: { value: soaked } }, {
    color: stained,
    gloss: 'roughnessFactor = mix(roughnessFactor + rust * 0.4, 0.2, wet * soaked);',
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * 0.02;',
  })
  return material
}

function plate(color: number, outline: readonly (readonly [number, number])[], thickness: number) {
  const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)))
  const bevel = { bevelThickness: thickness * 0.4, bevelSize: thickness * 0.8, bevelSegments: 1 }
  return painted(new THREE.ExtrudeGeometry(shape, { depth: thickness, ...bevel }).translate(0, 0, -thickness / 2).rotateY(-Math.PI / 2), color)
}

const turned = (color: number, profile: [number, number][]) => painted(new THREE.LatheGeometry(profile.map(([radius, y]) => new THREE.Vector2(radius, y)), 14), color)

const knife = () => [
  turned(EBONY, [[0, -0.075], [0.014, -0.072], [0.016, -0.05], [0.0125, 0], [0.0155, 0.045], [0.012, 0.06], [0, 0.062]]),
  turned(DULL, [[0, 0.058], [0.015, 0.06], [0.015, 0.07], [0.007, 0.078], [0, 0.08]]),
  plate(STEEL, [[-0.009, 0.07], [0.011, 0.074], [0.02, 0.1], [0.021, 0.3], [0.014, 0.365], [-0.004, KNIFE_TIP], [-0.01, 0.35], [-0.01, 0.1]], 0.0022),
]

function saw() {
  const teeth = Array.from({ length: 36 }, (_, i): [number, number][] => [[0.052, 0.1 + i * 0.0095], [SAW_TEETH, 0.106 + i * 0.0095]]).flat()
  const corners = [at(0, 0.065, 0.004), at(0, 0.085, -0.05), at(0, 0.43, -0.058), at(0, 0.452, -0.045), at(0, 0.45, 0.05)]
  return [
    turned(EBONY, [[0, -0.085], [0.02, -0.08], [0.021, -0.06], [0.015, -0.03], [0.0145, 0.01], [0.018, 0.045], [0.014, 0.062], [0, 0.064]]),
    ...corners.slice(1).map((corner, i) => rod(STEEL, corners[i], corner, 0.0052)),
    rod(STEEL, at(0, 0.075, 0), at(0, 0.095, 0.05), 0.0052),
    rod(DULL, at(0, 0.25, -0.0545), at(0, 0.29, -0.0555), 0.0085),
    ...[0.095, 0.448].map((y) => rod(DULL, at(-0.007, y, 0.048), at(0.007, y, 0.048), 0.006)),
    plate(STEEL, [[0.041, 0.095], ...teeth, [0.052, 0.45], [0.041, 0.45]], 0.0012),
  ]
}

const syringe = () => [
  turned(GLASS, [[0, -0.05], [0.017, -0.05], [0.017, -0.045], [0.0165, 0.13], [0.01, 0.142], [0, 0.144]]),
  turned(FLUID, [[0.0168, 0.05], [0.0172, 0.052], [0.0172, 0.128], [0.0166, 0.13]]),
  ...Array.from({ length: 8 }, (_, i) => turned(EBONY, [[0.0177, 0.014 + i * 0.014], [0.018, 0.0145 + i * 0.014], [0.0177, 0.0155 + i * 0.014]])),
  turned(DULL, [[0, -0.062], [0.021, -0.06], [0.021, -0.046], [0, -0.044]]),
  rod(STEEL, at(0, -0.15, 0), at(0, -0.05, 0), 0.0045),
  ...[-0.034, 0.034].map((z) => painted(new THREE.TorusGeometry(0.014, 0.0032, 6, 18).rotateY(Math.PI / 2).translate(0, -0.055, z), DULL)),
  painted(new THREE.TorusGeometry(0.015, 0.0035, 6, 18).rotateY(Math.PI / 2).translate(0, -0.165, 0), DULL),
  turned(DULL, [[0, 0.14], [0.008, 0.142], [0.006, 0.162], [0, 0.164]]),
  rod(STEEL, at(0, 0.16, 0), at(0, 0.3, 0), 0.0017, 0.0007, 6),
]

const makers = { knife, saw, syringe }

export function createWeapons() {
  const material = createInstrumentMaterial(0.9)
  const create = (weapon: SurgeonWeapon) => {
    const mesh = new THREE.Mesh(merged(makers[weapon]()), material)
    mesh.castShadow = true
    return mesh
  }
  return { knife: create('knife'), saw: create('saw'), syringe: create('syringe') }
}
