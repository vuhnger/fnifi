import * as THREE from 'three'
import type { Assets } from './assets.ts'
import { Character } from './character.ts'
import { noise } from './noise.ts'
import { twitch } from './twitch.ts'
import { shapes } from './variants.ts'
import type { Shape, Variant } from './variants.ts'

const toBind = new THREE.Matrix4()
const forward = new THREE.Vector3(0, 0, 1)
const upward = new THREE.Vector3(0, 1, 0)

function patch(material: THREE.MeshStandardMaterial, key: string, uniforms: Record<string, THREE.IUniform>, vertex: string, color: string, after = '', last = '', facing = '') {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    const names = Object.entries(uniforms).map(([name, { value }]) => `uniform ${value instanceof THREE.Matrix4 ? 'mat4' : 'float'} ${name};`).join('\n')
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${names}\nvarying vec3 vBind;`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nvBind = (toBind * vec4(position, 1.0)).xyz;\n${facing}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${names}\nvarying vec3 vBind;\n${noise}`)
      .replace('#include <map_fragment>', `#include <map_fragment>\n${color}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${facing && 'normal = normalize(mix(normal, normalize(vNormal), smoothed));'}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${after}`)
      .replace('#include <opaque_fragment>', `${last}\n#include <opaque_fragment>`)
  }
  material.customProgramCacheKey = () => key
}

const skin = `
float smoothed = blank * smoothstep(0.0, 0.05, vBind.z) * smoothstep(1.54, 1.59, vBind.y) * smoothstep(1.8, 1.75, vBind.y);
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
diffuseColor.rgb = mix(vec3(grey), vec3(0.62, 0.64, 0.55), mix(0.35, 1.0, smoothed)) * vec3(0.96, 1.0, 0.88) * 0.92;
vec3 mirrored = vec3(abs(vBind.x), vBind.yz);
float ragged = (fbm(vBind * 60.0) - 0.5) * 0.7;
float seen = 1.0 - blank;
float ahead = step(0.04, vBind.z);
vec2 socket = (mirrored.xy - vec2(0.034, 1.682)) / vec2(0.031, 0.026);
float hollow = (1.0 - smoothstep(0.45, 1.35, length(socket) + ragged)) * ahead * mix(1.0, 0.92, stare) * seen;
float eyeball = (1.0 - smoothstep(0.0128, 0.0135, distance(mirrored, vec3(0.032, 1.686, 0.094)))) * seen;
float cheek = 1.0 - smoothstep(0.0, 1.0, length((mirrored - vec3(0.055, 1.632, 0.085)) / vec3(0.024, 0.032, 0.05)));
diffuseColor.rgb *= 1.0 - cheek * 0.72 * seen;
float dirt = smoothstep(0.42, 0.66, fbm(vBind * vec3(34.0, 22.0, 34.0)));
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.3, 0.26, 0.2), dirt * 0.6);
float veins = smoothstep(0.05, 0.0, abs(noise3(vBind * 95.0) - 0.5)) * smoothstep(0.45, 0.65, noise3(vBind * 23.0));
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.34, 0.46), veins * (0.7 + blank * 0.3));
float run = noise3(vec3(vBind.x * 260.0, vBind.y * 14.0, 2.0));
float weep = smoothstep(0.52, 0.7, run) * smoothstep(0.024, 0.012, abs(mirrored.x - 0.034)) * smoothstep(1.585, 1.665, vBind.y) * step(vBind.y, 1.685) * ahead * seen;
float gums = (1.0 - smoothstep(0.7, 1.5, length((vBind.xy - vec2(0.0, 1.609)) / vec2(0.026, 0.013)) + ragged * 0.6)) * step(0.06, vBind.z) * seen;
float slit = smoothstep(0.0075, 0.0045, abs(vBind.x + (noise3(vBind * 40.0) - 0.5) * 0.008)) * smoothstep(1.575, 1.59, vBind.y) * smoothstep(1.735, 1.715, vBind.y) * step(0.05, vBind.z) * blank;
float curve = vBind.y - 1.604 - mirrored.x * mirrored.x * 9.5;
float gape = smoothstep(0.0135, 0.0115, abs(curve)) * smoothstep(0.069, 0.064, mirrored.x) * step(0.0, vBind.z) * grin;
float tooth = smoothstep(0.5, 0.36, abs(fract(mirrored.x * 150.0 + 0.5) - 0.5)) * smoothstep(0.0112, 0.0092, abs(curve)) * smoothstep(0.0006, 0.0016, abs(curve - 0.001)) * gape;
float voids = clamp(max(max(hollow, weep * 0.92), max(max(eyeball * (1.0 - stare), gums * 0.9 * (1.0 - grin)), max(slit, gape * (1.0 - tooth)))), 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.56, 0.36) * (0.55 + 0.6 * noise3(vBind * 210.0)), tooth);
float white = eyeball * stare;
voids *= 1.0 - white;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.84, 0.74), white);
float dot0 = smoothstep(0.0042, 0.0034, length(mirrored.xy - vec2(0.032, 1.686))) * white;
diffuseColor.rgb *= 1.0 - dot0;
`

