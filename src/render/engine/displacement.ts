import * as THREE from 'three'
import { FLOOR_HEIGHT } from '../../../shared/map/building.ts'
import { clamp, TAU } from '../../../shared/common/math.ts'

const { lerp } = THREE.MathUtils
export const KNOT_SPACING = 8
export const SLANT = 1.2
const KNOTS = 64
const FIRST_KNOT = 16
const ROWS = { along: 0, across: 1, storey: 2 }
const STOREY_STRETCH = [0.1, -0.12, 0.2, -0.08, 0.26]
const BREATH = { share: 0.09, perSecond: 0.42, perKnot: 0.9 }
const PADDING = 2.4
const SWELL = 0.35

type Vector = { x: number; y: number; z: number }

const table = new Float32Array(KNOTS * 3 * 4)
const texture = new THREE.DataTexture(table, KNOTS, 3, THREE.RGBAFormat, THREE.FloatType)
texture.clone = () => texture
const eyeShift = new THREE.Vector4()
eyeShift.clone = () => eyeShift

const wave = (at: number, length: number, slope: number, phase: number) => Math.sin((at / length) * TAU + phase) * (slope * length) / TAU

const near = (at: number, middle: number, reach: number) => Math.max(0, 1 - Math.abs(at - middle) / reach)

export const BENT = { along: [-40, 160], across: [-40, 56] } as const

function alongAt(x: number): Vector {
  const [west, middle, east, tower] = [near(x, 25, 35), near(x, 62, 35), near(x, 108, 40), near(x, -20, 25)]
  return {
    x: wave(x, 46, 0.2 * middle + 0.08, 1.1),
    y: wave(x, 38, 0.05 + 0.1 * middle + 0.07 * tower, 0.4),
    z: wave(x, 43, 0.05 + 0.1 * west + 0.07 * east, 2.2) + wave(x, 71, 0.05, 0.7),
  }
}

const acrossAt = (z: number): Vector => ({ x: wave(z, 39, 0.1, 0.9), y: wave(z, 47, 0.085, 2.6), z: wave(z, 52, 0.09, 0.2) })

function storeyAt(level: number): Vector {
  let y = 0
  for (let floor = 0; floor < level; floor++) y += STOREY_STRETCH[floor % STOREY_STRETCH.length]! * FLOOR_HEIGHT
  return { x: 0, y: level < 0 ? level * FLOOR_HEIGHT * 0.16 : y, z: 0 }
}

function write(row: number, knot: number, { x, y, z }: Vector, share: number) {
  table.set([x * share, y * share, z * share], (row * KNOTS + knot) * 4)
}

let shown = { wrongness: 0, breath: 0 }

export function bend(wrongness: number, time: number, isCalm: boolean, swell = 0) {
  const share = wrongness * (isCalm ? 0.7 : 1 + swell * SWELL)
  const breath = isCalm || !share ? 0 : time
  if (share === shown.wrongness && breath === shown.breath) return
  shown = { wrongness: share, breath }
  for (let knot = 0; knot < KNOTS; knot++) {
    const at = (knot - FIRST_KNOT) * KNOT_SPACING
    const lift = breath ? 1 + BREATH.share * Math.sin(breath * BREATH.perSecond * TAU * 0.5 + knot * BREATH.perKnot) : 1
    write(ROWS.along, knot, alongAt(clamp(at, ...BENT.along)), share * lift)
    write(ROWS.across, knot, acrossAt(clamp(at, ...BENT.across)), share * lift)
    write(ROWS.storey, knot, storeyAt(knot - FIRST_KNOT), share)
  }
  texture.needsUpdate = true
}

function readKnots(row: number, at: number, into: THREE.Vector3) {
  const place = clamp(at + FIRST_KNOT, 0, KNOTS - 1.001)
  const [first, share] = [(row * KNOTS + Math.floor(place)) * 4, place % 1]
  into.x += lerp(table[first]!, table[first + 4]!, share)
  into.y += lerp(table[first + 1]!, table[first + 5]!, share)
  into.z += lerp(table[first + 2]!, table[first + 6]!, share)
}

