import * as THREE from 'three'
import { FLOOR_HEIGHT } from '../../../shared/map/building.ts'
import type { Body } from '../../../shared/map/world.ts'
import { SIDES, carveBody, drapeSleeve, listPoints, steps } from '../characters/carve.ts'
import { type Cast, Character } from '../characters/character.ts'
import { drapeCloth } from '../characters/drape.ts'
import { mergeInPlace } from '../engine/geometry.ts'
import { HAIR, type Skull, combHair, measureSkull } from './girlHair.ts'

const { lerp, smoothstep } = THREE.MathUtils
const HEIGHT = 1.17
const HEAD_SCALE = 1.28
const HEM = 0.012
const FEET = 0.14
const SHOULDER = 0.044
const SKIN = new THREE.Color(0.115, 0.102, 0.095)
const LINEN = new THREE.Color(0.135, 0.13, 0.115)
const DIRT = new THREE.Color(0.05, 0.042, 0.032)
const HOLLOW = new THREE.Color(0.012, 0.008, 0.007)
const GOWN = { rows: 22, columns: 110 }

type Bare = { skull: Skull; eyes: THREE.Vector3[]; collar: number; wrist: number }

function pose(character: Character) {
  character.play('idle', 0)
  character.update(0)
  character.bone('Head').scale.setScalar(HEAD_SCALE)
  character.root.updateMatrixWorld(true)
  character.tilt(character.bone('Neck'), 0.12)
  character.tilt(character.bone('Head'), 0.26)
  const crown = new THREE.Box3().setFromObject(character.root, true).max.y
  character.root.scale.multiplyScalar(HEIGHT / crown)
  character.root.updateMatrixWorld(true)
}

function shade({ x, y, z }: THREE.Vector3, base: THREE.Color, color: THREE.Color) {
  color.copy(base).multiplyScalar(0.88 + 0.12 * Math.sin(x * 37 + y * 19) * Math.sin(y * 29 - z * 31))
  if (base !== LINEN) return color
  const stain = Math.sin(x * 13 + z * 9) * 0.06 + Math.sin(x * 29 - z * 23) * 0.03
  return color.lerp(DIRT, smoothstep(0.34 + stain - y, 0, 0.36) * 0.65)
}

function shadeBare(point: THREE.Vector3, { skull: { centre, radii }, eyes, collar, wrist }: Bare, color: THREE.Color) {
  if (point.y < collar && point.y > wrist) return shade(point, LINEN, color)
  const depth = (point.z - centre.z) / radii.z
  const isScalp = point.y > collar && depth < (point.y > centre.y - 0.02 ? 0.62 : -0.1)
  if (isScalp || point.y > centre.y + radii.y * 0.62) return color.copy(HAIR)
  const nearest = Math.min(...eyes.map((eye) => eye.distanceTo(point)))
  return shade(point, SKIN, color).lerp(HOLLOW, 0.94 * (1 - smoothstep(nearest, 0.011, 0.024)))
}

function clearGown(point: THREE.Vector3, gown: THREE.BufferGeometry, axis: (y: number) => THREE.Vector3) {
  const { position } = gown.attributes
  const top = position.getY(0)
  const near = 1 - smoothstep(point.y, top, top + 0.03)
  if (near === 0) return
  const centre = axis(point.y)
  const [x, z] = [point.x - centre.x, point.z - centre.z]
  const row = Math.round((Math.max(0, top - point.y) / (top - HEM)) * GOWN.rows)
  const column = Math.round((Math.atan2(x, z) / Math.PI + 1) * 0.5 * GOWN.columns)
  const vertex = Math.max(1, row) * (GOWN.columns + 1) + column
  const middle = axis(position.getY(vertex))
  const reach = Math.hypot(position.getX(vertex) - middle.x, position.getZ(vertex) - middle.z) + 0.006
  const radius = Math.hypot(x, z)
  const pushed = lerp(radius, Math.max(radius, reach), near) / radius
  point.set(centre.x + x * pushed, point.y, centre.z + z * pushed)
}

function carveGirl(cast: Cast) {
  const character = new Character(cast, 'student2')
  pose(character)
  const { skins, torso } = carveBody(character, ['Neck', 'L_Hand', 'R_Hand'])
  const find = (name: string) => character.bone(name).getWorldPosition(new THREE.Vector3())
  const [hips, neck, head, eye] = [find(''), find('Neck'), find('Head'), find('LEye')]
  const middle = head.clone().lerp(eye, 0.35)
  const axis = (y: number) => (y < neck.y ? hips.clone().lerp(neck, smoothstep(y, hips.y, neck.y)) : neck.clone().lerp(middle, smoothstep(y, neck.y, middle.y))).setY(0)
  const gown = drapeCloth(torso.filter(({ y }) => y > FEET), {
    heights: steps(neck.y - 0.01, HEM, GOWN.rows), axis, ease: 0.012, columns: GOWN.columns, isFront: true, pleats: 19,
    opening: () => Math.PI, depth: (y) => lerp(0.045, 0.006, smoothstep(y, HEM, neck.y)), flare: (y) => 0.05 * smoothstep(neck.y - 0.12 - y, 0, 0.8),
  })
  const skull = measureSkull(skins.flatMap(listPoints), eye.y)
  const bare = { skull, eyes: [eye, find('REye')], collar: neck.y - 0.005, wrist: find('L_Hand').y + 0.015 }
  const nape = new THREE.CylinderGeometry(0.036, 0.044, head.y - neck.y + 0.06, 14).translate(...neck.clone().lerp(head, 0.5).toArray())
  const shoulders = SIDES.map((side) => new THREE.SphereGeometry(SHOULDER, 16, 12).translate(...find(`${side}_UpperArm`).toArray()))
  const sleeves = SIDES.map((side) => drapeSleeve(character, side, { cuff: 0.042, hang: 0.02, top: SHOULDER, fold: 0.045 }))
  const layers = [
    ...[nape, ...skins].map((geometry) => ({ geometry, base: SKIN })),
    ...[gown, ...shoulders, ...sleeves].map((geometry) => ({ geometry, base: LINEN })),
    ...combHair(skull, (point) => clearGown(point, gown, axis)),
  ]
  const color = new THREE.Color()
  const colors = layers.flatMap(({ geometry, base }) => listPoints(geometry).flatMap((point) => [...(base === SKIN ? shadeBare(point, bare, color) : shade(point, base, color))]))
  return mergeInPlace(layers.map(({ geometry }) => geometry)).setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
}

export class Girl {
  readonly mesh: THREE.Mesh

  constructor(cast: Cast) {
    this.mesh = new THREE.Mesh(carveGirl(cast), new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.82, specularIntensity: 0.2, side: THREE.DoubleSide }))
    Object.assign(this.mesh, { castShadow: true, receiveShadow: true, visible: false })
  }

  sync(view: (Body & { yaw: number }) | null, eye: THREE.Vector3) {
    const { mesh } = this
    mesh.visible = !!view && Math.abs(eye.y - view.floor * FLOOR_HEIGHT) < FLOOR_HEIGHT
    if (!view) return
    mesh.position.set(view.x, view.floor * FLOOR_HEIGHT, view.z)
    mesh.rotation.y = view.yaw
  }
}