const light = `
float pupil = (1.0 - smoothstep(0.0014, 0.0032, length(mirrored.xy - vec2(0.032, 1.686)))) * step(0.07, vBind.z) * seen * (1.0 - stare);
totalEmissiveRadiance += vec3(1.0, 0.82, 0.5) * pupil * (0.5 + shine * 4.0) + vec3(0.5, 0.5, 0.4) * white * (1.0 - dot0) * (0.16 + shine * 0.3);
`

const swallow = 'outgoingLight = mix(outgoingLight, totalEmissiveRadiance, voids * 0.97);'

const egg = `
vec3 egg = (vBind - vec3(0.0, 1.665, 0.012)) / vec3(0.082, 0.128, 0.1);
float shell = sqrt(max(0.0, 1.0 - egg.x * egg.x - egg.y * egg.y));
float flattened = blank * smoothstep(0.03, 0.06, vBind.z) * smoothstep(1.55, 1.59, vBind.y);
vec3 shellNormal = normalize(vec3(egg.x / 0.082, egg.y / 0.128, max(shell, 0.12) / 0.1));
objectNormal = normalize(mix(objectNormal, (inverse(toBind) * vec4(shellNormal, 0.0)).xyz, flattened));
`

const warp = `
vec3 side = vec3(abs(vBind.x), vBind.yz);
float front = smoothstep(-0.02, 0.06, vBind.z);
float sunk = (1.0 - smoothstep(0.3, 1.25, length((side.xy - vec2(0.034, 1.682)) / vec2(0.032, 0.026)))) * step(0.04, vBind.z);
float chewed = 1.0 - smoothstep(0.0, 1.0, length((side - vec3(0.055, 1.628, 0.07)) / vec3(0.034, 0.045, 0.06)));
float lower = smoothstep(1.665, 1.585, vBind.y) * smoothstep(1.5, 1.565, vBind.y) * front;
float ball = step(distance(side, vec3(0.032, 1.686, 0.094)), 0.0138);
float corner = smoothstep(0.02, 0.06, side.x) * (1.0 - smoothstep(0.0, 1.0, abs(vBind.y - 1.615) / 0.04)) * front;
vec3 pull = vec3(-sign(vBind.x) * chewed * 0.013 * (1.0 - blank), -lower * 0.042 * jaw, (-sunk * 0.014 * (1.0 - stare) - chewed * 0.006) * (1.0 - blank));
pull.y += corner * grin * 0.012;
pull += (vec3(sign(vBind.x) * 0.032, 1.686, 0.09) - vBind) * -ball * stare * 0.95;
pull.z += (0.012 + 0.1 * shell - vBind.z) * flattened - ball * blank * 0.03;
float slide = smoothstep(-0.012, 0.03, vBind.x) * smoothstep(1.78, 1.67, vBind.y) * smoothstep(1.5, 1.57, vBind.y) * front;
pull += vec3(0.012, -0.05, -0.004) * slide * melt * (0.75 + 0.25 * sin(vBind.x * 90.0));
transformed += (inverse(toBind) * vec4(pull, 0.0)).xyz;
`

