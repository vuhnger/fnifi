import * as THREE from 'three'
import { type Cast, Character } from '../characters/character.ts'
import { drapeCloth } from '../characters/drape.ts'
import { type PlacedGeometry, createGeometry, mergeGeometries, IN_PLACE } from '../engine/geometry.ts'
import { bendLimb } from '../characters/limb.ts'
import { bakeSkin, weighVertices } from '../characters/bake.ts'

const { lerp, smoothstep } = THREE.MathUtils
const SIDES = ['L', 'R'] as const
const STONE = new THREE.Color(0.1, 0.104, 0.1)
const SOOT = new THREE.Color(0.006, 0.0065, 0.0065)

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

function turnHand(character: Character, side: 'L' | 'R', fingers: THREE.Vector3, palm: THREE.Vector3) {
  const hand = character.bone(`${side}_Hand`)
  const place = (name: string) => character.bone(`${side}_${name}`).getWorldPosition(new THREE.Vector3())
  const wrist = place('Hand')
  const frame = (along: THREE.Vector3, facing: THREE.Vector3) => {
    const x = along.clone().normalize()
    const z = facing.clone().addScaledVector(x, -facing.dot(x)).normalize()
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z))
  }
  const along = place('Finger2').sub(wrist)
  const across = place('Finger1').sub(place('Finger4'))
  const facing = side === 'L' ? along.clone().cross(across) : across.clone().cross(along)
  const turn = frame(fingers, palm).multiply(frame(along, facing).invert())
  const parent = hand.parent!.getWorldQuaternion(new THREE.Quaternion())
  hand.quaternion.copy(parent.clone().invert().multiply(turn).multiply(parent).multiply(hand.quaternion))
  hand.updateWorldMatrix(false, true)
}

function grieve(character: Character, reveal: number) {
  character.play('idle', 0)
  character.mouth = reveal * 0.24
  character.update(0)
  character.root.updateMatrixWorld(true)
  for (const name of ['Spine1', 'Spine2']) character.tilt(character.bone(name), lerp(0.13, 0.05, reveal))
  character.tilt(character.bone('Neck'), lerp(0.25, 0.1, reveal))
  character.tilt(character.bone('Head'), lerp(0.36, 0.02, reveal))
  const face = character.bone('MUpperLip').getWorldPosition(new THREE.Vector3())
  SIDES.forEach((side, index) => {
    const outward = index ? -1 : 1
    const covering = face.clone().add(at(outward * 0.07, -0.045, 0.05))
    const reaching = face.clone().add(at(outward * 0.17, -0.27, 0.27))
    bendLimb(character.bone(`${side}_UpperArm`), character.bone(`${side}_Forearm`), character.bone(`${side}_Hand`), covering.lerp(reaching, reveal), at(outward * 0.55, -1, 0.1))
    turnHand(character, side, at(-outward * 0.3, 1, -0.1).lerp(at(-outward * 0.1, 0.9, 0.45), reveal), at(-outward * 0.15, -0.1, -1).lerp(at(-outward * 0.5, 0.3, 0.8), reveal))
  })
}

function keepOnly(geometry: THREE.BufferGeometry, weights: number[]) {
  const { array } = geometry.index!
  const { position, normal } = geometry.attributes
  const moved = new Map<number, number>()
  const [positions, normals, uvs, indices]: number[][] = [[], [], [], []]
  const move = (vertex: number) => {
    if (!moved.has(vertex)) {
      moved.set(vertex, moved.size)
      positions.push(position.getX(vertex), position.getY(vertex), position.getZ(vertex))
      normals.push(normal.getX(vertex), normal.getY(vertex), normal.getZ(vertex))
      uvs.push(position.getX(vertex), position.getY(vertex))
    }
    return moved.get(vertex)!
  }
  for (let i = 0; i < array.length; i += 3) {
    const corners = [array[i]!, array[i + 1]!, array[i + 2]!]
    if (corners.every((vertex) => weights[vertex]! > 0.5)) indices.push(...corners.map(move))
  }
  return createGeometry({ positions, normals, uvs, indices })
}

const pointsOf = ({ attributes: { position } }: THREE.BufferGeometry) => Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i))

function carveBody(character: Character) {
  const skins: PlacedGeometry[] = []
  const [torso, bust]: THREE.Vector3[][] = [[], []]
  character.root.traverse((object) => {
    if (!(object instanceof THREE.SkinnedMesh) || (object.material as THREE.Material).name === 'opacity') return
    const baked = bakeSkin(object)
    const forearms = SIDES.map((side) => weighVertices(object, character.bone(`${side}_Forearm`)))
    const arms = SIDES.map((side) => weighVertices(object, character.bone(`${side}_UpperArm`)))
    const shown = ['Neck', ...SIDES.map((side) => `${side}_Hand`)].map((name) => weighVertices(object, character.bone(name)))
    skins.push({ geometry: keepOnly(baked, shown[0]!.map((_, vertex) => Math.max(...shown.map((weights) => weights[vertex]!)))), matrix: IN_PLACE })
    pointsOf(baked).forEach((point, vertex) => {
      if (forearms.some((weights) => weights[vertex]! > 0.5)) return
      bust.push(point)
      if ([...arms, shown[0]!].every((weights) => weights[vertex]! < 0.5)) torso.push(point)
    })
  })
  return { skins, torso, bust }
}

