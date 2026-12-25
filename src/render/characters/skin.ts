import * as THREE from 'three'
import { noise } from '../engine/noise.ts'

export type Uniforms = Record<string, THREE.IUniform>

export interface Chunks {
  vertex?: string
  facing?: string
  cut?: string
  color?: string
  gloss?: string
  bump?: string
  emissive?: string
  last?: string
}

export const bindMatrix = (mesh: THREE.SkinnedMesh) => new THREE.Matrix4().multiplyMatrices(mesh.skeleton.bones[0].matrixWorld, mesh.skeleton.boneInverses[0])

const glslType = (value: unknown) => (value instanceof THREE.Matrix4 ? 'mat4' : value instanceof THREE.Vector3 ? 'vec3' : value instanceof THREE.Vector2 ? 'vec2' : 'float')

export function patchMaterial(material: THREE.Material, uniforms: Uniforms, chunks: Chunks) {
  const { vertex = '', facing = '', cut = '', color = '', gloss = '', bump = '', emissive = '', last = '' } = chunks
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    const names = Object.entries(uniforms).map(([name, { value }]) => `uniform ${glslType(value)} ${name};`).join('\n')
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${names}\nvarying vec3 vBind;\nvarying float vEye;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nvBind = (toBind * vec4(position, 1.0)).xyz;\n${facing}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${names}\nvarying vec3 vBind;\nvarying float vEye;\n${noise}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${cut}\n${color}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${bump}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${gloss}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${emissive}`)
      .replace('#include <opaque_fragment>', `${last}\n#include <opaque_fragment>`)
  }
  material.customProgramCacheKey = () => Object.values(chunks).join()
}

export const emboss = `
vec3 slopeX = dFdx(-vViewPosition);
vec3 slopeY = dFdy(-vViewPosition);
vec3 first = cross(slopeY, normal);
vec3 second = cross(normal, slopeX);
float area = dot(slopeX, first) * faceDirection;
normal = normalize(abs(area) * normal - sign(area) * (dFdx(bumps) * first + dFdy(bumps) * second));
`

const wound = `
float ragged = noise3(vBind * vec3(150.0, 90.0, 60.0)) * 0.65 + noise3(vBind * vec3(420.0, 300.0, 90.0)) * 0.35 - 0.5;
float along = vBind.x;
float bite = vBind.y - 1.609 - max(along - 0.018, 0.0) * 0.62;
float gash = 0.0115 * smoothstep(-0.034, -0.016, along) * smoothstep(0.07, 0.05, along) * smoothstep(0.03, 0.05, vBind.z);
float strain = length(vec2(dFdx(vBind.x), dFdy(vBind.x))) / max(length(vec2(dFdx(vBind.y), dFdy(vBind.y))), 1e-6);
float torn = abs(bite) - gash - ragged * 0.012 + 0.0015 + step(gash, 0.003);
float isRaw = smoothstep(0.0012, -0.0004, torn);
float place = along * 150.0 + step(0.0, bite) * 0.4 + noise3(vec3(along * 60.0, step(0.0, bite) * 7.0, 2.0)) * 0.9;
float tooth = abs(fract(place) * 2.0 - 1.0);
float decay = fract(sin(floor(place) * 12.9898 + step(0.0, bite) * 4.1) * 43758.5453);
float root = abs(bite) / 0.0075 + tooth * tooth * 0.3 + ragged * 0.3 + decay * 0.35;
float isTooth = isRaw * smoothstep(1.02, 0.94, root) * smoothstep(0.97, 0.84, tooth) * smoothstep(0.0003, 0.0011, abs(bite) + ragged * 0.0006 - decay * 0.0009) * step(decay, 0.88) * smoothstep(3.0, 2.1, strain);
`

