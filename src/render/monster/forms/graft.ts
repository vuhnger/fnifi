import * as THREE from 'three'
import { clamp, TAU } from '../../../../shared/common/math.ts'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { BLAZER, TROUSERS } from '../rags.ts'
import { bindMatrix } from '../../characters/skin.ts'
import { FABRIC, WHOLE, threadAt } from '../threadbare.ts'
import type { Side } from '../../characters/limb.ts'

type Grip = [bone: number, weight: number][]
type Corner = { at: THREE.Vector3; normal: THREE.Vector3; uv: THREE.Vector2; tint?: THREE.Color; grip: Grip }
type Flesh = { mesh: THREE.SkinnedMesh; corners: Corner[]; triangles: number[][] }
type Place = (corner: Corner) => Corner
export type Limb = { name: string; isHand: boolean; side: Side; parent: string; anchor: readonly [x: number, y: number, z: number]; lengths: readonly [upper: number, lower: number]; girth: number }

const DOWN = new THREE.Vector3(0, -1, 0)
const JOINTS = ['Upper', 'Lower', 'End'] as const
const CHAINS = { hand: ['UpperArm', 'Forearm', 'Hand'], foot: ['Thigh', 'Calf', 'Foot'] }
const HAND_SCALE = 1.3
const TUBE = { rings: 11, sides: 7 }
const BONES = { arm: { girth: 1, from: -0.14 }, leg: { girth: 1.75, from: -0.45 } }
const RAGS = { count: 16, shortest: 0.18, longest: 0.55, width: 0.055 }
const SLEEVE = { shortest: 0.12, longest: 0.42 }

const crumb = new THREE.Vector2()
const white = new THREE.Color(1, 1, 1)
const suit = { fabric: FABRIC.tweed, tint: new THREE.Color(BLAZER) }
const slacks = { fabric: FABRIC.twill, tint: new THREE.Color(TROUSERS) }

const cutFrom = ({ fabric, tint }: typeof suit, corner: Corner, { x, z } = { x: 0, z: 0 }, edge = WHOLE): Corner => ({ ...corner, tint, uv: new THREE.Vector2(...threadAt(fabric, Math.abs(Math.atan2(corner.at.x - x, corner.at.z - z)), edge)) })

const isBody = ({ material }: THREE.SkinnedMesh) => (material as THREE.Material).name === 'body'
const share = (grip: Grip, bones: ReadonlySet<number>) => grip.reduce((sum, [bone, weight]) => sum + (bones.has(bone) ? weight : 0), 0)

function readFlesh(mesh: THREE.SkinnedMesh): Flesh {
  const { position, normal, uv, skinIndex, skinWeight } = mesh.geometry.attributes
  const toBind = bindMatrix(mesh)
  const corners = Array.from({ length: position.count }, (_, i): Corner => ({
    at: new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(toBind),
    normal: new THREE.Vector3().fromBufferAttribute(normal, i).transformDirection(toBind),
    uv: new THREE.Vector2().fromBufferAttribute(uv as THREE.BufferAttribute, i),
    grip: [0, 1, 2, 3].map((slot): [number, number] => [skinIndex.getComponent(i, slot), skinWeight.getComponent(i, slot)]).filter(([, weight]) => weight > 0),
  }))
  const index = mesh.geometry.index!
  const triangles = Array.from({ length: index.count / 3 }, (_, i) => [index.getX(i * 3), index.getX(i * 3 + 1), index.getX(i * 3 + 2)])
  return { mesh, corners, triangles }
}

class Sheet {
  private readonly corners: Corner[] = []
  private readonly indices: number[] = []

  add(corner: Corner) {
    return this.corners.push(corner) - 1
  }

  face(...corners: number[]) {
    this.indices.push(...corners)
  }

