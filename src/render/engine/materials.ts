import * as THREE from 'three'
import { createRng } from '../../../shared/common/rng.ts'
import type { Assets, SurfaceName } from './assets.ts'
import { createNoiseVolumes, sampledNoise } from './noise.ts'
import { createCanvas, createTilingTexture } from './canvas.ts'

export const FINISHES = {
  tile: 2.4, concreteFloor: 3, carpet: 2, redCarpet: 2, oakFloor: 1.6, plaster: 2.2, concrete: 2.6, oak: 1.6, brick: 1.8, ceilingTile: 1.2, ceilingConcrete: 3,
  frame: 1, steel: 1, skirting: 1, step: 2, kitchenTile: 1.2, glass: 1, frosted: 1, snow: 4, stair: 2.4,
  terrazzo: 2.6, blackCeiling: 3, redBrick: 1.8, darkOak: 1.6, amber: 1, mullion: 1, facade: 1.2,
  paleOak: 1.6, paintedSteel: 1, laminate: 1, slats: 1.2, linoleum: 3, blueCarpet: 2, greenCarpet: 2, whitePlaster: 2.2, greenPlaster: 2.2, ochrePlaster: 2.2,
} as const
export type Finish = keyof typeof FINISHES

const noiseVolumes = createNoiseVolumes()
const DRY = 0.35
export const decay = { value: 0 }

function weather(material: THREE.MeshStandardMaterial, amount: number, wet = 0) {
  const wear = { value: new THREE.Vector2(amount, wet) }
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, noiseVolumes, { decay, wear })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 place = vec4(position, 1.0);\n#ifdef USE_BATCHING\nplace = batchingMatrix * place;\n#endif\nvPlace = (modelMatrix * place).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPlace;\nuniform float decay;\nuniform vec2 wear;\n${sampledNoise}`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float blotch = noise3(vPlace * vec3(0.55, 0.9, 0.55)) * 0.6 + noise3(vPlace * vec3(2.3, 1.1, 2.3) + 9.0) * 0.4;
        float level = mod(vPlace.y + 0.02, 4.0);
        float edge = smoothstep(0.55, 0.0, level) * smoothstep(-0.01, 0.06, level) * 0.6 + smoothstep(2.5, 3.2, level) * 0.35;
        bool isWall = level >= 0.07;
        float streak = isWall ? smoothstep(0.62, 0.86, noise3(vec3(vPlace.x * 3.1, vPlace.y * 0.22, vPlace.z * 3.1))) * 0.6 : 0.0;
        float grime = clamp(smoothstep(0.42, 0.78, blotch) * 0.7 + edge + streak, 0.0, 1.0) * wear.x;
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.4, 0.36, 0.28), grime);
        float corner = smoothstep(2.2, 3.2, level) + smoothstep(0.7, 0.05, level) * 0.7 * step(0.07, level);
        float damp = noise3(vPlace * vec3(0.17, 0.3, 0.17) + 40.0) * 0.72 + corner * 0.2 + decay * 0.16;
        if (damp > ${DRY}) {
          float bloom = fbm(vPlace * 2.1 + 17.0) * 0.55 + fbm(vPlace * 23.0 + 5.0) * 0.45;
          float rot = smoothstep(0.5, 0.74, damp) * smoothstep(0.4, 0.72, bloom);
          float ring = smoothstep(0.03, 0.0, abs(damp + bloom * 0.22 - 0.6)) * smoothstep(0.35, 0.6, bloom);
          float seep = isWall && damp > 0.46 ? smoothstep(0.46, 0.66, damp) * smoothstep(0.55, 0.85, noise3(vec3(vPlace.x * 7.0, vPlace.y * 0.35, vPlace.z * 7.0) + 3.0)) : 0.0;
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.5, 0.34), clamp(seep * 0.7 + ring * 0.55, 0.0, 1.0) * min(1.0, wear.x * 1.1));
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.3, 0.29, 0.24), rot * min(1.0, wear.x * 1.1));
        }
        float flesh = 0.0;
        float pool = 0.0;
        if (decay > 0.0) {
          float reach = decay * 0.62 - noise3(vPlace * vec3(0.21, 0.27, 0.21) + 71.0) * 0.55 + corner * 0.1;
          float growth = smoothstep(0.0, 0.16, reach);
          vec3 path = vPlace + (vec3(noise3(vPlace * 1.9), noise3(vPlace * 1.9 + 31.0), noise3(vPlace * 1.9 + 57.0)) - 0.5) * 0.9;
          float root = smoothstep(0.045, 0.0, abs(noise3(path * 0.9 + 12.0) - 0.5)) + smoothstep(0.03, 0.0, abs(noise3(path * 2.3 + 3.0) - 0.5)) * 0.7;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.022, 0.016, 0.013), clamp(root * growth, 0.0, 1.0) * min(1.0, wear.x * 1.25));
          flesh = smoothstep(0.3, 0.42, reach) * min(1.0, wear.x * 1.2);
          vec3 skin = vec3(0.34, 0.15, 0.115) * (0.65 + 0.7 * fbm(vPlace * 9.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, skin, flesh * (0.55 + 0.35 * noise3(vPlace * 3.7)));
        }
        diffuseColor.rgb *= 0.9 + 0.2 * fbm(vPlace * 6.3);
        if (decay > 0.0 && !isWall) {
          float depth = noise3(vPlace * vec3(0.37, 0.0, 0.37) + 83.0) * 0.8 + noise3(vPlace * vec3(1.7, 0.0, 1.7) + 21.0) * 0.2 - 0.84 + decay * 0.27;
          pool = smoothstep(0.0, 0.012, depth);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.085, 0.012, 0.009), vec3(0.012, 0.004, 0.004), smoothstep(0.0, 0.05, depth)), pool * 0.96);
        }`,
      )
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, smoothstep(0.52, 0.74, blotch) * wear.y);\nroughnessFactor = mix(roughnessFactor, 0.3, flesh);\nroughnessFactor = mix(roughnessFactor, 0.04, pool);`)
      .replace('#include <normal_fragment_maps>', `vec3 flatNormal = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(normal, flatNormal, pool));`)
  }
  material.customProgramCacheKey = () => 'weather'
  return material
}

