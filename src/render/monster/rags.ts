import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { TAU } from '../../../shared/common/math.ts'
import type { Creature } from './creature.ts'
import { across, alongArm, isArm, isTrunk, offset, ring, smooth, swingWithLegs } from '../characters/drapery.ts'
import { Tailor } from './garment.ts'
import { merged, rod } from '../engine/shapes.ts'
import { bindMatrix } from '../characters/skin.ts'
import { FABRIC, FABRIC_STEP, WHOLE, threadAt } from './threadbare.ts'
import type { Side } from '../characters/limb.ts'

type Joints = THREE.Vector3[]

export const BLAZER = 0x4b4438
const JUMPER = 0x343b31
const HOODIE = 0x3b3e40
export const TROUSERS = 0x3f3d39
const STRING = 0x5c5445
const CARRIER = 0x8d8f86

const COLLAR = 0.1
const NAPE = 1.545
const WAIST = 0.955
const CHEST = 1.08
const CHEST_ROWS = 19
const LAPEL = 3
const FOLD = 0.018
const SHOULDER = 0.175

const { clamp, lerp, smoothstep } = THREE.MathUtils
const lefts = { L: 1, R: -1 }

const weave = (fabric: number, edge: (along: number, angle: number) => number = () => WHOLE) =>
  (along: number, angle: number): [number, number] => threadAt(fabric, angle, edge(along, angle))

const hemAt = (angle: number) => 0.36 + 0.045 * Math.sin(angle + 0.2) + 0.02 * Math.sin(angle * 5)

function hang(y: number, angle: number) {
  const loose = smoothstep(1.53 - y, 0, 0.12)
  const skirt = smoothstep(1.08 - y, 0, 0.36)
  const flare = smoothstep(0.9 - y, 0, 0.5) * 0.05
  const folds = Math.sin(angle * 7 + y * 5) * 0.6 + Math.sin(angle * 4 + 1.3 - y * 9) * 0.5 + Math.sin(angle * 13 + y * 11) * 0.25
  const slump = Math.exp(-(((y - 1.0) / 0.07) ** 2)) * 0.014
  return 0.012 + loose * 0.022 + slump + flare + skirt * 0.045 + folds * (0.006 * loose + skirt * 0.013)
}

function widenBelow(radii: number[][], heightAt: (i: number) => number) {
  for (let i = 1; i < radii.length; i++) if (heightAt(i) < 0.95) radii[i] = radii[i].map((radius, j) => Math.max(radius, radii[i - 1][j]))
}

function drapeCoat(tailor: Tailor) {
  const rows = 29
  const columns = 42
  const heightAt = (along: number, angle: number) => {
    const row = along * (rows - 1)
    if (row < 1) return NAPE - 0.045 - 0.035 * smoothstep(Math.cos(angle), 0.55, 0.95) + 0.006 * Math.sin(angle * 9)
    if (row <= CHEST_ROWS) return lerp(NAPE - 0.02 * Math.cos(angle), CHEST, (row - 1) / (CHEST_ROWS - 1))
    return lerp(CHEST, hemAt(angle), (row - CHEST_ROWS) / (rows - 1 - CHEST_ROWS))
  }
  const gapAt = (y: number, side: number) => 0.2 + 0.3 * smoothstep(y, 1.12, 1.5) + 0.24 * smoothstep(1.12 - y, 0, 0.5) + side * 0.07
  const lapelAt = (y: number) => 0.05 + 0.42 * smoothstep(y, 1.06, 1.38) - 0.2 * smoothstep(y, 1.4, 1.46)
  const turnedAt = (j: number) => {
    const from = LAPEL - Math.min(j, columns - 1 - j)
    return (from < 0 ? from + 1 : from) / LAPEL
  }
  const getAngle = (along: number, share: number) => {
    const y = heightAt(along, 0)
    const j = Math.round(share * (columns - 1))
    const [left, right] = [gapAt(y, 1), TAU - gapAt(y, -1)]
    if (turnedAt(j) > 0) return j < LAPEL ? left + lapelAt(y) * turnedAt(j) : right - lapelAt(y) * turnedAt(j)
    return lerp(left, right, clamp((j - LAPEL - 1) / (columns - 3 - LAPEL * 2), 0, 1))
  }
  tailor.drape({
    color: BLAZER,
    rows,
    columns,
    to: 1,
    holds: isTrunk,
    frame: (along, share) => {
      const angle = getAngle(along, share)
      return ring(heightAt(along, angle))(angle)
    },
    shape: (radii) => {
      widenBelow(radii, (i) => heightAt(i / (rows - 1), Math.PI))
      smooth(radii, 4, false)
      radii.forEach((row, i) => row.forEach((radius, j) => {
        const along = i / (rows - 1)
        const angle = getAngle(along, j / (columns - 1))
        const y = heightAt(along, angle)
        const open = smoothstep(NAPE - y, 0, 0.1)
        const collar = COLLAR + 0.02 * Math.cos(angle)
        row[j] = Math.max(collar, lerp(collar, Math.min(radius, SHOULDER), open)) + hang(y, angle) + FOLD * smoothstep(turnedAt(j), -0.7, 0.35)
      }))
      for (const row of radii) for (const fold of [LAPEL, columns - 2 - LAPEL]) row[fold] = row[fold + 1] = Math.max(row[fold], row[fold + 1])
      radii[0] = radii[1].map((radius, j) => Math.max(radius + 0.03, radii[2][j] + 0.012))
    },
    grip: swingWithLegs,
    weave: (along, share) => {
      const angle = getAngle(along, share)
      return weave(FABRIC.tweed, () => (along === 0 ? WHOLE : heightAt(along, angle) - hemAt(angle)))(along, angle)
    },
  })
  tailor.drape({
    color: BLAZER,
    rows: 4,
    columns: 5,
    from: -1.25,
    to: -0.72,
    holds: isTrunk,
    frame: (along, angle) => ring(0.965 - along * 0.15 - (angle + 1.25) * 0.16)(angle),
    shape: (radii) => radii.forEach((row, i) => row.forEach((radius, j) => (row[j] = radius + hang(0.95, -1) + 0.022 + (i / 3) * (0.012 + j * 0.011)))),
    grip: swingWithLegs,
    weave: weave(FABRIC.tweed, (along) => (1 - along) * 0.15),
  })
}

