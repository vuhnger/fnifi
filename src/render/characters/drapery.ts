import * as THREE from 'three'
import { TAU } from '../../../shared/common/math.ts'
import { UP } from '../engine/geometry.ts'
import type { Side } from './limb.ts'

const { smoothstep } = THREE.MathUtils

export const across = (angle: number) => new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle))
export const ring = (y: number, z = 0, x = 0) => (angle: number) => ({ origin: new THREE.Vector3(x, y, z), out: across(angle), axis: UP })
export const isTrunk = (part: string) => /Pelvis|Spine|Neck|Clavicle|Thigh/.test(part)
export const isSkull = (_: string, at: THREE.Vector3) => at.y > 1.685 && Math.abs(at.x) < 0.2
export const isArm = (side: Side) => (part: string) => [`${side}_UpperArm`, `${side}_Forearm`, `${side}_Hand`, `${side}_Clavicle`].includes(part)

export function smooth(radii: number[][], rounds: number, isClosed = true) {
  for (let round = 0; round < rounds; round++) {
    const before = radii.map((row) => [...row])
    before.forEach((row, i) => row.forEach((radius, j) => {
      const left = isClosed ? row.at(j - 1)! : row[Math.max(0, j - 1)]
      const right = isClosed ? row[(j + 1) % row.length] : row[Math.min(row.length - 1, j + 1)]
      const above = before[Math.max(0, i - 1)][j]
      const below = before[Math.min(before.length - 1, i + 1)][j]
      radii[i][j] = radius * 0.4 + (left + right + above + below) * 0.15
    }))
  }
}

export function widenDownwards(radii: number[][], from: number) {
  for (let i = from; i < radii.length; i++) radii[i] = radii[i].map((radius, j) => Math.max(radius, radii[i - 1][j]))
}

export const offset = (radii: number[][], by: (along: number, angle: number) => number) =>
  radii.forEach((row, i) => row.forEach((_, j) => (row[j] += by(i / (radii.length - 1), (j / row.length) * TAU))))

export function alongArm([shoulder, elbow, wrist]: THREE.Vector3[]) {
  const upper = elbow.clone().sub(shoulder).normalize()
  const lower = wrist.clone().sub(elbow).normalize()
  const head = shoulder.clone().addScaledVector(upper, -0.075)
  const bend = head.distanceTo(elbow) / (head.distanceTo(elbow) + elbow.distanceTo(wrist))
  return (along: number, angle: number) => {
    const origin = along < bend ? head.clone().lerp(elbow, along / bend) : elbow.clone().lerp(wrist, (along - bend) / (1 - bend))
    const axis = upper.clone().lerp(lower, smoothstep(along, bend - 0.15, bend + 0.15)).normalize()
    const first = new THREE.Vector3(0, 0, 1).addScaledVector(axis, -axis.z).normalize()
    const out = first.clone().multiplyScalar(Math.cos(angle)).addScaledVector(axis.clone().cross(first), Math.sin(angle))
    return { origin, out, axis }
  }
}

export function swingWithLegs(at: THREE.Vector3, held: Map<number, number>, index: (bone: string) => number) {
  if (at.y > 0.98) return held
  const legs = smoothstep(0.98 - at.y, 0, 0.3) * 0.8
  const shin = smoothstep(0.62 - at.y, 0, 0.26) * 0.4
  const left = smoothstep(at.x, -0.22, 0.22)
  return new Map([
    [index('Pelvis'), 1 - legs],
    [index('L_Thigh'), legs * left * (1 - shin)],
    [index('R_Thigh'), legs * (1 - left) * (1 - shin)],
    [index(left > 0.5 ? 'L_Calf' : 'R_Calf'), legs * shin * Math.abs(left * 2 - 1)],
  ])
}
