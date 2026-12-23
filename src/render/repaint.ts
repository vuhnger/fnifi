import * as THREE from 'three'
import type { Look } from '../../shared/look.ts'
import { canvasOf } from './canvas.ts'

type Rgb = [number, number, number]
export type Box = [left: number, top: number, right: number, bottom: number]
type Cloth = 'skin' | 'hair' | 'jacket' | 'trousers'
type Share = [cloth: Cloth | null, weight: number]
type Sort = (u: number, v: number, color: Rgb) => Share
type Cut = { skin: Box[]; trousers: Box[]; kept: Box[]; shirt: Box[]; neck: Box[]; isStriped: boolean; sortHead: Sort }

const PALETTE: Record<Cloth, number[]> = {
  skin: [0xe8bf9f, 0xd9a47e, 0xc08a62, 0x8a5a3c, 0x5a3a28],
  hair: [0x14110f, 0x2f1f16, 0x56392a, 0x7a3520, 0xc09a5c, 0x8e8a85, 0x2f5f8a],
  jacket: [0x7a1f22, 0x1f2c4a, 0x2f4a33, 0xb5862c, 0x6c6e70, 0x1e1e20, 0xb0677a, 0xa5502a],
  trousers: [0x222226, 0x3d5a78, 0x26344a, 0x8a7a5a, 0x5d5f63, 0x4a3828],
}
const BRIGHTEST = 1.9
const BRIGHTEST_SKIN = 1.25
const UNPAINTED = 0.08

const { smoothstep } = THREE.MathUtils
const luminance = ([red, green, blue]: Rgb) => (red * 0.3 + green * 0.59 + blue * 0.11) / 255
const saturation = (color: Rgb) => 1 - Math.min(...color) / Math.max(1, ...color)
const channels = (hex: number): Rgb => [hex >> 16, (hex >> 8) & 255, hex & 255]
const isIn = (boxes: Box[], u: number, v: number) => boxes.some(([left, top, right, bottom]) => u >= left && u <= right && v >= top && v <= bottom)
const isInOval = (u: number, v: number, x: number, y: number, width: number, height: number) => Math.hypot((u - x) / width, (v - y) / height) < 1

const EYE_AND_MOUTH: Box[] = [[0, 0.6, 0.16, 1], [0, 0.64, 0.28, 1], [0, 0.8, 0.35, 1]]

const sortDarkHead: Sort = (u, v, color) => {
  if (isIn(EYE_AND_MOUTH, u, v)) return [null, 0]
  const hair = v > 0.6 || isInOval(u, v, 0.5, 0.37, 0.17, 0.2) ? 0 : 1 - smoothstep(luminance(color), 0.16, 0.3)
  return hair > 0.5 ? ['hair', hair] : ['skin', 1 - hair]
}

const sortBlondeHead: Sort = (u, v) => {
  if (isIn(EYE_AND_MOUTH, u, v)) return [null, 0]
  const isHair = (v < 0.32 && !isInOval(u, v, 0.5, 0.34, 0.19, 0.22)) || (u > 0.48 && v > Math.max(0.62, 1.32 - 0.9 * u))
  return [isHair ? 'hair' : 'skin', 1]
}

export const CAP: Box[] = [[0, 0, 0.3, 0.28], [0.67, 0, 1, 0.28], [0.45, 0.7, 1, 1]]
const sortCappedHead: Sort = (u, v, color) => (isIn(CAP, u, v) ? [null, 0] : sortDarkHead(u, v, color))