export function displacementAt({ x, y, z }: Vector, into = new THREE.Vector3()) {
  into.set(0, 0, 0)
  if (!shown.wrongness) return into
  readKnots(ROWS.along, (x + SLANT * y) / KNOT_SPACING, into)
  readKnots(ROWS.across, (z + SLANT * y) / KNOT_SPACING, into)
  readKnots(ROWS.storey, y / FLOOR_HEIGHT, into)
  return into
}

const number = (value: number) => value.toFixed(4)

const DISPLACEMENT = `
uniform highp sampler2D displacements;
uniform vec4 eyeShift;
vec3 readKnots(int row, float at) {
  float place = clamp(at + ${number(FIRST_KNOT)}, 0.0, ${number(KNOTS - 1.001)});
  int knot = int(place);
  return mix(texelFetch(displacements, ivec2(knot, row), 0).xyz, texelFetch(displacements, ivec2(knot + 1, row), 0).xyz, fract(place));
}
vec3 displacementAt(vec3 place) {
  vec2 at = (place.xz + ${number(SLANT)} * place.y) / ${number(KNOT_SPACING)};
  return readKnots(${ROWS.along}, at.x) + readKnots(${ROWS.across}, at.y) + readKnots(${ROWS.storey}, place.y / ${number(FLOOR_HEIGHT)});
}
vec4 displace(vec3 place) {
  if (eyeShift.w == 0.0) return vec4(0.0);
  return viewMatrix * vec4(displacementAt(place) - eyeShift.xyz, 0.0);
}
`

const MOVE_VERTEX = `
vec4 site = vec4(transformed, 1.0);
#ifdef USE_BATCHING
site = batchingMatrix * site;
#endif
#ifdef USE_INSTANCING
site = instanceMatrix * site;
#endif
gl_Position = projectionMatrix * (mvPosition + displace((modelMatrix * site).xyz));
`

type Shader = Pick<THREE.ShaderMaterial, 'uniforms' | 'vertexShader'>

const replaceLast = (text: string, from: string, to: string) => text.slice(0, text.lastIndexOf(from)) + to + text.slice(text.lastIndexOf(from) + from.length)

function extend(shader: Shader, from: string, to: string) {
  shader.uniforms.displacements = { value: texture }
  shader.uniforms.eyeShift = { value: eyeShift }
  shader.vertexShader = DISPLACEMENT + replaceLast(shader.vertexShader, from, to)
}

for (const name of ['basic', 'lambert', 'standard', 'physical', 'points'] as const) extend(THREE.ShaderLib[name], '#include <project_vertex>', `#include <project_vertex>${MOVE_VERTEX}`)
extend(THREE.ShaderLib.sprite, 'gl_Position = projectionMatrix * mvPosition;', 'gl_Position = projectionMatrix * (mvPosition + displace(modelMatrix[3].xyz));')

export function displaceShader<Material extends Shader>(material: Material, place = 'position') {
  extend(material, /}\s*$/.exec(material.vertexShader)![0], `  gl_Position += projectionMatrix * displace((modelMatrix * vec4(${place}, 1.0)).xyz);\n}`)
  return material
}

let isCastingShadows = false

const eye = new THREE.Vector3()

export function followEye(shadowMap: Pick<THREE.WebGLShadowMap, 'render'>) {
  const { render } = shadowMap
  shadowMap.render = (lights, scene, camera) => {
    const { x, y, z } = displacementAt(eye.setFromMatrixPosition(camera.matrixWorld), eye)
    eyeShift.set(x, y, z, shown.wrongness)
    isCastingShadows = true
    render.call(shadowMap, lights, scene, camera)
    isCastingShadows = false
  }
}

const padded = new THREE.Sphere()
const { intersectsSphere } = THREE.Frustum.prototype
THREE.Frustum.prototype.intersectsSphere = function (sphere) {
  if (!shown.wrongness || isCastingShadows) return intersectsSphere.call(this, sphere)
  padded.copy(sphere).radius += PADDING * shown.wrongness
  return intersectsSphere.call(this, padded)
}
