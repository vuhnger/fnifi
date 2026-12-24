import * as THREE from 'three'
import { between, createRng } from '../../../../shared/common/rng.ts'
import { IN_PLACE } from '../../engine/geometry.ts'
import { patchMaterial } from '../../characters/skin.ts'
import { CUT, STRIKES, STROKES, WASH } from './surgeryTimes.ts'

export const LENS_METRES = 0.11
export const STROKE_REACH = 0.2
const DROPS = 10

const rng = createRng(6)
const float = (value: number) => value.toFixed(4)
const spot = (x: number, y: number) => `vec2(${float(between(rng, -x, x))}, ${float(between(rng, -y, y))})`

const dropsAfter = (moments: readonly number[], count: number) => Array.from({ length: count }, (_, index) =>
  `wet = max(wet, dropAt(at, clock - ${float(moments[(index * 5) % moments.length])}, ${spot(0.12, 0.06)}, ${float(between(rng, 0.0012, 0.0045))}, ${float(between(rng, 0.001, 0.006))}));`).join('\n')

const splats = STRIKES.map((moment) => `
hits += smoothstep(${float(moment)}, ${float(moment + 0.15)}, clock);
wet = max(wet, step(${float(moment)}, clock) * smoothstep(0.004, 0.0, length(torn - ${spot(0.13, 0.065)}) - ${float(between(rng, 0.006, 0.02))} * smoothstep(${float(moment)}, ${float(moment + 0.1)}, clock)));`).join('')

const strokes = STROKES.map(({ from, to, y, way }, index) => `{
  float front = mix(${float(-STROKE_REACH)}, ${float(STROKE_REACH)}, smoothstep(${float(from)}, ${float(to)}, clock));
  float passed = smoothstep(front + 0.004, front - 0.012, at.x * ${float(way)});
  float band = 1.0 - smoothstep(0.028, 0.036, abs(at.y - ${float(y)} - 0.008 * sin(at.x * 18.0) + (ragged - 0.47) * 0.02));
  clean = max(clean, passed * band * (1.0 - 0.5 * smoothstep(0.52, 0.66, fbm(vec3(at.x * 9.0, at.y * 190.0, ${float(index)})))));
}`).join('\n')

const blood = `
vec2 at = vBind.xy;
float ragged = fbm(vec3(at * 26.0, 1.0));
float running = fbm(vec3(at.x * 75.0, at.y * 7.0 + clock * 0.25, 4.0));
float rim = length(at / vec2(0.15, 0.085));
vec2 torn = at + (vec2(ragged, running) - 0.47) * 0.03;
float wet = 0.0;
float hits = 0.0;
float clean = 0.0;
${splats}
${dropsAfter(STRIKES, DROPS)}
wet = max(wet, smoothstep(0.0, 0.07, hits * ${float(1.05 / STRIKES.length)} - 0.55 * ragged - 0.45 * running - 0.12 * rim - 0.1));
float rinsed = smoothstep(${float(WASH.from)}, ${float(WASH.from + 1.2)}, clock);
wet *= 1.0 - rinsed * 0.55 * smoothstep(0.42, 0.6, fbm(vec3(at.x * 95.0, at.y * 6.0 + clock * 1.7, 8.0)));
${strokes}
wet *= 1.0 - clean;
wet *= 1.0 - 0.95 * smoothstep(${float(WASH.to)}, ${float(WASH.to + 0.8)}, clock) * smoothstep(1.25, 0.75, rim + (ragged - 0.47) * 0.6);
${dropsAfter([CUT.from + 0.3], 3)}
if (wet < 0.01) discard;
diffuseColor.a = wet * (0.97 - 0.3 * rinsed);
diffuseColor.rgb *= 0.35 + 0.65 * ragged;
`

const dropShape = `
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

export function createLens(clock: { value: number }) {
  const material = new THREE.MeshStandardMaterial({ color: 0x7a0a06, emissive: 0x6e0904, roughness: 0.25, transparent: true, depthTest: false, depthWrite: false })
  patchMaterial(material, { toBind: { value: IN_PLACE }, clock }, { color: blood, emissive: 'totalEmissiveRadiance *= 0.25 + 1.5 * ragged * running;' })
  const compile = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer)
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${dropShape}\nvoid main() {`)
  }
  const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.26).translate(0, 0, -LENS_METRES), material)
  lens.renderOrder = 20
  lens.frustumCulled = false
  return lens
}