const cloth = `
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grey) * vec3(0.9, 0.92, 0.82), 0.72) * 0.34;
float stain = smoothstep(0.4, 0.62, fbm(vBind * vec3(7.0, 4.0, 7.0) + 3.7));
float drip = smoothstep(0.5, 0.8, noise3(vec3(vBind.x * 38.0, vBind.y * 3.0, vBind.z * 38.0)));
float mud = smoothstep(0.75, 0.05, vBind.y + fbm(vBind * 9.0) * 0.45 - 0.2);
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.34, 0.28, 0.2), clamp(stain * 0.75 + drip * 0.3, 0.0, 1.0));
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.052, 0.038, 0.024), mud * 0.85);
float fingers = smoothstep(0.5, 0.62, abs(vBind.x));
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.4, 0.32, 0.26), fingers);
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

function scarf() {
  const wrap = new THREE.Group()
  const material = woollen('#3a1512', '#0a0403', 26, 5)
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
  private readonly dials = { shine: { value: 0 }, jaw: { value: 0 }, stare: { value: 0 }, grin: { value: 0 }, blank: { value: 0 }, melt: { value: 0 } }
  private readonly rest = new Map<THREE.Object3D, THREE.Vector3>()
  private time = Math.random() * 90
  private shape: Shape = shapes.gaunt

  constructor(assets: Assets, variant: Variant = 'gaunt') {
    super(assets, 'pantemannen')
    this.root.updateMatrixWorld(true)
    this.root.traverse((mesh) => {
      if (!(mesh instanceof THREE.SkinnedMesh)) return
      const material = mesh.material as THREE.MeshStandardMaterial
      if (material.name === 'opacity') {
        mesh.visible = false
        return
      }
      toBind.multiplyMatrices(mesh.skeleton.bones[0].matrixWorld, mesh.skeleton.boneInverses[0])
      const bind = { value: toBind.clone() }
      if (material.name === 'head') patch(material, 'pantemannen-skin', { toBind: bind, ...this.dials }, warp, skin, light, swallow, egg)
      else patch(material, 'pantemannen-cloth', { toBind: bind }, '', cloth)
      material.needsUpdate = true
    })
    this.bone('Neck').attach(scarf())
    this.become(variant)
  }

  become(variant: Variant) {
    const shape = shapes[variant]
    this.shape = shape
    for (const dial of ['jaw', 'stare', 'grin', 'blank', 'melt'] as const) this.dials[dial].value = shape[dial]
    this.stretch('Head', shape.neck)
    for (const side of ['L', 'R']) {
      this.stretch(`${side}_Forearm`, shape.arm)
      this.stretch(`${side}_Hand`, shape.arm * 1.04)
      for (const finger of [0, 1, 2, 3, 4]) {
        for (const joint of [1, 2]) this.stretch(`${side}_Finger${finger}${joint}`, shape.finger)
      }
    }
    this.bone('Head').scale.setScalar(shape.head)
    this.root.scale.set(shape.width, shape.height, shape.width)
  }

  override update(dt: number, speed = 0) {
    super.update(dt, speed)
    this.time += dt
    const { roll, nod } = twitch(this.time * this.shape.nerves)
    this.tilt(this.bone('Spine1'), this.shape.stoop)
    this.tilt(this.bone('Neck'), 0.14 - this.shape.stoop * 0.5)
    this.tilt(this.bone('Head'), nod - 0.1 - this.shape.stoop * 0.4)
    this.tilt(this.bone('Head'), roll + this.shape.cock, forward)
    if (this.shape.twist) this.tilt(this.bone('Head'), this.shape.twist, upward)
  }

  glint(amount: number) {
    this.dials.shine.value = amount
  }

  private stretch(name: string, amount: number) {
    const bone = this.bone(name)
    const rest = this.rest.get(bone) ?? bone.position.clone()
    this.rest.set(bone, rest)
    bone.position.copy(rest).multiplyScalar(amount)
  }
}