function drapeJumper(tailor: Tailor) {
  const hem = (angle: number) => 0.985 - 0.03 * Math.sin(angle * 1.4 + 0.6)
  tailor.drape({
    color: JUMPER,
    rows: 13,
    columns: 15,
    from: -1.1,
    to: 1.1,
    holds: isTrunk,
    frame: (along, angle) => ring(lerp(1.53, hem(angle), along))(angle),
    shape: (radii) => {
      smooth(radii, 2, false)
      radii.forEach((row, i) => row.forEach((radius, j) => {
        const along = i / 12
        const sag = smoothstep(along, 0.55, 0.85) * 0.03 * Math.cos(j / 7 - 1) ** 2 - smoothstep(along, 0.9, 1) * 0.012
        row[j] = Math.max(0.085, Math.min(radius, lerp(0.09, 0.4, smoothstep(along, 0, 0.12)))) + 0.006 + sag + 0.005 * Math.sin(j * 1.7 + i * 0.9)
      }))
    },
    grip: swingWithLegs,
    weave: weave(FABRIC.knit, (along) => (1 - along) * 0.6),
  })
}

function drapeSleeves(tailor: Tailor, [shoulder, elbow, wrist]: Joints, side: Side) {
  const end = wrist.clone().addScaledVector(wrist.clone().sub(elbow).normalize(), side === 'L' ? 0.035 : -0.055)
  const holds = isArm(side)
  tailor.drape({
    color: BLAZER,
    rows: 18,
    columns: 14,
    holds,
    frame: alongArm([shoulder, elbow, end]),
    reach: 0.025,
    shape: (radii) => {
      smooth(radii, 2)
      radii.forEach((row, i) => row.forEach((radius, j) => (row[j] = Math.min(Math.max(radius, 0.045), 0.1) * lerp(0.45, 1, smoothstep(i, 0, 4)))))
      offset(radii, (along, angle) => {
        const bunched = Math.sin(along * 44 + Math.sin(angle + 0.6) * 1.8) * smoothstep(along, 0.3, 0.75)
        const padded = Math.exp(-(((along - 0.14) / 0.1) ** 2)) * 0.012
        return 0.02 * smoothstep(along, 0, 0.15) + padded + 0.01 * Math.sin(angle * 2 + along * 7) + bunched * 0.009 + smoothstep(along, 0.85, 1) * 0.008
      })
    },
    weave: weave(FABRIC.tweed, (along) => (1 - along) * 0.62),
  })
  const cuff = wrist.clone().addScaledVector(wrist.clone().sub(elbow).normalize(), side === 'L' ? 0.06 : 0.02)
  const frame = alongArm([shoulder, elbow, cuff])
  tailor.drape({
    color: JUMPER,
    rows: 4,
    columns: 10,
    holds,
    frame: (along, angle) => frame(lerp(0.88, 1, along), angle),
    reach: 0.02,
    shape: (radii) => radii.forEach((row, i) => row.forEach((radius, j) => (row[j] = Math.min(radius, 0.055) + 0.007 + 0.003 * Math.sin(j * 2 + i)))),
    weave: weave(FABRIC.knit, (along) => (1 - along) * 0.13),
  })
}

