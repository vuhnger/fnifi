import * as THREE from 'three'
import type { Assets } from './assets.ts'
import { Character } from './character.ts'
import { noise } from './noise.ts'

const SHELLS = 14
const HAIR = 0.036

const toBind = new THREE.Matrix4()

function patch(material: THREE.MeshStandardMaterial, key: string, uniforms: Record<string, THREE.IUniform>, vertex: string, color: string, after = '') {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    const names = Object.entries(uniforms).map(([name, { value }]) => `uniform ${value instanceof THREE.Matrix4 ? 'mat4' : 'float'} ${name};`).join('\n')
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${names}\nvarying vec3 vBind;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvBind = (toBind * vec4(position, 1.0)).xyz;\n${vertex}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${names}\nvarying vec3 vBind;\n${noise}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${color}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${after}`)
  }
  material.customProgramCacheKey = () => key
}

const skin = `
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grey) * vec3(0.98, 1.0, 0.86), 0.62) * 0.72;
vec3 mirrored = vec3(abs(vBind.x), vBind.yz);
vec2 socket = (mirrored.xy - vec2(0.033, 1.683)) / vec2(0.027, 0.019);
float hollow = (1.0 - smoothstep(0.1, 1.45, length(socket))) * step(0.05, vBind.z);
float eyeball = 1.0 - smoothstep(0.0125, 0.0135, distance(mirrored, vec3(0.032, 1.686, 0.094)));
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.3, 0.2, 0.2), hollow * (1.0 - eyeball) * 0.85);
float cheek = 1.0 - smoothstep(0.0, 1.0, length((mirrored - vec3(0.055, 1.635, 0.085)) / vec3(0.02, 0.026, 0.05)));
diffuseColor.rgb *= 1.0 - cheek * 0.5;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.82, 0.6) * (0.25 + grey * 1.6), eyeball * 0.8);
float dirt = smoothstep(0.42, 0.66, fbm(vBind * vec3(34.0, 22.0, 34.0)));
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.3, 0.24, 0.18), dirt * 0.72 * (1.0 - eyeball));
float veins = smoothstep(0.05, 0.0, abs(noise3(vBind * 95.0) - 0.5)) * smoothstep(0.5, 0.7, noise3(vBind * 23.0));
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.72, 0.42, 0.45), veins * 0.45);
`

const cloth = `
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grey) * vec3(1.0, 0.92, 0.78), 0.55) * 0.5;
float stain = smoothstep(0.4, 0.62, fbm(vBind * vec3(7.0, 4.0, 7.0) + 3.7));
float drip = smoothstep(0.5, 0.8, noise3(vec3(vBind.x * 38.0, vBind.y * 3.0, vBind.z * 38.0)));
float mud = smoothstep(0.75, 0.05, vBind.y + fbm(vBind * 9.0) * 0.45 - 0.2);
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.34, 0.28, 0.2), clamp(stain * 0.75 + drip * 0.3, 0.0, 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.052, 0.038, 0.024), mud * 0.85);
float fingers = smoothstep(0.5, 0.62, abs(vBind.x));
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.4, 0.32, 0.26), fingers);
`

const hair = `
float jaw = smoothstep(1.642, 1.628, vBind.y - max(0.0, abs(vBind.x) - 0.045) * 1.7) * smoothstep(-0.03, 0.02, vBind.z);
float fringe = smoothstep(0.015, -0.01, vBind.z) * smoothstep(1.57, 1.6, vBind.y) + smoothstep(0.062, 0.075, abs(vBind.x)) * smoothstep(0.075, 0.055, vBind.z) * step(1.64, vBind.y);
float lips = 1.0 - smoothstep(0.75, 1.1, length((vBind.xy - vec2(0.0, 1.6125)) / vec2(0.027, 0.0095)));
float inside = step(vBind.z, 0.108) * step(abs(vBind.x), 0.03) * step(1.585, vBind.y) * step(0.05, vBind.z);
float throat = smoothstep(1.515, 1.55, vBind.y);
float cover = clamp(max(jaw, fringe), 0.0, 1.0) * (1.0 - lips) * (1.0 - inside) * throat;
vec2 cell = vMapUv * 250.0;
vec3 seed = vec3(floor(cell), 1.0);
float grown = hash13(seed) * (0.55 + 0.6 * noise3(vBind * 60.0));
float strand = length(fract(cell) - 0.5 - (vec2(hash13(seed + 7.0), hash13(seed + 13.0)) - 0.5) * 0.5);
if (cover < 0.25 || grown * cover < shell || strand > 0.52 * (1.0 - shell * 0.72)) discard;
vec3 tone = mix(vec3(0.075, 0.062, 0.05), vec3(0.2, 0.19, 0.17), hash13(seed + 3.0));
diffuseColor.rgb = tone * (0.28 + shell * 0.95);
`

function knit(color: string, dark: string) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')!
  context.fillStyle = dark
  context.fillRect(0, 0, 64, 64)
  context.strokeStyle = color
  context.lineWidth = 7
  context.lineCap = 'round'
  for (let row = -1; row < 5; row++) {
    for (const x of [16, 48]) {
      context.beginPath()
      context.moveTo(x - 11, row * 16)
      context.lineTo(x, row * 16 + 12)
      context.lineTo(x + 11, row * 16)
      context.stroke()
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}

function woollen(color: string, dark: string, across: number, up: number) {
  const map = knit(color, dark)
  map.repeat.set(across, up)
  return new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 1.6, roughness: 1, side: THREE.DoubleSide })
}

function beanie() {
  const profile: [number, number][] = [[0.99, -0.008], [1.05, -0.006], [1.07, 0.012], [1.06, 0.036], [1.01, 0.04], [1.02, 0.055], [0.98, 0.085], [0.84, 0.115], [0.6, 0.136], [0.32, 0.146], [0.02, 0.149]]
  const geometry = new THREE.LatheGeometry(new THREE.SplineCurve(profile.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(40), 48)
  const position = geometry.attributes.position
  const point = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i)
    const crumple = Math.sin(point.x * 7 + 1) * Math.sin(point.z * 6) * Math.max(0, point.y - 0.03) * 0.13
    const height = point.y
    point.x = point.x * 0.094 * (1 + crumple * 4) + height * height * 1.3
    point.z = point.z * 0.117 * (1 + crumple * 4) - height * height * 2.6
    point.y = height + crumple - point.z * 0.12
    position.setXYZ(i, point.x, point.y, point.z)
  }
  geometry.computeVertexNormals()
  const hat = new THREE.Mesh(geometry, woollen('#3d3a31', '#0d0c0a', 30, 14))
  hat.position.set(0, 1.727, 0.01)
  hat.castShadow = true
  return hat
}

function scarf() {
  const wrap = new THREE.Group()
  const material = woollen('#4a3527', '#120c08', 26, 5)
  ;[[1.505, 0.083, 0.031, 0.16], [1.475, 0.098, 0.034, -0.1]].forEach(([y, radius, thickness, slope]) => {
    const geometry = new THREE.TorusGeometry(radius, thickness, 12, 48)
    const position = geometry.attributes.position
    for (let i = 0; i < position.count; i++) {
      const angle = Math.atan2(position.getY(i), position.getX(i))
      position.setZ(i, position.getZ(i) * (0.85 + Math.sin(angle * 5 + y * 90) * 0.16) + Math.sin(angle * 3 + y * 40) * 0.006)
    }
    geometry.computeVertexNormals()
    const loop = new THREE.Mesh(geometry, material)
    loop.rotation.set(-Math.PI / 2 + 0.28, slope, 0)
    loop.position.set(0, y, 0.004)
    loop.castShadow = loop.receiveShadow = true
    wrap.add(loop)
  })
  return wrap
}

export class Pantemannen extends Character {
  private readonly shine = { value: 0 }

  constructor(assets: Assets) {
    super(assets, 'pantemannen')
    this.root.updateMatrixWorld(true)
    const meshes: THREE.SkinnedMesh[] = []
    this.root.traverse((object) => {
      if (object instanceof THREE.SkinnedMesh) meshes.push(object)
    })
    for (const mesh of meshes) {
      const material = mesh.material as THREE.MeshStandardMaterial
      if (material.name === 'opacity') {
        mesh.visible = false
        continue
      }
      toBind.multiplyMatrices(mesh.skeleton.bones[0].matrixWorld, mesh.skeleton.boneInverses[0])
      const bind = { value: toBind.clone() }
      if (material.name === 'head') {
        const glow = 'float pupil = 1.0 - smoothstep(0.003, 0.0062, length(mirrored.xy - vec2(0.032, 1.686)));\ntotalEmissiveRadiance += vec3(1.0, 0.78, 0.42) * pupil * step(0.1, vBind.z) * eyeball * shine;'
        patch(material, 'pantemannen-skin', { toBind: bind, shine: this.shine }, '', skin, glow)
        this.grow(mesh, material, bind)
      } else {
        patch(material, 'pantemannen-cloth', { toBind: bind }, '', cloth)
      }
      material.needsUpdate = true
    }
    this.bone('Head').attach(beanie())
    this.bone('Neck').attach(scarf())
    for (const side of ['L', 'R']) {
      this.bone(`${side}_Forearm`).position.multiplyScalar(1.12)
      this.bone(`${side}_Hand`).position.multiplyScalar(1.14)
    }
    this.root.scale.setScalar(1.07)
  }

  glint(amount: number) {
    this.shine.value = amount
  }

  private grow(mesh: THREE.SkinnedMesh, base: THREE.MeshStandardMaterial, toBind: { value: THREE.Matrix4 }) {
    const unit = new THREE.Vector3().setFromMatrixScale(toBind.value).x
    for (let layer = 1; layer <= SHELLS; layer++) {
      const share = layer / SHELLS
      const material = new THREE.MeshStandardMaterial({ map: base.map, roughness: 0.95, side: THREE.DoubleSide })
      const droop = 'vec3 down = normalize((inverse(toBind) * vec4(0.0, -1.0, 0.0, 0.0)).xyz);\ntransformed += (normalize(objectNormal) * (shell - shell * shell * 0.35) + down * shell * shell * 0.75) * reach;'
      patch(material, 'pantemannen-hair', { toBind, shell: { value: share }, reach: { value: HAIR / unit } }, droop, hair)
      const fur = new THREE.SkinnedMesh(mesh.geometry, material)
      fur.bind(mesh.skeleton, mesh.bindMatrix)
      fur.frustumCulled = false
      fur.receiveShadow = true
      mesh.parent!.add(fur)
      fur.position.copy(mesh.position)
      fur.quaternion.copy(mesh.quaternion)
      fur.scale.copy(mesh.scale)
      this.materials.push(material)
    }
  }
}