export const complexion = `
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
float blotch = fbm(vBind * vec3(26.0, 20.0, 26.0));
float mottle = smoothstep(0.32, 0.62, blotch);
float rotten = smoothstep(0.7, 0.76, fbm(vBind * vec3(15.0, 12.0, 15.0) + 4.3) + (blotch - 0.5) * 0.25 + rot * 0.6);
vec3 living = mix(vec3(grey), diffuseColor.rgb, 0.5) * mix(vec3(0.58, 0.45, 0.4), vec3(0.76, 0.67, 0.58), mottle);
vec3 dead = mix(vec3(grey), diffuseColor.rgb, 0.16) * vec3(0.74, 0.78, 0.7) * mix(vec3(0.5, 0.47, 0.55), vec3(1.06, 1.03, 0.94), mottle) * mix(vec3(0.3, 0.34, 0.2), vec3(1.0), rot * rot);
vec3 hide = mix(living, dead, rotten) * mix(vec3(1.0), vec3(0.42, 0.2, 0.17), rotten * (1.0 - rotten) * 4.0);
`

const skin = `
${wound}
vec3 mirrored = vec3(abs(vBind.x), vBind.yz);
vec3 pupilAt = eyeAt;
float faced = smoothstep(0.03, 0.07, vBind.z);
float eyeball = step(0.5, vEye);
${complexion}float bruise = (1.0 - smoothstep(0.7, 1.9, length((mirrored.xy - vec2(0.031, 1.682)) / vec2(0.023, 0.02)) + (blotch - 0.5) * 0.7)) * faced;
hide *= mix(vec3(1.0), vec3(0.09, 0.06, 0.065), bruise);
float rim = (1.0 - smoothstep(0.0136, 0.0165, distance(mirrored, pupilAt)));
hide = mix(hide, vec3(0.3, 0.07, 0.06), rim * 0.8);
float thread = abs(noise3(vBind * vec3(70.0, 48.0, 70.0) + fbm(vBind * 40.0) * 2.0) - 0.5);
float vein = smoothstep(0.045, 0.0, thread) * smoothstep(0.42, 0.62, noise3(vBind * 19.0)) * smoothstep(1.5, 1.6, vBind.y) * smoothstep(0.014, 0.024, distance(vBind.xy, vec2(0.0, 1.642)));
hide *= mix(vec3(1.0), vec3(0.34, 0.3, 0.42), vein * mix(0.3, 0.8, rotten));
float grime = smoothstep(0.5, 0.72, fbm(vBind * vec3(48.0, 30.0, 48.0) + 9.0));
hide *= mix(vec3(1.0), vec3(0.4, 0.33, 0.26), grime * 0.7);
float sore = smoothstep(0.6, 0.7, fbm(vBind * vec3(46.0, 38.0, 46.0) + 21.0) + ragged * 0.1);
hide = mix(hide, vec3(0.05, 0.018, 0.013) * (0.5 + blotch), sore * 0.75);
hide = mix(hide, vec3(0.035, 0.012, 0.01), smoothstep(0.011, 0.0, torn + (blotch - 0.5) * 0.008) * 0.85);
vec3 flesh = mix(vec3(0.012, 0.002, 0.002), vec3(0.02, 0.0062, 0.005), smoothstep(0.15, 1.1, abs(bite) / 0.0075) * (0.3 + blotch + ragged));
vec3 enamel = mix(vec3(0.2, 0.172, 0.12), vec3(0.045, 0.028, 0.016), smoothstep(0.3, 1.0, root + (blotch - 0.5) * 0.9)) * (1.1 - decay * 0.7);
hide = mix(hide, mix(flesh, enamel, isTooth), isRaw);
hide = mix(hide, vec3(0.13, 0.008, 0.006) * (0.5 + blotch), smear * faced * smoothstep(0.052, 0.03, length((vBind.xy - vec2(0.004, 1.598)) * vec2(0.8, 1.0)) + (blotch - 0.47) * 0.05) * 0.92);
vec2 off = mirrored.xy - pupilAt.xy;
float out2 = length(off);
float around = atan(off.y, off.x);
float vessel = smoothstep(0.16, 0.0, abs(noise3(vec3(around * 5.0, out2 * 160.0, sign(vBind.x) * 3.0)) - 0.5)) * smoothstep(iris, 0.0125, out2);
vec3 sclera = mix(vec3(0.27, 0.23, 0.17), vec3(0.2, 0.025, 0.02), vessel * 0.85);
sclera *= mix(1.0, 0.2, smoothstep(0.007, 0.0135, out2));
float fibre = noise3(vec3(around * 14.0, out2 * 260.0, 5.0));
vec3 ring = mix(vec3(0.2, 0.235, 0.23), vec3(0.09, 0.115, 0.12), fibre) * mix(1.0, 0.25, smoothstep(iris * 0.72, iris, out2));
ring *= smoothstep(pupil, pupil + 0.0012, out2);
float isBlind = step(vBind.x, 0.0);
ring = mix(ring, vec3(0.2, 0.215, 0.2) * (0.75 + 0.4 * fibre), isBlind * 0.88);
vec3 eye = mix(ring, sclera, smoothstep(iris - 0.0003, iris + 0.0005, out2));
diffuseColor.rgb = mix(hide, eye, eyeball);
`