  take({ corners, triangles }: Flesh, wanted: (triangle: Corner[]) => boolean, place: Place = (corner) => corner) {
    const moved = new Map<number, number>()
    for (const triangle of triangles) {
      if (!wanted(triangle.map((i) => corners[i]))) continue
      this.face(...triangle.map((i) => {
        if (!moved.has(i)) moved.set(i, this.add(place(corners[i])))
        return moved.get(i)!
      }))
    }
  }

  build() {
    const geometry = new THREE.BufferGeometry()
    const fill = (name: string, size: number, read: (corner: Corner) => number[]) => geometry.setAttribute(name, new THREE.Float32BufferAttribute(this.corners.flatMap(read), size))
    const slots = (grip: Grip) => [0, 1, 2, 3].map((slot) => grip[slot] ?? [0, 0])
    fill('position', 3, ({ at }) => at.toArray())
    fill('normal', 3, ({ normal }) => normal.toArray())
    fill('uv', 2, ({ uv }) => uv.toArray())
    fill('color', 3, ({ tint = white }) => tint.toArray())
    fill('skinWeight', 4, ({ grip }) => slots(grip).map(([, weight]) => weight / grip.reduce((sum, [, each]) => sum + each, 0)))
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.corners.flatMap(({ grip }) => slots(grip).map(([bone]) => bone)), 4))
    return geometry.setIndex(this.indices)
  }
}

