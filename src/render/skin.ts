import * as THREE from 'three'
import { createGeometry } from './geometry.ts'
import { noise } from './noise.ts'

type Uniforms = Record<string, THREE.IUniform>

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

const skin = `
vec3 mirrored = vec3(abs(vBind.x), vBind.yz);
vec3 pupilAt = eyeAt;
float faced = smoothstep(0.03, 0.07, vBind.z);
float eyeball = step(0.5, vEye);
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
vec3 dead = mix(vec3(grey), diffuseColor.rgb, 0.42) * vec3(0.86, 0.9, 0.86);
float blotch = fbm(vBind * vec3(26.0, 20.0, 26.0));
dead *= mix(vec3(0.78, 0.74, 0.8), vec3(1.06, 1.03, 0.98), smoothstep(0.35, 0.65, blotch));
float bruise = (1.0 - smoothstep(0.5, 1.9, length((mirrored.xy - vec2(0.031, 1.682)) / vec2(0.022, 0.017)))) * faced;
dead *= mix(vec3(1.0), vec3(0.5, 0.33, 0.36), bruise * (0.75 + 0.4 * blotch));
float rim = (1.0 - smoothstep(0.0136, 0.0165, distance(mirrored, pupilAt)));
dead = mix(dead, vec3(0.3, 0.07, 0.06), rim * 0.55);
float lips = (1.0 - smoothstep(0.6, 1.3, length((vBind.xy - vec2(0.0, 1.609)) / vec2(0.028, 0.011)))) * faced;
dead = mix(dead, dead * vec3(0.62, 0.5, 0.58), lips * 0.8);
float thread = abs(noise3(vBind * vec3(70.0, 48.0, 70.0) + fbm(vBind * 40.0) * 2.0) - 0.5);
float vein = smoothstep(0.045, 0.0, thread) * smoothstep(0.42, 0.62, noise3(vBind * 19.0)) * smoothstep(1.62, 1.72, vBind.y + abs(vBind.x) * 0.6);
dead *= mix(vec3(1.0), vec3(0.6, 0.56, 0.74), vein * 0.55);
float grime = smoothstep(0.5, 0.72, fbm(vBind * vec3(48.0, 30.0, 48.0) + 9.0));
dead *= mix(vec3(1.0), vec3(0.55, 0.47, 0.38), grime * 0.5);
vec2 off = mirrored.xy - pupilAt.xy;
float out2 = length(off);
float around = atan(off.y, off.x);
float vessel = smoothstep(0.16, 0.0, abs(noise3(vec3(around * 5.0, out2 * 160.0, sign(vBind.x) * 3.0)) - 0.5)) * smoothstep(iris, 0.0125, out2);
vec3 sclera = mix(vec3(0.5, 0.45, 0.38), vec3(0.5, 0.1, 0.07), vessel * 0.75);
sclera *= mix(1.0, 0.45, smoothstep(0.007, 0.0135, out2));
float fibre = noise3(vec3(around * 14.0, out2 * 260.0, 5.0));
vec3 ring = mix(vec3(0.2, 0.235, 0.23), vec3(0.09, 0.115, 0.12), fibre) * mix(1.0, 0.25, smoothstep(iris * 0.72, iris, out2));
ring *= smoothstep(pupil, pupil + 0.0012, out2);
vec3 eye = mix(ring, sclera, smoothstep(iris - 0.0003, iris + 0.0005, out2));
diffuseColor.rgb = mix(dead, eye, eyeball);
`

const gloss = `
float sheen = fbm(vBind * vec3(60.0, 40.0, 60.0));
roughnessFactor = mix(0.34 + sheen * 0.34, 0.06, eyeball);
`

const pores = `
float bumps = (noise3(vBind * 900.0) * 0.00012 + fbm(vBind * vec3(240.0, 420.0, 240.0)) * 0.0003) * (1.0 - eyeball);
normal = normalize(mix(normal, normalize(vNormal) * faceDirection, eyeball));
${emboss}`

const light = `
totalEmissiveRadiance += vec3(0.6, 0.58, 0.5) * eyeball * smoothstep(iris, iris + 0.001, out2) * shine * 0.12;
`

const scatter = `
float wrap = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.0);
outgoingLight += outgoingLight * vec3(0.5, 0.1, 0.04) * wrap * (1.0 - eyeball);
`

const taut = `
vEye = dot(skinWeight, step(abs(skinIndex - eyes.x), vec4(0.1)) + step(abs(skinIndex - eyes.y), vec4(0.1)));
`

const warp = `
vec3 beside = vec3(abs(vBind.x), vBind.yz);
float sunken = 1.0 - smoothstep(0.0, 1.0, length((beside - vec3(0.056, 1.63, 0.07)) / vec3(0.03, 0.042, 0.055)));
float temple = 1.0 - smoothstep(0.0, 1.0, length((beside - vec3(0.07, 1.715, 0.055)) / vec3(0.028, 0.035, 0.045)));
vec3 pull = vec3(-sign(vBind.x) * (sunken * 0.011 + temple * 0.006), 0.0, -sunken * 0.005);
transformed += (inverse(toBind) * vec4(pull, 0.0)).xyz;
`

export const patchSkin = (material: THREE.Material, uniforms: Uniforms, cut = '') =>
  patchMaterial(material, uniforms, { cut, vertex: warp, facing: taut, color: skin, gloss, bump: pores, emissive: light, last: scatter })

const NUDGE = 0.01

export function bakeSkin(mesh: THREE.SkinnedMesh) {
  const { position, normal, uv } = mesh.geometry.attributes
  const [positions, normals, uvs]: number[][] = [[], [], []]
  const [point, tip, resting] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  for (let i = 0; i < position.count; i++) {
    resting.fromBufferAttribute(position, i)
    mesh.applyBoneTransform(i, point.copy(resting)).applyMatrix4(mesh.matrixWorld)
    mesh.applyBoneTransform(i, tip.fromBufferAttribute(normal, i).multiplyScalar(NUDGE).add(resting)).applyMatrix4(mesh.matrixWorld)
    positions.push(...point)
    normals.push(...tip.sub(point).normalize())
    uvs.push(uv.getX(i), uv.getY(i))
  }
  return createGeometry({ positions, normals, uvs, indices: [...mesh.geometry.index!.array] })
}

export function weighVertices({ skeleton, geometry }: THREE.SkinnedMesh, top: THREE.Object3D) {
  const { skinIndex, skinWeight } = geometry.attributes
  const below = new Set<THREE.Object3D>()
  top.traverse((bone) => below.add(bone))
  const isBelow = skeleton.bones.map((bone) => below.has(bone))
  return Array.from({ length: skinIndex.count }, (_, vertex) =>
    [0, 1, 2, 3].reduce((sum, slot) => sum + (isBelow[skinIndex.getComponent(vertex, slot)] ? skinWeight.getComponent(vertex, slot) : 0), 0))
}