function tiles(size: number, count: number, base: string, joint: string, speckle: number) {
  const { canvas, context } = createCanvas(size, size)
  context.fillStyle = base
  context.fillRect(0, 0, size, size)
  const random = createRng(7)
  for (let i = 0; i < speckle; i++) {
    context.fillStyle = `rgba(20,20,18,${random() * 0.35})`
    context.fillRect(random() * size, random() * size, 1 + random() * 2, 1 + random() * 2)
  }
  context.strokeStyle = joint
  context.lineWidth = size / 110
  for (let i = 0; i <= count; i++) {
    const at = (i / count) * size
    context.beginPath()
    context.moveTo(at, 0)
    context.lineTo(at, size)
    context.moveTo(0, at)
    context.lineTo(size, at)
    context.stroke()
  }
  return createTilingTexture(canvas)
}

function painted(size: number, draw: (context: CanvasRenderingContext2D, random: () => number) => void, color = true) {
  const { canvas, context } = createCanvas(size, size)
  draw(context, createRng(23))
  const map = createTilingTexture(canvas)
  if (!color) map.colorSpace = THREE.NoColorSpace
  return map
}

const terrazzo = () =>
  painted(1024, (context, random) => {
    context.fillStyle = '#c2bdb1'
    context.fillRect(0, 0, 1024, 1024)
    const chips = ['#8e8a80', '#a8a297', '#dedace', '#6d6a63', '#b59c82', '#d2ccc0']
    for (let i = 0; i < 15000; i++) {
      context.fillStyle = chips[Math.floor(random() * chips.length)]
      context.globalAlpha = 0.25 + random() * 0.55
      const [x, y, size] = [random() * 1024, random() * 1024, 0.7 + random() * random() * 3.4]
      context.beginPath()
      context.ellipse(x, y, size, size * (0.5 + random() * 0.5), random() * 3, 0, 7)
      context.fill()
    }
  })

function brickPaint(relief: boolean, tone: number, shade: number) {
  if (relief) return `hsl(0 0% ${70 + shade * 25}%)`
  if (tone < 0.12) return `hsl(8 30% ${16 + shade * 8}%)`
  return `hsl(${9 + tone * 9} ${50 + shade * 14}% ${29 + shade * 13}%)`
}

function speckle(context: CanvasRenderingContext2D, random: () => number, size: number) {
  for (let i = 0; i < 9000; i++) {
    context.fillStyle = random() > 0.55 ? 'rgba(20,8,5,0.3)' : 'rgba(226,150,112,0.16)'
    context.fillRect(random() * size, random() * size, 1 + random() * 5, 1 + random() * 2)
  }
}

function bricks(relief: boolean) {
  const [rows, columns, size] = [28, 6, 1024]
  const [high, wide] = [size / rows, size / columns]
  return painted(size, (context, random) => {
    context.fillStyle = relief ? '#000' : '#2a211d'
    context.fillRect(0, 0, size, size)
    for (let row = 0; row < rows; row++) {
      const shift = [0, 0.5, 0.25, 0.75][row % 4]
      for (let column = -1; column < columns; column++) {
        context.fillStyle = brickPaint(relief, random(), random())
        for (const wrap of [0, size]) context.fillRect((column + shift) * wide + 3 + (column < 0 ? wrap : 0), row * high + 4, wide - 6, high - 7)
      }
    }
    if (!relief) speckle(context, random, size)
  }, !relief)
}

const ribs = () =>
  painted(256, (context) => {
    for (let rib = 0; rib < 8; rib++) {
      const shade = context.createLinearGradient(rib * 32, 0, rib * 32 + 32, 0)
      shade.addColorStop(0, '#000')
      shade.addColorStop(0.25, '#fff')
      shade.addColorStop(0.7, '#fff')
      shade.addColorStop(1, '#000')
      context.fillStyle = shade
      context.fillRect(rib * 32, 0, 32, 256)
    }
  }, false)

