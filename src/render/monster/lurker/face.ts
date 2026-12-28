import * as THREE from 'three'
import { bakeSkin, weighVertices } from '../../characters/bake.ts'
import { Character } from '../../characters/character.ts'
import type { Assets } from '../../engine/assets.ts'
import { createCanvas, createTexture } from '../../engine/canvas.ts'

const MODEL = 'student2'
const PALLOR = new THREE.Color(0.42, 0.47, 0.41)
const LIVOR = new THREE.Color(0.085, 0.09, 0.105)
const HAIR = new THREE.Color(0.02, 0.021, 0.019)
const MILK = new THREE.Color(0.8, 0.86, 0.78)
const DROP = 0.034
const COLLAR = -0.135
const { clamp, smoothstep } = THREE.MathUtils

function bleach({ map }: THREE.MeshStandardMaterial) {
  const image = map!.image as ImageBitmap
  const { canvas, context } = createCanvas(image.width, image.height)
  context.filter = 'saturate(0.12) contrast(1.35) brightness(1.1)'
  context.drawImage(image, 0, 0)
  const bleached = createTexture(canvas)
  bleached.flipY = map!.flipY
  return bleached
}

const findHead = (character: Character) => {
  let found: THREE.SkinnedMesh | undefined
  character.root.traverse((object) => {
    if (object instanceof THREE.SkinnedMesh && (object.material as THREE.Material).name === 'head') found = object
  })
  return found!
}

function openJaw(character: Character) {
  character.mouth = 1.05
  character.update(0)
  const jaw = character.bone('MJaw')
  character.root.updateMatrixWorld(true)
  const lowered = jaw.getWorldPosition(new THREE.Vector3())
  lowered.y -= DROP
  jaw.position.copy(jaw.parent!.worldToLocal(lowered))
  character.root.updateMatrixWorld(true)
}

export type Face = { mesh: THREE.Mesh; eyes: readonly THREE.Vector3[] }

export function createFace(assets: Assets): Face {
  const character = new Character(assets, MODEL)
  character.play('idle', 0)
  character.update(0.4)
  character.root.updateMatrixWorld(true)
  const skin = findHead(character)
  skin.skeleton.update()
  const geometry = bakeSkin(skin)
  const eyes = ['LEye', 'REye'].map((name) => character.bone(name))
  const eyeSpots = eyes.map((eye) => eye.getWorldPosition(new THREE.Vector3()))
  const eyeShares = eyes.map((eye) => weighVertices(skin, eye))
  openJaw(character)
  skin.skeleton.update()
  geometry.morphAttributes.position = [bakeSkin(skin).attributes.position]

  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox!
  const middle = eyeSpots[0].clone().lerp(eyeSpots[1], 0.5).setZ((min.z + max.z) / 2)
  const { position } = geometry.attributes
  const colors = Array.from({ length: position.count }, (_, index) => {
    const [x, y, z] = [position.getX(index) - middle.x, position.getY(index) - middle.y, position.getZ(index) - middle.z]
    if (eyeShares.some((shares) => shares[index] > 0.5)) return [...MILK]
    const scalp = Math.max(smoothstep(y, 0.055, 0.085), smoothstep(-z, -0.02, 0.02) * smoothstep(y, -0.09, -0.05))
    const hollow = Math.max(...eyeSpots.map((eye) => 1 - smoothstep(Math.hypot(x - (eye.x - middle.x), (y + 0.004) * 1.2, (z - 0.09) * 0.4), 0.016, 0.042)))
    const mottle = clamp(0.5 + 0.5 * Math.sin(x * 71 + y * 39) * Math.sin(y * 57 - z * 44), 0, 1)
    return [...PALLOR.clone().lerp(LIVOR, clamp(hollow * 0.8 + mottle * 0.22 + smoothstep(-y, 0.08, 0.2) * 0.5, 0, 1)).lerp(HAIR, scalp)]
  }).flat()
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  const corners = [...geometry.index!.array]
  geometry.setIndex(corners.filter((_, corner) => [0, 1, 2].some((offset) => position.getY(corners[corner - (corner % 3) + offset]) - middle.y > COLLAR)))
  geometry.translate(-middle.x, -middle.y, -middle.z)
  const gape = geometry.morphAttributes.position[0]
  for (let index = 0; index < gape.count; index++) gape.setXYZ(index, gape.getX(index) - middle.x, gape.getY(index) - middle.y, gape.getZ(index) - middle.z)

  const source = skin.material as THREE.MeshStandardMaterial
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: bleach(source), normalMap: source.normalMap, vertexColors: true, roughness: 0.34, side: THREE.DoubleSide }))
  mesh.castShadow = true
  return { mesh, eyes: eyeSpots.map((eye) => eye.sub(middle)) }
}
