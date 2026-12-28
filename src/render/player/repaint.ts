import * as THREE from 'three'
import type { Look } from '../../../shared/player/look.ts'
import { createCanvas } from '../engine/canvas.ts'
import { getCostume } from './costumes.ts'
import { measureHeights } from './heights.ts'

type Rgb = [number, number, number]
export type Box = [left: number, top: number, right: number, bottom: number]
const CLOTHS = ['skin', 'hair', 'jacket', 'trousers'] as const
type Cloth = (typeof CLOTHS)[number]
type Share = [cloth: Cloth | null, weight: number]
type Sort = (u: number, v: number, color: Rgb) => Share
type Cut = { skin: Box[]; trousers: Box[]; kept: Box[]; shirt: Box[]; neck: Box[]; isStriped: boolean; sortHead: Sort }
type Dye = { cloths: Uint8Array; weights: Uint8Array; averages: Rgb[] }

const PALETTE: Record<Cloth, number[]> = {
  skin: [0xe8bf9f, 0xd9a47e, 0xc08a62, 0x8a5a3c, 0x5a3a28],
  hair: [0x14110f, 0x2f1f16, 0x56392a, 0x7a3520, 0xc09a5c, 0x8e8a85, 0x2f5f8a, 0xb0607e, 0xd8ceb4],
  jacket: [0x7a1f22, 0x1f2c4a, 0x2f4a33, 0xb5862c, 0x6c6e70, 0x1e1e20, 0xb0677a, 0xa5502a, 0xd4d2cc, 0x8eb0d2, 0x4e3570, 0x2a6e6c],
  trousers: [0x222226, 0x3d5a78, 0x26344a, 0x8a7a5a, 0x5d5f63, 0x4a3828, 0xc4ae86, 0x4c5232, 0xd2cfc6],
}
const BRIGHTEST = 1.9
const BRIGHTEST_SKIN = 1.25
const UNPAINTED = 0.08

const { smoothstep } = THREE.MathUtils
const luminance = ([red, green, blue]: Rgb) => (red * 0.3 + green * 0.59 + blue * 0.11) / 255
const saturation = (color: Rgb) => 1 - Math.min(...color) / Math.max(1, ...color)
const channels = (hex: number): Rgb => [hex >> 16, (hex >> 8) & 255, hex & 255]
const isInside = (boxes: Box[], u: number, v: number) => boxes.some(([left, top, right, bottom]) => u >= left && u <= right && v >= top && v <= bottom)
const isInOval = (u: number, v: number, x: number, y: number, width: number, height: number) => Math.hypot((u - x) / width, (v - y) / height) < 1

const EYE_AND_MOUTH: Box[] = [[0, 0.6, 0.16, 1], [0, 0.64, 0.28, 1], [0, 0.8, 0.35, 1]]

const sortDarkHead: Sort = (u, v, color) => {
  if (isInside(EYE_AND_MOUTH, u, v)) return [null, 0]
  const hair = v > 0.6 || isInOval(u, v, 0.5, 0.37, 0.17, 0.2) ? 0 : 1 - smoothstep(luminance(color), 0.16, 0.3)
  return hair > 0.5 ? ['hair', hair] : ['skin', 1 - hair]
}

const sortBlondeHead: Sort = (u, v) => {
  if (isInside(EYE_AND_MOUTH, u, v)) return [null, 0]
  const isHair = (v < 0.32 && !isInOval(u, v, 0.5, 0.34, 0.19, 0.22)) || (u > 0.48 && v > Math.max(0.62, 1.32 - 0.9 * u))
  return [isHair ? 'hair' : 'skin', 1]
}

export const CAP: Box[] = [[0, 0, 0.3, 0.28], [0.67, 0, 1, 0.28], [0.45, 0.7, 1, 1]]
const sortCappedHead: Sort = (u, v, color) => (isInside(CAP, u, v) ? [null, 0] : sortDarkHead(u, v, color))