export function graftLimbs(figure: THREE.Group, limbs: readonly Limb[], hasRags: boolean) {
  const root = clone(figure) as THREE.Group
  root.updateMatrixWorld(true)
  const meshes: THREE.SkinnedMesh[] = []
  root.traverse((mesh) => mesh instanceof THREE.SkinnedMesh && ['body', 'head'].includes((mesh.material as THREE.Material).name) && meshes.push(mesh))
  const { bones } = meshes[0].skeleton
  const bone = (name: string) => bones.find((entry) => entry.name === `Bip01_${name}`)!
  const at = (name: string) => bone(name).getWorldPosition(new THREE.Vector3())
  const below = (name: string) => {
    const found = new Set<number>()
    bone(name).traverse((entry) => found.add(bones.indexOf(entry as THREE.Bone)))
    return found
  }
  const flesh = meshes.map(readFlesh)
  const body = flesh.find(({ mesh }) => isBody(mesh))!
  const head = flesh.find(({ mesh }) => !isBody(mesh))!
  const crown = head.corners.reduce((best, corner) => (corner.at.y > best.at.y ? corner : best)).uv
  const [cloth, skin] = [new Sheet(), new Sheet()]
  const severed = (['L', 'R'] as const).flatMap((side) => [below(`${side}_UpperArm`), below(`${side}_Thigh`)])
  const isTrunk = (triangle: Corner[]) => !severed.some((part) => triangle.every(({ grip }) => share(grip, part) > 0.5))
  cloth.take(body, isTrunk, (corner) => cutFrom(suit, corner))
  skin.take(head, () => true)

  const grown = limbs.flatMap(({ name, parent, anchor, lengths }) => {
    const spots = [0, lengths[0], lengths[0] + lengths[1]].map((drop) => new THREE.Vector3(anchor[0], anchor[1] - drop, anchor[2]))
    return JOINTS.map((joint, i) => {
      const grownBone = Object.assign(new THREE.Bone(), { name: `Bip01_${name}${joint}` })
      grownBone.position.copy(spots[i])
      return { bone: grownBone, spot: spots[i], parent }
    })
  })

  if (hasRags) hangRags(cloth, body.corners)
  limbs.forEach(({ isHand, side, anchor, lengths, girth }, index) => {
    const chain = CHAINS[isHand ? 'hand' : 'foot'].map((name) => `${side}_${name}`)
    const [first, second, third] = chain.map(at)
    const [whole, lower, end] = chain.map(below)
    const slot = bones.length + index * JOINTS.length
    const base = new THREE.Vector3(...anchor)
    const straighten = (from: THREE.Vector3, to: THREE.Vector3, length: number, drop: number) => {
      const turn = new THREE.Quaternion().setFromUnitVectors(to.clone().sub(from).normalize(), DOWN)
      const stretch = length / from.distanceTo(to)
      return { from, turn, scale: new THREE.Vector3(girth, stretch, girth), drop }
    }
    const wrist = handTurn(isHand ? [at(`${side}_Finger2`), at(`${side}_Finger1`), at(`${side}_Finger4`)] : null, third, side)
    const grown = isHand ? HAND_SCALE : 1
    const parts = [
      straighten(first, second, lengths[0], 0),
      straighten(second, third, lengths[1], lengths[0]),
      { from: third, turn: wrist, scale: new THREE.Vector3(grown, grown, grown), drop: lengths[0] + lengths[1] },
    ]
    const sharesOf = (grip: Grip) => {
      const [all, low, tip] = [whole, lower, end].map((set) => share(grip, set))
      return [1 - all + all - low, low - tip, tip]
    }
    const place: Place = ({ at: from, normal, uv, grip }) => {
      const shares = sharesOf(grip)
      const [to, facing] = [new THREE.Vector3(), new THREE.Vector3()]
      parts.forEach((part, i) => {
        if (shares[i] <= 0) return
        const moved = from.clone().sub(part.from).applyQuaternion(part.turn).multiply(part.scale)
        moved.y -= part.drop
        to.addScaledVector(moved.add(base), shares[i])
        facing.addScaledVector(normal.clone().applyQuaternion(part.turn).divide(part.scale).normalize(), shares[i])
      })
      return { at: to, normal: facing.normalize(), uv, grip: shares.flatMap((weight, i): Grip => (weight > 0.01 ? [[slot + i, weight]] : [])) }
    }
    const onSkin: Place = (corner) => ({ ...place(corner), uv: crown })
    const inLimb = (triangle: Corner[]) => triangle.every(({ grip }) => share(grip, whole) > 0.5)
    const inHand = (triangle: Corner[]) => triangle.every(({ grip }) => share(grip, end) > 0.5)
    const axis = third.clone().sub(second)
    const along = (corner: Corner) => corner.at.clone().sub(second).dot(axis) / axis.lengthSq()
    const isTorn = (triangle: Corner[]) => {
      const [{ at: spot }] = triangle
      return triangle.some((corner) => along(corner) > THREE.MathUtils.lerp(SLEEVE.shortest, SLEEVE.longest, 0.5 + 0.5 * Math.sin(spot.x * 190 + spot.z * 260 + index * 2)))
    }
    const dressed = (style: typeof suit): Place => (corner) => cutFrom(style, place(corner), base)
    if (!isHand) {
      growBone(cloth, base, lengths, slot, BONES.leg, (corner) => cutFrom(slacks, corner, base))
      cloth.take(body, inHand, place)
      return cloth.take(body, (triangle) => inLimb(triangle) && !inHand(triangle), dressed(slacks))
    }
    cloth.take(body, (triangle) => inLimb(triangle) && !inHand(triangle) && !isTorn(triangle), dressed(suit))
    skin.take(body, inHand, onSkin)
    growBone(skin, base, lengths, slot, BONES.arm, (corner) => ({ ...corner, uv: crown }))
  })

  root.updateMatrixWorld(true)
  for (let i = 0; i < grown.length; i += JOINTS.length) {
    const [upper, lower, end] = grown.slice(i, i + JOINTS.length)
    root.add(upper.bone, lower.bone, end.bone)
    root.updateMatrixWorld(true)
    lower.bone.attach(end.bone)
    upper.bone.attach(lower.bone)
    bone(upper.parent).attach(upper.bone)
  }
  root.updateMatrixWorld(true)
  for (const { mesh } of flesh) {
    const fromBind = bindMatrix(mesh).invert()
    const inverses = mesh.skeleton.boneInverses.map((inverse) => inverse.clone().multiply(fromBind))
    const added = grown.map(({ bone: { matrixWorld } }) => matrixWorld.clone().invert())
    mesh.geometry = (isBody(mesh) ? cloth : skin).build()
    mesh.bind(new THREE.Skeleton([...mesh.skeleton.bones, ...grown.map((entry) => entry.bone)], [...inverses, ...added]), new THREE.Matrix4())
  }
  return root
}

