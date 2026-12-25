import * as THREE from 'three'
import { between, createRng } from '../../../../shared/common/rng.ts'
import { IN_PLACE } from '../../engine/geometry.ts'
import { patchMaterial } from '../../characters/skin.ts'

export const LENS_METRES = 0.11
const DROPS = 10
const LATE_DROPS = 3

export type Smears = { hits: readonly number[]; cover: number; edge: number; rinse?: string; late?: readonly number[] }

const float = (value: number) => value.toFixed(4)

function smear({ hits, cover, edge, rinse = 'float rinsed = 0.0;', late = [] }: Smears) {
  const rng = createRng(6)
  const spot = (x: number, y: number) => `vec2(${float(between(rng, -x, x))}, ${float(between(rng, -y, y))})`
  const dropsAfter = (moments: readonly number[], count: number) => Array.from({ length: count }, (_, index) =>
    `wet = max(wet, dropAt(at, clock - ${float(moments[(index * 5) % moments.length])}, ${spot(0.12, 0.06)}, ${float(between(rng, 0.0012, 0.0045))}, ${float(between(rng, 0.001, 0.006))}));`).join('\n')
  const splats = hits.map((moment) => `
hits += smoothstep(${float(moment)}, ${float(moment + 0.15)}, clock) * ${float(1 / hits.length)};
wet = max(wet, splatAt(torn, clock - ${float(moment)}, ${spot(0.13, 0.065)}, ${float(between(rng, 0.006, 0.02))}, flecks, runnels));`).join('')
  return `
vec2 at = vBind.xy;
float ragged = fbm(vec3(at * 26.0, 1.0));
float running = fbm(vec3(at.x * 75.0, at.y * 7.0 + clock * 0.25, 4.0));
float rim = length(at / vec2(0.15, 0.085));
float fine = fbm(vec3(at * 120.0, 7.0));
vec2 torn = at + (vec2(ragged, running) - 0.47) * 0.03 + (vec2(fine, noise3(vec3(at * 210.0, 3.0))) - 0.5) * 0.016;
vec2 cell = floor(at * 330.0);
vec2 shifted = fract(at * 330.0) - 0.5 - (vec2(hash13(vec3(cell, 11.0)), hash13(vec3(cell, 13.0))) - 0.5) * 0.7;
float flecks = step(0.76, hash13(vec3(cell, 5.0))) * smoothstep(0.32, 0.12, length(shifted) / (0.3 + 0.7 * hash13(vec3(cell, 9.0))));
float runnels = smoothstep(0.55, 0.68, noise3(vec3(at.x * 330.0, at.y * 9.0, 2.0)));
float wet = 0.0;
float hits = 0.0;
${splats}
${dropsAfter(hits, DROPS)}
wet = max(wet, smoothstep(0.0, 0.07, hits * (${float(cover)} + ${float(edge)} * rim) - 0.55 * ragged - 0.45 * running - 0.1));
${rinse}
${dropsAfter(late, late.length * LATE_DROPS)}
if (wet < 0.01) discard;
diffuseColor.a = wet * (0.97 - 0.3 * rinsed);
diffuseColor.rgb *= (0.35 + 0.65 * ragged) * (0.55 + 0.9 * fine);
`
}

const shapes = `
float splatAt(vec2 at, float since, vec2 centre, float radius, float flecks, float runnels) {
  if (since < 0.0) return 0.0;
  vec2 off = at - centre;
  float grown = radius * smoothstep(0.0, 0.1, since);
  float far = length(off);
  float run = min(0.075, since * 0.02) * (0.4 + 0.6 * runnels);
  float dripping = runnels * smoothstep(grown * 0.9, grown * 0.5, abs(off.x)) * step(off.y, 0.0) * smoothstep(run + grown, run + grown - 0.006, -off.y);
  return max(max(smoothstep(0.002, -0.002, far - grown * 0.8), dripping * 0.9), flecks * smoothstep(grown * 3.4, grown * 1.2, far));
}
float dropAt(vec2 at, float since, vec2 centre, float radius, float pace) {
  if (since < 0.0) return 0.0;
  float slid = pace * since;
  vec2 off = at - centre;
  off.y += slid;
  float wobble = 1.0 + 0.12 * sin(atan(off.y, off.x) * 3.0 + centre.x * 900.0);
  float bead = smoothstep(radius * wobble, radius * 0.35, length(off));
  float trail = smoothstep(radius * 0.45, 0.0, abs(off.x + sin(off.y * 400.0) * 0.0003)) * step(0.0, off.y) * step(off.y, slid) * 0.55;
  return max(bead, trail);
}
`

export function createLens(clock: { value: number }, smears: Smears) {
  const material = new THREE.MeshStandardMaterial({ color: 0x7a0a06, emissive: 0x6e0904, roughness: 0.25, transparent: true, depthTest: false, depthWrite: false })
  patchMaterial(material, { toBind: { value: IN_PLACE }, clock }, { color: smear(smears), emissive: 'totalEmissiveRadiance *= 0.25 + 1.5 * ragged * running;' })
  const compile = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${shapes}\nvoid main() {`)
  }
  const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.26).translate(0, 0, -LENS_METRES), material)
  lens.renderOrder = 20
  lens.frustumCulled = false
  return lens
}

export function holdLens(lens: THREE.Mesh, { position, quaternion }: THREE.Camera) {
  lens.position.copy(position)
  lens.quaternion.copy(quaternion)
}
