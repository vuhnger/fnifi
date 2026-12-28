import * as THREE from 'three'
import { TAU } from '../../../../shared/common/math.ts'
import { type Cloth, type Corner, type Grip, type Sheet, crumb, cutCorner } from './sheet.ts'

type Hide = { cloth: Cloth; hair?: { perMetre: number; length: number; tint: THREE.Color }; mark?: THREE.Color }
export type Husk = Hide & { isPointed: boolean }
export type Hind = Hide & { size: readonly [x: number, y: number, z: number]; rise: number }
type Skin = (along: number, angle: number) => Pick<Corner, 'at' | 'normal' | 'grip'>

const HUSK = { rings: 22, sides: 9, blend: 0.05, claw: 0.06 }
const HIND = { rings: 18, sides: 24, top: 0.86, sink: 0.12 }
const HAIR_WIDTH = 0.0019
const SCATTER = [0.754878, 0.56984]
const { lerp, smoothstep } = THREE.MathUtils

const bump = (at: number, middle: number, width: number) => Math.exp(-(((at - middle) / width) ** 2))

function wrap(sheet: Sheet, skin: Skin, rings: number, sectors: number, finish: (corner: Corner, along: number) => Corner) {
  const rows = Array.from({ length: rings + 1 }, (_, ring) =>
    Array.from({ length: sectors + 1 }, (_, sector) => sheet.add(finish({ ...skin(ring / rings, (sector / sectors) * TAU), uv: crumb }, ring / rings))))
  for (let ring = 0; ring < rings; ring++) {
    for (let sector = 0; sector < sectors; sector++) {
      const [a, b, c, d] = [rows[ring][sector], rows[ring][sector + 1], rows[ring + 1][sector], rows[ring + 1][sector + 1]]
      sheet.face(a, b, c, b, d, c)
    }
  }
}

function growHair(sheet: Sheet, skin: Skin, span: number, { cloth, hair }: Hide, spread = (share: number) => share * 0.97) {
  if (!hair) return
  for (let i = 0; i < hair.perMetre * span; i++) {
    const { at, normal, grip } = skin(spread((i * SCATTER[0]) % 1), ((i * SCATTER[1]) % 1) * TAU)
    const length = hair.length * lerp(0.45, 1, (i * 0.37) % 1)
    const beside = new THREE.Vector3(-normal.z, 0, normal.x).normalize().multiplyScalar(HAIR_WIDTH)
    const tip = at.clone().addScaledVector(normal, length).add(new THREE.Vector3(Math.sin(i * 1.7) * 0.2, -0.55, Math.cos(i * 2.3) * 0.2).multiplyScalar(length))
    const tint = hair.tint.clone().multiplyScalar(lerp(0.5, 1.5, (i * 0.73) % 1))
    sheet.face(...[at.clone().add(beside), at.clone().sub(beside), tip].map((spot) => sheet.add(cutCorner({ ...cloth, tint }, { at: spot, normal, uv: crumb, grip }))))
  }
}

export function growHusk(sheet: Sheet, base: THREE.Vector3, [upper, lower]: readonly [number, number], slot: number, girth: number, hide: Husk) {
  const whole = upper + lower + (hide.isPointed ? HUSK.claw : 0)
  const knee = upper / whole
  const skin: Skin = (along, angle) => {
    const plump = 0.034 * (1 - along * 0.55) + 0.016 * bump(along, knee * 0.5, 0.16) + 0.012 * bump(along, knee, 0.035) + 0.007 * bump(along, lerp(knee, 1, 0.5), 0.03)
    const radius = girth * plump * (hide.isPointed ? lerp(1, 0.04, smoothstep(along, lerp(knee, 1, 0.3), 1)) : 1)
    const normal = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle))
    const bent = smoothstep(along, knee - HUSK.blend, knee + HUSK.blend)
    const grip = ([[slot, 1 - bent], [slot + 1, bent]] as Grip).filter(([, weight]) => weight > 0.01)
    return { at: base.clone().addScaledVector(normal, radius).setY(base.y - whole * along), normal, grip }
  }
  wrap(sheet, skin, HUSK.rings, HUSK.sides, (corner) => cutCorner(hide.cloth, corner, base))
  growHair(sheet, skin, whole, hide)
}

export function growHind(sheet: Sheet, { size: [x, y, z], rise, ...hide }: Hind, pelvis: number) {
  const center = new THREE.Vector3(0, HIND.top - y + HIND.sink, rise)
  const skin: Skin = (along, angle) => {
    const polar = along * Math.PI
    const width = Math.sin(polar) * (1 - 0.22 * Math.cos(polar))
    const out = new THREE.Vector3(Math.cos(angle) * width, Math.cos(polar), Math.sin(angle) * width)
    return { at: out.clone().multiply(new THREE.Vector3(x, y, z)).add(center), normal: out.clone().divide(new THREE.Vector3(x, y, z)).normalize(), grip: [[pelvis, 1]] }
  }
  const isMarked = ({ at }: Corner, along: number) => at.z < rise && Math.abs(at.x) < x * (0.1 + Math.abs(along - 0.55) * 1.5) && Math.abs(along - 0.55) < 0.2
  wrap(sheet, skin, HIND.rings, HIND.sides, (corner, along) => cutCorner({ ...hide.cloth, tint: hide.mark && isMarked(corner, along) ? hide.mark : hide.cloth.tint }, corner, center))
  growHair(sheet, skin, y * 8, hide, (share) => Math.acos(1 - 2 * share) / Math.PI)
}