const cuts: Cut[] = [
  { skin: [[0, 0.83, 0.25, 1], [0.76, 0.83, 1, 1]], trousers: [[0, 0, 0.3, 0.43], [0.7, 0, 1, 0.43]], kept: [[0.25, 0.83, 0.36, 1], [0.25, 0.92, 0.4, 1], [0.64, 0.83, 0.75, 1], [0.6, 0.92, 0.75, 1]], shirt: [], neck: [], isStriped: true, sortHead: sortDarkHead },
  { skin: [[0, 0, 0.1, 0.27], [0.9, 0, 1, 0.27], [0, 0.28, 0.22, 0.5], [0.8, 0.28, 1, 0.5]], trousers: [[0, 0.56, 0.31, 1], [0.68, 0.56, 1, 1]], kept: [[0.1, 0, 0.33, 0.27], [0.67, 0, 0.9, 0.27]], shirt: [], neck: [[0.44, 0.42, 0.56, 0.58]], isStriped: false, sortHead: sortBlondeHead },
  { skin: [[0, 0.83, 0.24, 1], [0.76, 0.83, 1, 1]], trousers: [[0, 0, 0.3, 0.43], [0.7, 0, 1, 0.43]], kept: [[0.22, 0.7, 0.33, 1], [0.67, 0.7, 0.78, 1]], shirt: [], neck: [], isStriped: true, sortHead: sortCappedHead },
  { skin: [[0, 0, 0.15, 0.27], [0.82, 0, 1, 0.27], [0.13, 0.14, 0.3, 0.28], [0.68, 0.14, 0.82, 0.28]], trousers: [[0, 0.55, 0.3, 1], [0.7, 0.55, 1, 1]], kept: [[0.17, 0, 0.33, 0.15], [0.67, 0, 0.8, 0.15]], shirt: [[0.4, 0.38, 0.58, 0.72], [0.28, 0.74, 0.73, 0.95]], neck: [], isStriped: false, sortHead: sortDarkHead },
]

const sortBody = ({ skin, trousers, kept, shirt, neck, isStriped }: Cut): Sort => (u, v, color) => {
  if (isIn(skin, u, v) || (isIn(neck, u, v) && color[1] > color[2])) return ['skin', 1]
  if (isIn(kept, u, v) || (isIn(shirt, u, v) && color[2] > color[0])) return [null, 0]
  if (isIn(trousers, u, v)) return ['trousers', 1]
  return ['jacket', isStriped ? smoothstep(saturation(color), 0.15, 0.35) : 1]
}

const sortStrands: Sort = () => ['hair', 1]

function readPixels(image: CanvasImageSource & { width: number; height: number }) {
  const { context } = canvasOf(image.width, image.height)
  context.drawImage(image, 0, 0)
  return context.getImageData(0, 0, image.width, image.height)
}

function averageColors(shares: Share[], colorAt: (index: number) => Rgb, isPainted: (index: number) => boolean) {
  const sums = new Map<Cloth, { color: Rgb; weight: number }>()
  shares.forEach(([cloth, weight], index) => {
    if (!cloth || !isPainted(index)) return
    const sum = sums.get(cloth) ?? { color: [0, 0, 0], weight: 0 }
    colorAt(index).forEach((value, i) => (sum.color[i] += value * weight))
    sum.weight += weight
    sums.set(cloth, sum)
  })
  return new Map([...sums].map(([cloth, { color, weight }]) => [cloth, color.map((value) => value / Math.max(1, weight)) as Rgb]))
}

function repaint({ data, width, height }: ImageData, sort: Sort, look: Look) {
  const colorAt = (index: number): Rgb => [data[index * 4], data[index * 4 + 1], data[index * 4 + 2]]
  const isSolid = (index: number) => data[index * 4 + 3] > 127
  const shares = Array.from({ length: width * height }, (_, index) => sort((index % width) / width, Math.floor(index / width) / height, colorAt(index)))
  const averages = averageColors(shares, colorAt, (index) => isSolid(index) && luminance(colorAt(index)) > UNPAINTED)
  shares.forEach(([cloth, weight], index) => {
    if (!cloth) return
    const color = colorAt(index)
    const average = averages.get(cloth)!
    const target = channels(PALETTE[cloth][look[cloth]])
    const light = isSolid(index) ? luminance(color) / luminance(average) : 1
    target.forEach((value, i) => {
      const share = cloth === 'skin' ? Math.min(BRIGHTEST_SKIN, color[i] / Math.max(1, average[i])) : Math.min(BRIGHTEST, light)
      data[index * 4 + i] = color[i] * (1 - weight) + value * share * weight
    })
  })
}

export const clothColor = (cloth: Cloth, look: Look) => PALETTE[cloth][look[cloth]]

export function repaintFigure(materials: THREE.MeshStandardMaterial[], look: Look) {
  const cut = cuts[look.figure]
  const sorts: Record<string, Sort> = { body: sortBody(cut), head: cut.sortHead, opacity: sortStrands }
  return materials.flatMap((material) => {
    const { map, name } = material
    if (!map) return []
    const pixels = readPixels(map.image as HTMLCanvasElement)
    repaint(pixels, sorts[name], look)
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
