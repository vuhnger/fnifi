import * as THREE from 'three'
import { at } from '../engine/shapes.ts'
import { type Cast, Character } from '../characters/character.ts'
import { drapeCloth } from '../characters/drape.ts'
import { mergeInPlace } from '../engine/geometry.ts'
import { SIDES, carveBody, drapeSleeve, listPoints, steps } from '../characters/carve.ts'
import type { Side } from '../characters/limb.ts'

const { lerp, smoothstep } = THREE.MathUtils
const STONE = new THREE.Color(0.1, 0.104, 0.1)
const SOOT = new THREE.Color(0.006, 0.0065, 0.0065)

function turnHand(character: Character, side: Side, fingers: THREE.Vector3, palm: THREE.Vector3) {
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
    character.bendArm(side, covering.lerp(reaching, reveal), at(outward * 0.55, -1, 0.1))
    turnHand(character, side, at(-outward * 0.3, 1, -0.1).lerp(at(-outward * 0.1, 0.9, 0.45), reveal), at(-outward * 0.15, -0.1, -1).lerp(at(-outward * 0.5, 0.3, 0.8), reveal))
  })
}

function weather(geometry: THREE.BufferGeometry, eyes: THREE.Vector3[]) {
  const { normal } = geometry.attributes
  const color = new THREE.Color()
  const colors: number[] = []
  for (const [i, { x, y, z }] of listPoints(geometry).entries()) {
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
  const { skins, torso, bust } = carveBody(character, ['Neck', 'L_Hand', 'R_Hand'])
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
  const sleeves = SIDES.map((side) => drapeSleeve(character, side, { cuff: 0.066, hang: 0.17 }))
  return weather(mergeInPlace([...skins, veil, robe, ...sleeves]), [eye, find('REye')])
}
