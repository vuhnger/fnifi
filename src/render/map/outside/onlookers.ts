import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { distance } from '../../../../shared/common/math.ts'
import type { Point } from '../../../../shared/map/world.ts'
import { bakeSkin } from '../../characters/bake.ts'
import { canvasOf } from '../../engine/canvas.ts'
import { type Cast, Character } from '../../characters/character.ts'
import { thin } from '../../engine/thin.ts'
import { gather, MOST_ONLOOKERS, type Onlooker } from './gathering.ts'
import { groundHeight } from './site.ts'
import { IN_PLACE } from '../../engine/geometry.ts'

const GRIDS: Record<string, number> = { head: 0.016, body: 0.042 }
const STEP_SECONDS = 7
const PALLOR = new THREE.Color(0.5, 0.56, 0.6)
const SHADE = { head: 0.26, body: 0.13 }
const BOWED = 0.36

function readColors({ image }: THREE.Texture) {
  const { width, height } = image as HTMLCanvasElement
  const { context } = canvasOf(width, height, { willReadFrequently: true })
  context.drawImage(image as HTMLCanvasElement, 0, 0)
  const { data } = context.getImageData(0, 0, width, height)
  return (u: number, v: number, into: THREE.Color) => {
    const [x, y] = [Math.floor((((u % 1) + 1) % 1) * width), Math.floor((((v % 1) + 1) % 1) * height)]
    const at = (y * width + x) * 4
    return into.setRGB(data[at]! / 255, data[at + 1]! / 255, data[at + 2]! / 255, THREE.SRGBColorSpace)
  }
}

function freeze(mesh: THREE.SkinnedMesh) {
  const material = mesh.material as THREE.MeshStandardMaterial
  const { geometry } = thin({ geometry: bakeSkin(mesh), material, matrix: IN_PLACE }, GRIDS[material.name]!)
  const { uv } = geometry.attributes
  const colorAt = readColors(material.map!)
  const color = new THREE.Color()
  const colors = Array.from({ length: uv!.count }, (_, vertex) => {
    colorAt(uv!.getX(vertex), uv!.getY(vertex), color)
    const light = color.r * 0.3 + color.g * 0.59 + color.b * 0.11
    return color.lerp(PALLOR.clone().multiplyScalar(light * 2), 0.8).multiplyScalar(SHADE[material.name as keyof typeof SHADE]).toArray()
  }).flat()
  return geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
}

function createOnlooker(cast: Cast) {
  const character = new Character(cast, 'student1')
  character.play('idle', 0)
  character.update(0)
  character.root.updateMatrixWorld(true)
  character.tilt(character.bone('Neck'), BOWED)
  character.root.updateMatrixWorld(true)
  const parts: THREE.BufferGeometry[] = []
  character.root.traverse((object) => {
    if (object instanceof THREE.SkinnedMesh && (object.material as THREE.Material).name in GRIDS) parts.push(freeze(object))
  })
  return mergeGeometries(parts)
}

export class Onlookers {
  readonly mesh: THREE.InstancedMesh
  private spots: Onlooker[] = []
  private people = 0
  private share = 1
  private elapsed = 0

  constructor(cast: Cast, material: THREE.Material) {
    this.mesh = new THREE.InstancedMesh(createOnlooker(cast), material, MOST_ONLOOKERS)
    this.mesh.frustumCulled = false
    this.setNight(1)
  }

  setNight(night: number) {
    const { people, spots } = gather(night)
    this.people = people
    this.spots = spots
    this.limit(this.share)
  }

  limit(share: number) {
    this.share = share
    this.mesh.count = Math.round(this.people * share)
    for (let i = 0; i < this.mesh.count; i++) this.stand(i)
  }

  update(dt: number, eye: THREE.Vector3, isInView: (spot: Point) => boolean) {
    this.elapsed += dt
    this.mesh.visible = this.mesh.count > 0 && eye.y > 0
    if (!this.mesh.visible || this.elapsed < STEP_SECONDS) return
    this.elapsed = 0
    const hidden = this.spots.map((spot, index) => ({ index, spot, gap: distance(spot, eye) })).filter(({ spot }) => !isInView(spot))
    const farthest = hidden.filter(({ index }) => index < this.mesh.count).sort((a, b) => b.gap - a.gap)[0]
    const nearest = hidden.filter(({ index }) => index >= this.mesh.count).sort((a, b) => a.gap - b.gap)[0]
    for (const { spot, index } of hidden) {
      spot.yaw = Math.atan2(eye.x - spot.x, eye.z - spot.z)
      if (index < this.mesh.count) this.stand(index)
    }
    if (!farthest || !nearest || nearest.gap > farthest.gap) return
    this.spots[farthest.index] = nearest.spot
    this.spots[nearest.index] = farthest.spot
    this.stand(farthest.index)
  }

  private stand(index: number) {
    const { x, z, yaw, height } = this.spots[index]!
    const width = 1 + (height - 1) * 0.12
    const place = new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(width, height, width)).setPosition(x, groundHeight(z), z)
    this.mesh.setMatrixAt(index, place)
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
