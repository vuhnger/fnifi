import * as THREE from 'three'
import { createSmoothGeometry } from '../engine/geometry.ts'

const { lerp, smoothstep } = THREE.MathUtils
const LOCKS = 190
const CLUMP = 5
const JOINTS = 18
const PARTING = [0.5, -0.12] as const
export const HAIR = new THREE.Color(0.012, 0.01, 0.009)

export type Skull = { centre: THREE.Vector3; radii: THREE.Vector3 }

export function measureSkull(skin: THREE.Vector3[], brow: number): Skull {
  const cap = skin.filter(({ y }) => y > brow)
  const box = new THREE.Box3().setFromPoints(cap)
  const centre = box.getCenter(new THREE.Vector3()).setY(brow)
  const radii = box.max.clone().sub(centre)
  const bulge = Math.max(...cap.map((point) => point.clone().sub(centre).divide(radii).length()))
  return { centre, radii: radii.multiply(new THREE.Vector3(bulge, 1.03, bulge)) }
}

const scatter = (seed: number) => Math.abs((Math.sin(seed * 127.1 + 11.7) * 43758.5453) % 1)

function combLock({ centre, radii }: Skull, index: number, clear: (point: THREE.Vector3) => void) {
  const side = index % 2 ? 1 : -1
  const clump = Math.floor(index / 2 / CLUMP)
  const share = (Math.floor(index / 2) + 0.5) / (LOCKS / 2)
  const gathered = ((clump + 0.5) * CLUMP) / (LOCKS / 2)
  const comb = (place: number) => lerp(PARTING[side > 0 ? 0 : 1], 3.12, place)
  const isFront = comb(gathered) < 1.7
  const length = 0.27 + 0.13 * scatter(clump + side * 40) + 0.06 * scatter(index)
  const width = 0.0065 + 0.004 * scatter(index + 300)
  const lift = 0.006 * scatter(index + 600)
  const spine = Array.from({ length: JOINTS + 1 }, (_, joint) => {
    const run = joint / JOINTS
    const over = Math.min(1, run / 0.4)
    const fall = Math.max(0, run - 0.4) / 0.6
    const place = lerp(share, gathered, 0.75 * fall) + 0.012 * (scatter(index + 900) - 0.5)
    const drop = smoothstep(fall * length, 0.03, 0.13)
    const combed = comb(place)
    const turn = side * lerp(combed, isFront ? combed * 0.68 : Math.PI - (Math.PI - combed) * 0.68, drop)
    const root = new THREE.Vector2(side * 0.03, Math.cos(turn) * 0.7)
    const flat = root.lerp(new THREE.Vector2(Math.sin(turn), Math.cos(turn)), over ** 0.8)
    const y = centre.y + (radii.y + lift) * Math.sqrt(Math.max(0, 1 - flat.lengthSq())) - fall * length
    const sway = 0.006 * Math.sin(y * 34 + clump * 2.1) * fall
    const point = new THREE.Vector3(centre.x + flat.x * (radii.x + lift) + sway, y, centre.z + flat.y * (radii.z + lift) + sway)
    clear(point)
    return point
  })
  return createLock(spine, centre, width)
}

function createLock(spine: THREE.Vector3[], centre: THREE.Vector3, width: number) {
  const [positions, uvs, indices]: number[][] = [[], [], []]
  spine.forEach((point, joint) => {
    const along = spine[Math.min(joint + 1, JOINTS)]!.clone().sub(spine[Math.max(joint - 1, 0)]!).normalize()
    const outward = point.clone().sub(centre).setY(Math.max(0, point.y - centre.y)).normalize()
    const across = along.clone().cross(outward).normalize()
    const half = width * (1 - (joint / JOINTS) ** 5 * 0.95)
    for (const [aside, rise] of [[-1, 0], [0, 0.35], [1, 0]] as const) {
      positions.push(...point.clone().addScaledVector(across, aside * half).addScaledVector(outward, rise * half))
      uvs.push(aside, joint / JOINTS)
    }
    if (joint === 0) return
    const at = joint * 3
    for (const strip of [0, 1]) indices.push(at + strip, at + strip - 3, at + strip - 2, at + strip, at + strip - 2, at + strip + 1)
  })
  return createSmoothGeometry({ positions, uvs, indices })
}

export const combHair = (skull: Skull, clear: (point: THREE.Vector3) => void) => Array.from({ length: LOCKS }, (_, index) => ({
  geometry: combLock(skull, index, clear),
  base: HAIR.clone().multiplyScalar(0.5 + 1.1 * scatter(index + 1200)),
}))
