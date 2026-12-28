import * as THREE from 'three'
import { offset, ring, isTrunk } from '../characters/drapery.ts'
import { bindMatrix, patchMaterial } from '../characters/skin.ts'
import { growStrands } from '../characters/strands.ts'
import { UP } from '../engine/geometry.ts'
import { at, merged, painted, rod, tube } from '../engine/shapes.ts'
import { FACE_WARP } from './aged.ts'
import type { Creature } from './creature.ts'
import { Tailor, createCloth, dress } from './garment.ts'

const TIE = 0x2f1a14
const HORN = 0x3b2c1a
const BONE = 0xa79c80
const MARROW = 0x3a0705
const LENS = { apart: 0.0345, height: 1.68, front: 0.134, radius: 0.0212 }
const TEMPLE = { x: 0.077, y: 1.689, back: 0.004 }
const HAIRS = 62000
const FULL_TIE = 0.3

const { lerp, smoothstep } = THREE.MathUtils

function drapeTie(tailor: Tailor) {
  const getHeight = (along: number) => lerp(1.488, 1.14, along)
  const getWidth = (along: number) => (along < 0.09 ? lerp(0.55, 0.36, along / 0.09) : lerp(0.36, 0.85, smoothstep(along, 0.09, 1)))
  tailor.drape({
    color: TIE,
    rows: 22,
    columns: 7,
    from: -FULL_TIE,
    to: FULL_TIE,
    holds: isTrunk,
    frame: (along, angle) => ring(getHeight(along))(angle * getWidth(along)),
    shape: (radii) => {
      const front = radii.map((row) => Math.max(...row))
      radii.forEach((row, i) => row.forEach((_, j) => (row[j] = front[i]!)))
      offset(radii, (along, angle) => 0.004 + (along < 0.09 ? 0.009 : 0.002 + 0.002 * Math.cos(angle * 3)))
    },
  })
}

function pinSpectacles(tailor: Tailor) {
  const rims = [-1, 1].map((side) => painted(new THREE.TorusGeometry(LENS.radius, 0.0015, 6, 28).scale(1.12, 0.94, 1).translate(side * LENS.apart, LENS.height, LENS.front), HORN))
  const temples = [-1, 1].map((side) => rod(HORN, at(side * (LENS.apart + LENS.radius), LENS.height + 0.008, LENS.front), at(side * TEMPLE.x, TEMPLE.y, LENS.front - 0.022), 0.0014))
  const arms = [-1, 1].map((side) => rod(HORN, at(side * TEMPLE.x, TEMPLE.y, LENS.front - 0.022), at(side * (TEMPLE.x + 0.009), TEMPLE.y - 0.002, TEMPLE.back), 0.0014))
  const bridge = rod(HORN, at(-LENS.apart + LENS.radius, LENS.height + 0.006, LENS.front), at(LENS.apart - LENS.radius, LENS.height + 0.006, LENS.front), 0.0014)
  tailor.pin(merged([...rims, ...temples, ...arms, bridge]), HORN, 'Head')
}

function pinBones(tailor: Tailor, creature: Creature) {
  for (const [finger, length] of [['1', 0.062], ['2', 0.07]] as const) {
    const [from, to] = ['1', '2'].map((joint) => creature.bone(`R_Finger${finger}${joint}`).getWorldPosition(new THREE.Vector3())) as [THREE.Vector3, THREE.Vector3]
    const way = to.clone().sub(from).normalize()
    const [middle, tip] = [length * 0.42, length].map((far) => from.clone().addScaledVector(way, far)) as [THREE.Vector3, THREE.Vector3]
    const root = from.clone().addScaledVector(way, -0.006)
    tailor.pin(tube(root, middle, 0.0062, 0.0036, 7).toNonIndexed(), BONE, `R_Finger${finger}1`)
    tailor.pin(tube(middle, tip, 0.0046, 0.0008, 7).toNonIndexed(), BONE, `R_Finger${finger}1`)
    tailor.pin(new THREE.SphereGeometry(0.0072, 8, 6).translate(...root.addScaledVector(way, 0.003).toArray()).toNonIndexed(), MARROW, `R_Finger${finger}1`)
  }
}