const cuts: Cut[] = [
  { skin: [[0, 0.83, 0.25, 1], [0.76, 0.83, 1, 1]], trousers: [[0, 0, 0.3, 0.43], [0.7, 0, 1, 0.43]], kept: [[0.25, 0.83, 0.36, 1], [0.25, 0.92, 0.4, 1], [0.64, 0.83, 0.75, 1], [0.6, 0.92, 0.75, 1]], shirt: [], neck: [], isStriped: true, sortHead: sortDarkHead },
  { skin: [[0, 0, 0.1, 0.27], [0.9, 0, 1, 0.27], [0, 0.28, 0.22, 0.5], [0.8, 0.28, 1, 0.5]], trousers: [[0, 0.56, 0.31, 1], [0.68, 0.56, 1, 1]], kept: [[0.1, 0, 0.33, 0.27], [0.67, 0, 0.9, 0.27]], shirt: [], neck: [[0.44, 0.42, 0.56, 0.58]], isStriped: false, sortHead: sortBlondeHead },
  { skin: [[0, 0.83, 0.24, 1], [0.76, 0.83, 1, 1]], trousers: [[0, 0, 0.3, 0.43], [0.7, 0, 1, 0.43]], kept: [[0.22, 0.7, 0.33, 1], [0.67, 0.7, 0.78, 1]], shirt: [], neck: [], isStriped: true, sortHead: sortCappedHead },
  { skin: [[0, 0, 0.15, 0.27], [0.82, 0, 1, 0.27], [0.13, 0.14, 0.3, 0.28], [0.68, 0.14, 0.82, 0.28]], trousers: [[0, 0.55, 0.3, 1], [0.7, 0.55, 1, 1]], kept: [[0.17, 0, 0.33, 0.15], [0.67, 0, 0.8, 0.15]], shirt: [[0.4, 0.38, 0.58, 0.72], [0.28, 0.74, 0.73, 0.95]], neck: [], isStriped: false, sortHead: sortDarkHead },
]

const sortBody = ({ skin, trousers, kept, shirt, neck, isStriped }: Cut): Sort => (u, v, color) => {
  if (isInside(skin, u, v) || (isInside(neck, u, v) && color[1] > color[2])) return ['skin', 1]
  if (isInside(kept, u, v) || (isInside(shirt, u, v) && color[2] > color[0])) return [null, 0]
  if (isInside(trousers, u, v)) return ['trousers', 1]
  return ['jacket', isStriped ? smoothstep(saturation(color), 0.15, 0.35) : 1]
}

const sortStrands: Sort = () => ['hair', 1]

function readPixels(image: CanvasImageSource & { width: number; height: number }) {
  const { context } = createCanvas(image.width, image.height, { willReadFrequently: true })
  context.drawImage(image, 0, 0)
  return context.getImageData(0, 0, image.width, image.height)
}

function dye({ data, width, height }: ImageData, sort: Sort): Dye {
  const cloths = new Uint8Array(width * height)
  const weights = new Uint8Array(width * height)
  const sums = Array.from(CLOTHS, () => [0, 0, 0, 0])
  const color: Rgb = [0, 0, 0]
  for (let i = 0; i < cloths.length; i++) {
    for (let j = 0; j < 3; j++) color[j] = data[i * 4 + j]
    const [cloth, weight] = sort((i % width) / width, Math.floor(i / width) / height, color)
    if (!cloth) continue
    cloths[i] = CLOTHS.indexOf(cloth)
    weights[i] = weight * 255
    if (data[i * 4 + 3] < 128 || luminance(color) <= UNPAINTED) continue
    const sum = sums[cloths[i]]
    for (let j = 0; j < 3; j++) sum[j] += color[j] * weight
    sum[3] += weight
  }
  return { cloths, weights, averages: sums.map(([red, green, blue, weight]) => [red, green, blue].map((value) => value / Math.max(1, weight)) as Rgb) }
}

