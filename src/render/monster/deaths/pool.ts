import * as THREE from 'three'
import { IN_PLACE } from '../../engine/geometry.ts'
import { patchMaterial } from '../../characters/skin.ts'
import { STRIKES } from './surgeryTimes.ts'

type Clock = { value: number }

const POOL_METRES = 2.6

const spread = `
float ragged = fbm(vec3(vBind.xz * 3.1, 2.0)) - 0.47;
float reach = 0.85 * (1.0 - exp(-max(0.0, clock - ${(STRIKES[0] + 1).toFixed(2)}) * 0.2));
float edge = reach - length(vBind.xz * vec2(1.25, 0.95)) - ragged * 0.55 * min(1.0, reach * 3.0);
if (edge < 0.0 || reach < 0.02) discard;
diffuseColor.rgb *= 0.6 + 0.4 * smoothstep(0.05, 0.0, edge);
`

export function createPool(clock: Clock) {
  const material = new THREE.MeshStandardMaterial({ color: 0x8a0d09, emissive: 0x0d0100, roughness: 0.14, polygonOffset: true, polygonOffsetFactor: -2 })
  patchMaterial(material, { toBind: { value: IN_PLACE }, clock }, { color: spread })
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(POOL_METRES, POOL_METRES).rotateX(-Math.PI / 2), material)
  pool.receiveShadow = true
  return pool
}