function drapeTrousers(tailor: Tailor, legs: Record<Side, Joints>) {
  tailor.drape({
    color: TROUSERS,
    rows: 5,
    columns: 24,
    holds: (part, at) => /Pelvis|Thigh|Spine$/.test(part) && at.y < 1.06,
    frame: (along, angle) => ring(lerp(1.02, 0.79, along))(angle),
    shape: (radii) => {
      smooth(radii, 1)
      offset(radii, (along, angle) => 0.004 + 0.014 * smoothstep(along, 0.2, 0.45) - (0.03 + 0.05 * Math.cos(angle) ** 4) * smoothstep(along, 0.5, 1) + 0.004 * Math.sin(angle * 11) * (1 - along))
    },
    grip: swingWithLegs,
    weave: weave(FABRIC.twill),
  })
  for (const side of ['L', 'R'] as const) {
    const [thigh, calf, foot] = legs[side]
    const hem = side === 'L' ? 0.035 : 0.085
    const heightAt = (along: number, angle: number) => lerp(0.9, hem + 0.02 * Math.sin(angle * 2 + lefts[side]), along)
    const getMiddle = (y: number) => (y > calf.y ? calf.clone().lerp(thigh, (y - calf.y) / (thigh.y - calf.y)) : foot.clone().lerp(calf, (y - foot.y) / (calf.y - foot.y)))
    tailor.drape({
      color: TROUSERS,
      rows: 17,
      columns: 14,
      holds: (part, at) => (part.startsWith(`${side}_`) && /Thigh|Calf|Foot/.test(part) && at.z < 0.09) || (part === 'Pelvis' && at.x * lefts[side] > 0),
      frame: (along, angle) => {
        const y = heightAt(along, angle)
        const { x, z } = getMiddle(y)
        return ring(y, z, x)(angle)
      },
      shape: (radii) => {
        smooth(radii, 2)
        radii.forEach((row) => row.forEach((radius, j) => (row[j] = Math.max(0.05, Math.min(radius, 0.115)))))
        offset(radii, (along, angle) => {
          const pooled = smoothstep(along, 0.7, 0.97)
          const rolls = Math.sin(along * 58 + Math.sin(angle + lefts[side]) * 1.9) * pooled * 0.012
          const folds = Math.sin(angle * 5 + along * 6 + lefts[side]) * 0.005
          return 0.004 + 0.024 * smoothstep(along, 0.1, 0.5) + pooled * 0.012 + rolls + folds
        })
      },
      weave: weave(FABRIC.twill, (along) => (1 - along) * 0.86),
    })
  }
  tailor.drape({
    color: STRING,
    rows: 4,
    columns: 18,
    from: -1.3,
    to: 1.3,
    holds: (part, at) => /Pelvis|Thigh|Spine$/.test(part) && at.y < 1.06,
    frame: (along, angle) => ring(WAIST - 0.012 * Math.cos(angle * 2) + 0.009 * Math.cos(along * TAU))(angle),
    shape: (radii) => offset(radii, (along) => 0.016 + 0.008 * Math.sin(along * TAU)),
    grip: swingWithLegs,
    weave: weave(FABRIC.plastic),
  })
  const knot = new THREE.Vector3(0.012, WAIST - 0.014, 0.18)
  const ends = [new THREE.Vector3(-0.022, 0.8, 0.19), new THREE.Vector3(0.045, 0.75, 0.2)]
  tailor.pin(merged([...ends.map((end) => rod(STRING, knot, end, 0.005, 0.004, 4)), rod(STRING, knot.clone().setX(-0.012), knot.clone().setX(0.034), 0.013, 0.011, 6)]), STRING, 'Pelvis', [FABRIC.plastic * FABRIC_STEP + 1, WHOLE])
}