function sleeve(character: Character, side: 'L' | 'R') {
  const arm = new THREE.CatmullRomCurve3(['UpperArm', 'Forearm', 'Hand'].map((name) => character.bone(`${side}_${name}`).getWorldPosition(new THREE.Vector3())))
  const [rings, sectors] = [20, 16]
  const [positions, uvs, indices]: number[][] = [[], [], []]
  for (let ring = 0; ring <= rings; ring++) {
    const share = ring / rings
    const centre = arm.getPoint(share)
    const along = arm.getTangent(share)
    const across = at(0, 0, 1).cross(along).normalize()
    const up = along.clone().cross(across)
    const width = lerp(0.03, 0.066, smoothstep(share, 0.1, 0.55))
    const droop = 0.17 * smoothstep(share, 0.45, 1)
    for (let sector = 0; sector <= sectors; sector++) {
      const angle = (sector / sectors) * Math.PI * 2
      const pleat = 1 + 0.1 * Math.sin(ring * 1.9 + Math.cos(angle) * 2)
      const point = centre.clone().addScaledVector(across, Math.cos(angle) * width * pleat).addScaledVector(up, Math.sin(angle) * width * pleat)
      point.y -= droop * Math.max(0, (centre.y + width - point.y) / (2 * width)) ** 1.5
      positions.push(...point)
      uvs.push(angle * 0.1, share)
      if (ring === 0 || sector === 0) continue
      const last = ring * (sectors + 1) + sector
      indices.push(last, last - 1, last - sectors - 2, last, last - sectors - 2, last - sectors - 1)
    }
  }
  const geometry = createGeometry({ positions, normals: positions.map(() => 0), uvs, indices })
  geometry.computeVertexNormals()
  return geometry
}

const steps = (from: number, to: number, count: number, bias = 1) => Array.from({ length: count + 1 }, (_, index) => lerp(from, to, (index / count) ** bias))

function weather(geometry: THREE.BufferGeometry, eyes: THREE.Vector3[]) {
  const { normal } = geometry.attributes
  const color = new THREE.Color()
  const colors: number[] = []
  for (const [i, { x, y, z }] of pointsOf(geometry).entries()) {
    const angle = Math.atan2(x, z)
    const vein = Math.sin(angle * 11 + Math.sin(y * 2.3) * 0.8) * 0.5 + Math.sin(angle * 27 + y * 1.7) * 0.5
    const run = smoothstep(vein + smoothstep(y, 0.7, 1.7) * 0.9, 0.25, 1.05) * 0.9
    const ledge = smoothstep(normal.getY(i), 0.35, 0.95) * 0.55
    const tears = Math.max(...eyes.map((eye) => smoothstep(0.019 - Math.abs(x - eye.x), 0, 0.008) * smoothstep(eye.y + 0.012 - y, 0, 0.012) * (z > eye.z ? 1 : 0)))
    const socket = Math.max(...eyes.map((eye) => smoothstep(0.036 - Math.hypot(x - eye.x, (y - eye.y) * 1.3), 0, 0.012) * (z > eye.z ? 1 : 0)))
    const mottle = 0.86 + 0.14 * Math.sin(x * 31 + y * 17) * Math.sin(y * 23 - z * 29)
    colors.push(...color.copy(STONE).multiplyScalar(mottle).lerp(SOOT, Math.min(0.92, Math.max(run, ledge, tears, socket) + smoothstep(0.14 - y, 0, 0.14) * 0.4)))
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  return geometry
}

export function carveMourner(cast: Cast, reveal: number) {
  const character = new Character(cast, 'student2')
  grieve(character, reveal)
  const { skins, torso, bust } = carveBody(character)
  const find = (name: string) => character.bone(name).getWorldPosition(new THREE.Vector3())
  const [hips, neck, head, eye] = [find(''), find('Neck'), find('Head'), find('LEye')]
  const crown = Math.max(...bust.map(({ y }) => y))
  const middle = head.clone().lerp(eye, 0.35)
  const axis = (y: number) => {
    const point = y < neck.y ? hips.clone().lerp(neck, smoothstep(y, hips.y, neck.y)) : neck.clone().lerp(middle, smoothstep(y, neck.y, middle.y))
    return point.setY(0)
  }
  const spread = (y: number) => 0.1 * smoothstep(0.9 - y, 0, 0.9) + 0.07 * smoothstep(0.16 - y, 0, 0.16) ** 2
  const veil = drapeCloth(bust, {
    heights: [...steps(crown + 0.012, eye.y, 9, 1.7), ...steps(eye.y - 0.05, 0, 20)], axis, ease: 0.018, columns: 84, isFront: false, pleats: 17,
    opening: (y) => 0.95 * smoothstep(eye.y + 0.075 - y, 0, 0.09) + 0.12 * smoothstep(neck.y - y, 0, 0.5),
    depth: (y) => lerp(0.075, 0.012, smoothstep(y, 0.1, neck.y)) * smoothstep(crown - y, 0.05, 0.3), flare: spread,
  })
  const robe = drapeCloth(torso, {
    heights: steps(neck.y + 0.01, 0, 20), axis, ease: 0.012, columns: 40, isFront: true, pleats: 21,
    opening: () => 1.35, depth: (y) => lerp(0.06, 0.012, smoothstep(y, 0.1, neck.y)), flare: spread,
  })
  const parts = [...skins, ...[veil, robe, ...SIDES.map((side) => sleeve(character, side))].map((geometry) => ({ geometry, matrix: IN_PLACE }))]
  return weather(mergeGeometries(parts), [eye, find('REye')])
}