const gloss = `
float sheen = fbm(vBind * vec3(60.0, 40.0, 60.0));
roughnessFactor = mix(mix(0.42 + sheen * 0.4, 0.46, isRaw), 0.06, eyeball);
`

const pores = `
float bumps = (noise3(vBind * 900.0) * 0.00012 + fbm(vBind * vec3(240.0, 420.0, 240.0)) * 0.0003 + (blotch - 0.5) * 0.0009 - vein * 0.0004 + sore * 0.0008 - isRaw * 0.0009 + isTooth * (1.0 - tooth * tooth) * 0.0018) * (1.0 - eyeball);
normal = normalize(mix(normal, normalize(vNormal) * faceDirection, eyeball));
${emboss}`

const light = `
totalEmissiveRadiance += vec3(0.6, 0.58, 0.5) * eyeball * smoothstep(iris, iris + 0.001, out2) * shine * 0.12;
`

const scatter = `
float wrap = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.0);
outgoingLight += outgoingLight * vec3(0.5, 0.1, 0.04) * wrap * (1.0 - eyeball) * (1.0 - isRaw);
`

export const eyeWeight = `
vEye = dot(skinWeight, step(abs(skinIndex - eyes.x), vec4(0.1)) + step(abs(skinIndex - eyes.y), vec4(0.1)));
`

const warp = `
vec3 beside = vec3(abs(vBind.x), vBind.yz);
float front = smoothstep(0.0, 0.05, vBind.z);
float sunken = 1.0 - smoothstep(0.0, 1.0, length((beside - vec3(0.056, 1.63, 0.07)) / vec3(0.034, 0.046, 0.06)));
float temple = 1.0 - smoothstep(0.0, 1.0, length((beside - vec3(0.07, 1.715, 0.055)) / vec3(0.03, 0.04, 0.05)));
float socket = (1.0 - smoothstep(0.015, 0.034, distance(beside.xy, eyeAt.xy))) * front;
float below = smoothstep(1.648, 1.555, vBind.y) * smoothstep(1.46, 1.54, vBind.y) * crook;
float droop = crook * smoothstep(0.004, 0.034, vBind.x) * smoothstep(1.735, 1.69, vBind.y) * smoothstep(1.5, 1.58, vBind.y) * front;
vec3 pull = vec3(-sign(vBind.x) * (sunken * 0.019 + temple * 0.011) - below * 0.01, -below * 0.027 - droop * 0.008, -sunken * 0.009 - socket * 0.011);
transformed += (inverse(toBind) * vec4(pull, 0.0)).xyz;
`

export const patchSkin = (material: THREE.Material, uniforms: Uniforms, own: Chunks = {}) =>
  patchMaterial(material, uniforms, { vertex: warp, facing: eyeWeight, color: skin, gloss, bump: pores, emissive: light, last: scatter, ...own })