function getPaint(cloth: Cloth, look: Look) {
  const paint = cloth === 'jacket' || cloth === 'trousers' ? getCostume(look)[cloth] : undefined
  return paint === 'skin' ? PALETTE.skin[look.skin] : (paint ?? PALETTE[cloth][look[cloth]])
}

function chooseTargets(look: Look, heights: Float32Array | null): (cloth: number, i: number) => Rgb {
  const targets = CLOTHS.map((cloth) => channels(getPaint(cloth, look)))
  const { band } = getCostume(look)
  if (!band || !heights) return (cloth) => targets[cloth]
  const banded = CLOTHS.indexOf(band.cloth)
  const stripe = channels(band.color)
  return (cloth, i) => (cloth === banded && heights[i] >= band.from && heights[i] <= band.to ? stripe : targets[cloth])
}

function repaint({ data }: ImageData, { cloths, weights, averages }: Dye, look: Look, heights: Float32Array | null) {
  const targetOf = chooseTargets(look, heights)
  const lights = averages.map(luminance)
  const skin = CLOTHS.indexOf('skin')
  const color: Rgb = [0, 0, 0]
  for (let i = 0; i < cloths.length; i++) {
    const weight = weights[i] / 255
    if (weight === 0) continue
    const cloth = cloths[i]
    const target = targetOf(cloth, i)
    for (let j = 0; j < 3; j++) color[j] = data[i * 4 + j]
    const light = data[i * 4 + 3] > 127 ? Math.min(BRIGHTEST, luminance(color) / lights[cloth]) : 1
    for (let j = 0; j < 3; j++) {
      const share = cloth === skin ? Math.min(BRIGHTEST_SKIN, color[j] / Math.max(1, averages[cloth][j])) : light
      data[i * 4 + j] = color[j] * (1 - weight) + target[j] * share * weight
    }
  }
}

const dyes = new Map<string, Dye>()

function getDye(figure: number, name: string, pixels: ImageData) {
  const key = `${figure}/${name}`
  const cut = cuts[figure]
  const sorts: Record<string, Sort> = { body: sortBody(cut), head: cut.sortHead, opacity: sortStrands }
  const known = dyes.get(key) ?? dye(pixels, sorts[name])
  dyes.set(key, known)
  return known
}

export const clothColor = getPaint

const heightMaps = new Map<string, Float32Array>()

function getHeights(root: THREE.Object3D, figure: number, material: THREE.Material, { width, height }: ImageData) {
  const key = `${figure}/${material.name}`
  let heights = heightMaps.get(key)
  if (heights) return heights
  let mesh: THREE.SkinnedMesh | null = null
  root.traverse((object) => {
    if (object instanceof THREE.SkinnedMesh && object.material === material) mesh = object
  })
  heights = mesh ? measureHeights(mesh, width, height) : new Float32Array(width * height).fill(-1)
  heightMaps.set(key, heights)
  return heights
}

export function repaintFigure(root: THREE.Object3D, materials: THREE.MeshStandardMaterial[], look: Look) {
  const hasBand = getCostume(look).band !== undefined
  return materials.flatMap((material) => {
    const { map, name } = material
    if (!map) return []
    const pixels = readPixels(map.image as HTMLCanvasElement)
    repaint(pixels, getDye(look.figure, name, pixels), look, hasBand && name === 'body' ? getHeights(root, look.figure, material, pixels) : null)
    const texture = new THREE.DataTexture(pixels.data, pixels.width, pixels.height)
    texture.colorSpace = map.colorSpace
    texture.wrapS = map.wrapS
    texture.wrapT = map.wrapT
    texture.anisotropy = map.anisotropy
    texture.magFilter = THREE.LinearFilter
    texture.minFilter = THREE.LinearMipmapLinearFilter
    texture.generateMipmaps = texture.needsUpdate = true
    material.map = texture
    return [texture]
  })
}
