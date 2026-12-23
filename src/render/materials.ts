import * as THREE from 'three'
import type { Assets, SurfaceName } from './assets.ts'
import { noise } from './noise.ts'

export const FINISHES = {
  tile: 2.4, concreteFloor: 3, carpet: 2, redCarpet: 2, oakFloor: 1.6, plaster: 2.2, concrete: 2.6, oak: 1.6, brick: 1.8, ceilingTile: 1.2, ceilingConcrete: 3,
  frame: 1, steel: 1, skirting: 1, step: 2, kitchenTile: 1.2, glass: 1, frosted: 1, snow: 4, stair: 2.4,
} as const
export type Finish = keyof typeof FINISHES

export function weather(material: THREE.MeshStandardMaterial, amount: number, wet = 0) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPlace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPlace = (modelMatrix * vec4(position, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPlace;\n${noise}`)
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float blotch = noise3(vPlace * vec3(0.55, 0.9, 0.55)) * 0.6 + noise3(vPlace * vec3(2.3, 1.1, 2.3) + 9.0) * 0.4;
        float level = mod(vPlace.y + 0.02, 4.0);
        float edge = smoothstep(0.55, 0.0, level) * smoothstep(-0.01, 0.06, level) * 0.6 + smoothstep(2.5, 3.2, level) * 0.35;
        float streak = smoothstep(0.62, 0.86, noise3(vec3(vPlace.x * 3.1, vPlace.y * 0.22, vPlace.z * 3.1))) * 0.6;
        float grime = clamp(smoothstep(0.42, 0.78, blotch) * 0.7 + edge + streak * step(0.07, level), 0.0, 1.0) * ${amount.toFixed(2)};
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.4, 0.36, 0.28), grime);`,
      )
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, smoothstep(0.52, 0.74, blotch) * ${wet.toFixed(2)});`)
  }
  material.customProgramCacheKey = () => `weather-${amount}-${wet}`
  return material
}

function tiles(size: number, count: number, base: string, joint: string, speckle: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')!
  context.fillStyle = base
  context.fillRect(0, 0, size, size)
  let state = 7
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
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
  const map = new THREE.CanvasTexture(canvas)
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  return map
}

export type Materials = Record<Finish, THREE.MeshStandardMaterial>

export function createMaterials(assets: Assets): Materials {
  const surface = (name: SurfaceName, color: number, grime: number, wet = 0, normal = 1) => {
    const { map, normalMap, armMap } = assets.surfaces[name]
    return weather(new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: armMap, color, normalScale: new THREE.Vector2(normal, normal) }), grime, wet)
  }
  const plain = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
  const kitchen = tiles(256, 8, '#c9ccc6', '#6d6a60', 200)
  return {
    tile: surface('large_grey_tiles', 0xb8b6ae, 0.75, 0.85),
    concreteFloor: surface('concrete_floor_02', 0xa09c94, 0.6, 0.6),
    carpet: surface('dirty_carpet', 0x7d828c, 0.6),
    redCarpet: surface('dirty_carpet', 0x8c4238, 0.6),
    oakFloor: surface('oak_veneer_01', 0x9c8468, 0.7, 0.3),
    plaster: surface('grey_plaster', 0xd9d5c8, 0.75),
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
    glass: new THREE.MeshStandardMaterial({ color: 0x9fb4b2, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 3 }),
    frosted: new THREE.MeshStandardMaterial({ color: 0xcfd8d8, roughness: 0.7, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }),
    snow: surface('snow_02', 0xaab8cc, 0),
  }
}