const WHITE = new THREE.Color(0xa19d92)
const STAINED = new THREE.Color(0x66605a)

function growBrow({ x, y, z }: THREE.Vector3, random: () => number) {
  const beside = Math.abs(x)
  if (beside >= 0.053 || beside <= 0.012 || y <= 1.695 || y >= 1.708 || z <= 0.09) return null
  return { length: 0.008 + random() * 0.012, toward: new THREE.Vector3(Math.sign(x) * 0.8, 0.5 + random() * 0.5, 0.45), width: 0.0006 }
}

function growBeard({ x, y, z }: THREE.Vector3, random: () => number) {
  const beside = Math.abs(x)
  const isChin = z > 0.02 && y < 1.6 + smoothstep(beside, 0.028, 0.075) * 0.06 && y > 1.548 && Math.hypot(x / 0.026, (y - 1.611) / 0.011) > 1
  const isLip = beside < 0.03 && y > 1.62 && y < 1.633 && z > 0.11
  if ((!isChin && !isLip) || random() >= 0.5) return null
  return { length: isChin ? 0.012 + random() * 0.02 : 0.013, toward: new THREE.Vector3(x * 4 + (random() - 0.5) * 0.5, -1, 0.25), width: 0.0007 }
}

function growWreath({ x, y, z }: THREE.Vector3, normal: THREE.Vector3, random: () => number) {
  const isWreath = y > 1.6 && y < 1.752 - smoothstep(z, -0.04, 0.05) * 0.012 && z < 0.045 - smoothstep(1.69 - y, 0, 0.03) * 0.05
  if (!isWreath || (Math.abs(x) > 0.084 && y < 1.695)) return null
  return { length: 0.022 + random() * 0.03, toward: new THREE.Vector3(Math.sign(x) * 0.1 + (random() - 0.5) * 0.45, -0.85 + random() * 0.35, -0.6).addScaledVector(normal, 0.12), width: 0.0009 }
}

function growHair(creature: Creature) {
  let head: THREE.SkinnedMesh | null = null
  creature.root.traverse((part) => part instanceof THREE.SkinnedMesh && (part.material as THREE.Material).name === 'head' && (head = part))
  const strands = growStrands(head!, bindMatrix(head!), HAIRS, (root, normal, random) => {
    const color = STAINED.clone().lerp(WHITE, random())
    const strand = growBrow(root, random) ?? growBeard(root, random) ?? growWreath(root, normal, random)
    return strand && { ...strand, color }
  })
  const material = createCloth(0.75)
  patchMaterial(material, { toBind: { value: new THREE.Matrix4() } }, { vertex: FACE_WARP })
  return dress(creature, strands, material)
}

export function dressProfessor(creature: Creature) {
  const tailor = new Tailor(creature)
  drapeTie(tailor)
  pinSpectacles(tailor)
  pinBones(tailor, creature)
  return [dress(creature, tailor.sew(), createCloth(0.7)), growHair(creature)]
}

export function createLenses(head: THREE.Object3D) {
  const lens = new THREE.MeshStandardMaterial({ color: 0xc9d2cc, roughness: 0.1, transparent: true, depthWrite: false })
  const geometry = merged([-1, 1].map((side) => new THREE.SphereGeometry(LENS.radius * 2.2, 20, 6, 0, Math.PI * 2, 0, 0.47).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, at(0, 0, 1))).translate(side * LENS.apart, LENS.height, LENS.front - LENS.radius * 1.96)))
  const mesh = new THREE.Mesh(geometry.applyMatrix4(head.matrixWorld.clone().invert()), lens)
  head.add(mesh)
  return lens
}