function drapeHood(tailor: Tailor) {
  tailor.drape({
    color: HOODIE,
    rows: 8,
    columns: 24,
    holds: isTrunk,
    frame: (along, angle) => {
      const back = (1 - Math.cos(angle)) / 2
      const turn = along * TAU
      const reach = lerp(0.092, 0.115, back) + 0.012 * Math.sin(angle) ** 2
      const origin = across(angle).multiplyScalar(reach).setY(lerp(1.5, 1.525, back)).add(new THREE.Vector3(0, 0, 0.012))
      return { origin, out: across(angle).multiplyScalar(Math.cos(turn)).setY(-Math.sin(turn)) }
    },
    shape: (radii) => radii.forEach((row, i) => row.forEach((_, j) => {
      const angle = (j / row.length) * TAU
      const back = (1 - Math.cos(angle)) / 2
      row[j] = lerp(0.024, 0.05, back ** 2) * (1 + 0.24 * Math.sin(angle * 7 + i * 1.8) + 0.16 * Math.sin(angle * 3 - i))
    })),
    weave: weave(FABRIC.twill),
  })
}

function drapeCarrier(tailor: Tailor, [, , foot]: Joints) {
  tailor.drape({
    color: CARRIER,
    rows: 7,
    columns: 16,
    holds: (part) => part === 'L_Foot' || part === 'L_Toe0',
    frame: (along, angle) => ring(lerp(0.2, 0.006, along), lerp(foot.z, 0.05, smoothstep(along, 0.2, 0.7)), lerp(foot.x, 0.137, along))(angle),
    reach: 0.04,
    shape: (radii) => offset(radii, (along, angle) => 0.012 + (along < 0.2 ? 0.02 : 0) + 0.008 * Math.sin(angle * 5 + along * 9) + 0.005 * Math.sin(angle * 11 - along * 17)),
    weave: weave(FABRIC.plastic, (along) => along * 0.2),
  })
}

function cutRags(creature: Creature) {
  const tailor = new Tailor(creature)
  const listJoints = (side: Side, names: string[]) => names.map((name) => creature.bone(`${side}_${name}`).getWorldPosition(new THREE.Vector3()))
  const listLegJoints = (side: Side) => listJoints(side, ['Thigh', 'Calf', 'Foot'])
  drapeTrousers(tailor, { L: listLegJoints('L'), R: listLegJoints('R') })
  drapeJumper(tailor)
  drapeCoat(tailor)
  for (const side of ['L', 'R'] as const) drapeSleeves(tailor, listJoints(side, ['UpperArm', 'Forearm', 'Hand']), side)
  drapeHood(tailor)
  drapeCarrier(tailor, listLegJoints('L'))
  return tailor.sew()
}

const isCovered = ({ x, y, z }: THREE.Vector3) =>
  y > 0.15 && Math.abs(x) < 0.55 && (y < 1.54 || (y < 1.573 && Math.hypot(x, z - 0.018) > 0.08))

function bareParts({ geometry }: THREE.SkinnedMesh, toBind: THREE.Matrix4) {
  const bare = new THREE.BufferGeometry()
  for (const [name, isInteger] of [['position', false], ['normal', false], ['uv', false], ['skinIndex', true], ['skinWeight', false]] as const) {
    const source = geometry.getAttribute(name)
    const values = Array.from({ length: source.count * source.itemSize }, (_, i) => source.getComponent(Math.floor(i / source.itemSize), i % source.itemSize))
    bare.setAttribute(name, isInteger ? new THREE.Uint16BufferAttribute(values, source.itemSize) : new THREE.Float32BufferAttribute(values, source.itemSize))
  }
  const { position } = bare.attributes
  bare.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(position.count * 3).fill(1), 3))
  const covered = Array.from({ length: position.count }, (_, i) => isCovered(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(toBind)))
  const index = [...geometry.index!.array]
  bare.setIndex(index.filter((_, i) => !index.slice(i - (i % 3), i - (i % 3) + 3).every((vertex) => covered[vertex])))
  return bare
}

let outfit: THREE.BufferGeometry | undefined

export function wearRags(creature: Creature) {
  creature.root.traverse((mesh) => {
    if (!(mesh instanceof THREE.SkinnedMesh) || mesh.material.name !== 'body') return
    const toBind = bindMatrix(mesh)
    outfit ??= mergeGeometries([bareParts(mesh, toBind), cutRags(creature).applyMatrix4(toBind.clone().invert())])
    mesh.geometry = outfit
    Object.assign(mesh.material, { vertexColors: true, side: THREE.DoubleSide })
  })
}
