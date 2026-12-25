import * as THREE from 'three'
import { createRng } from '../../../../shared/common/rng.ts'
import type { Assets } from '../../engine/assets.ts'
import { createBookSpines } from './books.ts'
import { canvasOf, textureOf } from '../../engine/canvas.ts'

export type Paint = 'oak' | 'laminate' | 'white' | 'dark' | 'steel' | 'enamel' | 'fabric' | 'plaid' | 'bedding' | 'dead' | 'counter' | 'ebony' | 'glow' | 'books' | 'bottleGreen' | 'rust' | 'tarpaulin' | 'hazard' | 'cement'

function vents(count: number) {
  const { canvas, context } = canvasOf(128, 256)
  context.fillStyle = '#6f7f86'
  context.fillRect(0, 0, 128, 256)
  const random = createRng(11)
  for (let i = 0; i < 500; i++) {
    context.fillStyle = `rgba(${random() > 0.5 ? '30,24,18' : '150,160,165'},${random() * 0.14})`
    context.fillRect(random() * 128, random() * 256, 1 + random() * 14, 1 + random() * 2)
  }
  context.fillStyle = '#14181a'
  for (let i = 0; i < count; i++) for (const top of [24, 206]) context.fillRect(34, top + i * 6, 60, 2.4)
  context.strokeStyle = 'rgba(10,12,13,0.85)'
  context.lineWidth = 2
  context.strokeRect(3, 3, 122, 250)
  context.fillStyle = '#c3c8c9'
  context.fillRect(106, 122, 8, 18)
  return textureOf(canvas)
}

export function createPaints(assets: Assets): Record<Paint, THREE.Material> {
  const { map, normalMap, armMap } = assets.surfaces.oak_veneer_01
  const carpet = assets.surfaces.dirty_carpet
  const plain = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
  const cloth = (color: number) => new THREE.MeshStandardMaterial({ map: carpet.map, normalMap: carpet.normalMap, color, roughness: 1 })
  return {
    oak: new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap: armMap, color: 0xc0a078 }),
    laminate: plain(0xb4b1a6, 0.42),
    white: plain(0xd4d5d0, 0.22),
    dark: plain(0x17191b, 0.42),
    steel: plain(0x8d9295, 0.34, 0.9),
    enamel: new THREE.MeshStandardMaterial({ map: vents(5), roughness: 0.5, metalness: 0.35 }),
    fabric: cloth(0x2a2b2e),
    plaid: cloth(0x7a7258),
    bedding: cloth(0xb5a68a),
    dead: plain(0x050607, 0.12),
    counter: plain(0x3a3d3e, 0.3, 0.2),
    bottleGreen: plain(0x1d3b2a, 0.45, 0.1),
    rust: plain(0x5a3321, 0.85, 0.3),
    tarpaulin: plain(0x6e7276, 0.75),
    hazard: plain(0xb08a12, 0.7),
    cement: plain(0x77756f, 0.95),
    ebony: plain(0x0f0f10, 0.5),
    books: new THREE.MeshStandardMaterial({ map: createBookSpines(), roughness: 0.85, alphaTest: 0.5 }),
    glow: new THREE.MeshStandardMaterial({ color: 0x111111, emissive: 0xe9f0dc, emissiveIntensity: 0.55 }),
  }
}