const slats = () =>
  painted(512, (context, random) => {
    context.fillStyle = '#0b0907'
    context.fillRect(0, 0, 512, 512)
    for (let slat = 0; slat < 12; slat++) {
      const y = (slat * 512) / 12
      context.fillStyle = `hsl(${28 + random() * 5} 38% ${40 + random() * 10}%)`
      context.fillRect(0, y, 512, 30)
      for (let line = 0; line < 26; line++) {
        context.fillStyle = `rgba(40,22,10,${random() * 0.22})`
        context.fillRect(0, y + random() * 29, 512, 1)
      }
    }
  })

export type Materials = Record<Finish, THREE.MeshStandardMaterial>

export const plain = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })

export function createSurface(assets: Assets, name: SurfaceName, color: number, grime: number, wet = 0) {
  const { map, normalMap, armMap } = assets.surfaces[name]
  return weather(new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: armMap, color }), grime, wet)
}

export function createMaterials(assets: Assets): Materials {
  const surface = (name: SurfaceName, color: number, grime: number, wet?: number) => createSurface(assets, name, color, grime, wet)
  const { concrete_floor_02: slab, brushed_concrete: cast } = assets.surfaces
  const relief = ribs()
  const kitchen = tiles(256, 8, '#c9ccc6', '#6d6a60', 200)
  return {
    tile: surface('large_grey_tiles', 0xb8b6ae, 0.75, 0.85),
    concreteFloor: surface('concrete_floor_02', 0xa09c94, 0.6, 0.6),
    carpet: surface('dirty_carpet', 0x7d828c, 0.6),
    redCarpet: surface('dirty_carpet', 0x8c4238, 0.6),
    oakFloor: surface('oak_veneer_01', 0x9c8468, 0.7, 0.3),
    plaster: surface('grey_plaster', 0xdedcd4, 0.8),
    concrete: surface('brushed_concrete', 0xb9b7b0, 0.7),
    oak: surface('oak_veneer_01', 0xa98a63, 0.55),
    brick: surface('brick_wall_006', 0x9a8f86, 0.6),
    ceilingTile: weather(new THREE.MeshStandardMaterial({ map: tiles(256, 2, '#b9b7ad', '#55534b', 1500), roughness: 1 }), 0.8),
    ceilingConcrete: surface('brushed_concrete', 0x8f8d87, 0.7),
    stair: surface('concrete_floor_02', 0xb2aea6, 0.5),
    frame: plain(0x23262a, 0.45, 0.6),
    steel: plain(0x9ea3a6, 0.32, 0.9),
    skirting: plain(0x2b2a28, 0.7),
    step: plain(0x1a1a1a, 0.9),
    kitchenTile: weather(new THREE.MeshStandardMaterial({ map: kitchen, bumpMap: kitchen, bumpScale: 0.6, roughness: 0.25 }), 0.7),
    glass: new THREE.MeshStandardMaterial({ color: 0x9fb4b2, roughness: 0.2, metalness: 0, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, envMapIntensity: 3 }),
    frosted: new THREE.MeshStandardMaterial({ color: 0xcfd8d8, roughness: 0.7, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
    snow: surface('snow_02', 0xaab8cc, 0),
    terrazzo: weather(new THREE.MeshStandardMaterial({ map: terrazzo(), roughnessMap: slab.armMap, normalMap: slab.normalMap, normalScale: new THREE.Vector2(0.25, 0.25), color: 0xb9b4aa, roughness: 0.62 }), 0.62, 0.9),
    blackCeiling: new THREE.MeshStandardMaterial({ map: cast.map, normalMap: cast.normalMap, color: 0x16171a, roughness: 0.95 }),
    redBrick: weather(new THREE.MeshStandardMaterial({ map: bricks(false), bumpMap: bricks(true), bumpScale: 2.2, roughness: 0.88 }), 0.5),
    darkOak: surface('oak_veneer_01', 0x4a3623, 0.5),
    amber: new THREE.MeshStandardMaterial({ color: 0x1a0f06, emissive: 0xff8a1e, emissiveIntensity: 1, roughness: 0.6 }),
    mullion: plain(0xa9adae, 0.42, 0.55),
    paleOak: surface('oak_veneer_01', 0xd6bb90, 0.55),
    paintedSteel: plain(0x47565c, 0.55, 0.3),
    laminate: plain(0xc9cac4, 0.4),
    slats: weather(new THREE.MeshStandardMaterial({ map: slats(), roughness: 0.75 }), 0.55),
    linoleum: surface('concrete_floor_02', 0x4d565e, 0.6, 0.6),
    blueCarpet: surface('dirty_carpet', 0x3f6390, 0.6),
    greenCarpet: surface('dirty_carpet', 0x55794f, 0.6),
    whitePlaster: surface('grey_plaster', 0xf4f3ee, 0.55),
    greenPlaster: surface('grey_plaster', 0x8fae97, 0.55),
    ochrePlaster: surface('grey_plaster', 0xd9a550, 0.55),
    facade: new THREE.MeshStandardMaterial({ color: 0x0f1012, bumpMap: relief, bumpScale: 6, roughness: 0.5, metalness: 0.5 }),
  }
}
