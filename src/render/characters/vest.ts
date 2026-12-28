import * as THREE from 'three'
import { createCanvas } from '../engine/canvas.ts'
import { bindMatrix } from './skin.ts'
import { weighVertices } from './bake.ts'
import type { Character } from './character.ts'

const VEST = [205, 218, 38] as const
const TAPE = [205, 209, 212] as const
const BANDS = [[0.2, 0.32], [0.52, 0.64]] as const
const LIMBS = ['Neck', 'L_UpperArm', 'R_UpperArm', 'L_Thigh', 'R_Thigh']
const HEM = -0.42
const FOLD = { least: 0.45, gain: 1.1 }

export function wearVest(character: Character, mesh: THREE.SkinnedMesh) {
  const material = mesh.material as THREE.MeshStandardMaterial
  const { image, flipY, colorSpace } = material.map!
  const { width, height } = image as HTMLCanvasElement
  const { canvas, context } = createCanvas(width, height, { willReadFrequently: true })
  context.drawImage(image as HTMLCanvasElement, 0, 0)
  const picture = context.getImageData(0, 0, width, height)
  const plain = picture.data.slice()
  const { uv, position } = mesh.geometry.attributes
  const toBind = bindMatrix(mesh)
  const boneHeight = (name: string) => new THREE.Vector3().setFromMatrixPosition(character.bone(name).matrixWorld).y
  const [low, high] = [boneHeight('Spine'), boneHeight('Neck')]
  const trunk = weighVertices(mesh, character.bone('Pelvis'))
  const limbs = LIMBS.map((name) => weighVertices(mesh, character.bone(name)))
  const point = new THREE.Vector3()
  const corners = Array.from({ length: position!.count }, (_, vertex) => ({
    x: (((uv!.getX(vertex) % 1) + 1) % 1) * width,
    y: (((uv!.getY(vertex) % 1) + 1) % 1) * height,
    worn: trunk[vertex]! - Math.max(...limbs.map((weights) => weights[vertex]!)),
    share: (point.fromBufferAttribute(position!, vertex).applyMatrix4(toBind).y - low) / (high - low),
  }))
  const { array } = mesh.geometry.index!
  for (let first = 0; first < array.length; first += 3) dye(picture, plain, [corners[array[first]!]!, corners[array[first + 1]!]!, corners[array[first + 2]!]!])
  context.putImageData(picture, 0, 0)
  material.map = Object.assign(new THREE.CanvasTexture(canvas), { flipY, colorSpace, anisotropy: material.map!.anisotropy })
}

type Corner = { x: number; y: number; worn: number; share: number }

function dye({ data, width, height }: ImageData, plain: Uint8ClampedArray, [a, b, c]: [Corner, Corner, Corner]) {
  const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)
  if (area === 0 || Math.max(a.worn, b.worn, c.worn) < 0.5) return
  const [xs, ys] = [[a.x, b.x, c.x], [a.y, b.y, c.y]]
  for (let y = Math.max(0, Math.floor(Math.min(...ys)) - 1); y <= Math.min(height - 1, Math.max(...ys) + 1); y++) {
    for (let x = Math.max(0, Math.floor(Math.min(...xs)) - 1); x <= Math.min(width - 1, Math.max(...xs) + 1); x++) {
      const second = ((x - a.x) * (c.y - a.y) - (c.x - a.x) * (y - a.y)) / area
      const third = ((b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y)) / area
      const first = 1 - second - third
      if (Math.min(first, second, third) < -0.15) continue
      const share = a.share * first + b.share * second + c.share * third
      if (a.worn * first + b.worn * second + c.worn * third < 0.5 || share < HEM) continue
      const at = (y * width + x) * 4
      const color = BANDS.some(([from, to]) => share > from && share < to) ? TAPE : VEST
      const fold = Math.min(1, FOLD.least + ((plain[at]! + plain[at + 1]! + plain[at + 2]!) / 765) * FOLD.gain)
      color.forEach((value, channel) => (data[at + channel] = value * fold))
    }
  }
}