function hangRags(cloth: Sheet, corners: readonly Corner[]) {
  const back = corners.filter(({ at: { y, z } }) => z < -0.07 && y > 0.93 && y < 1.42)
  for (let rag = 0; rag < RAGS.count; rag++) {
    const { at, grip } = back[Math.floor(((rag * 0.618) % 1) * back.length)]
    const length = THREE.MathUtils.lerp(RAGS.shortest, RAGS.longest, (rag * 0.37) % 1)
    const turn = rag * 2.4
    const rows = Array.from({ length: 5 }, (_, row) => {
      const share = row / 4
      const width = RAGS.width * (1 - share * 0.75) * (row % 2 ? 1 : 0.7)
      return [-1, 1].map((edge) => {
        const across = edge * width
        const spot = at.clone().add(new THREE.Vector3(Math.cos(turn) * across + Math.sin(share * 3 + rag) * 0.03, Math.sin(turn) * across + Math.cos(share * 4 + rag) * 0.03, 0.04 - length * share))
        return cutFrom(suit, { at: spot, normal: new THREE.Vector3(-Math.sin(turn), Math.cos(turn), -0.4).normalize(), uv: crumb, grip }, undefined, (1 - share) * 0.3)
      })
    })
    const points = rows.map((row) => row.map((corner) => cloth.add(corner)))
    for (let row = 0; row < 4; row++) {
      const [[a, b], [c, d]] = [points[row], points[row + 1]]
      cloth.face(a, b, c, b, d, c, a, c, b, b, c, d)
    }
  }
}

function handTurn(fingers: THREE.Vector3[] | null, wrist: THREE.Vector3, side: Side) {
  if (!fingers) return new THREE.Quaternion()
  const [middle, index, little] = fingers
  const ahead = middle.clone().sub(wrist).normalize()
  const across = index.clone().sub(little)
  const palm = (side === 'L' ? ahead.clone().cross(across) : across.clone().cross(ahead)).normalize()
  const back = palm.negate()
  const beside = back.clone().cross(ahead).normalize()
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(beside, back, ahead)).invert()
}

function growBone(sheet: Sheet, base: THREE.Vector3, [upper, lower]: Limb['lengths'], slot: number, { girth, from }: (typeof BONES)[keyof typeof BONES], finish: Place) {
  const { rings, sides } = TUBE
  const rows = Array.from({ length: rings + 1 }, (_, ring) => {
    const share = THREE.MathUtils.lerp(from, 1, ring / rings)
    const thickness = 0.021 + 0.02 * Math.exp(-((share / 0.055) ** 2)) + 0.012 * Math.exp(-(((share - 0.28) / 0.2) ** 2)) + 0.007 * Math.exp(-(((share - 0.96) / 0.06) ** 2))
    const bent = clamp(0.5 - share * 6, 0, 1)
    return Array.from({ length: sides + 1 }, (_, sector) => {
      const angle = (sector / sides) * TAU
      const normal = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle))
      const out = normal.clone().multiply(new THREE.Vector3(1.25, 1, 0.85)).multiplyScalar(thickness * girth)
      const at = base.clone().add(out).setY(base.y - upper - lower * share)
      return sheet.add(finish({ at, normal, uv: crumb, grip: bent > 0 ? [[slot, bent], [slot + 1, 1 - bent]] : [[slot + 1, 1]] }))
    })
  })
  for (let ring = 0; ring < rings; ring++) {
    for (let sector = 0; sector < sides; sector++) {
      const [a, b, c, d] = [rows[ring][sector], rows[ring][sector + 1], rows[ring + 1][sector], rows[ring + 1][sector + 1]]
      sheet.face(a, b, c, b, d, c)
    }
  }
}
