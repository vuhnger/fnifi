import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { at, merged, painted, rod } from '../../engine/shapes.ts'
import { type Triple, ball, blend, carve, createSurface, limb, mirrored } from './field.ts'
import { type CoatAt, dress } from './fur.ts'

const { smoothstep } = THREE.MathUtils
const BROWN = new THREE.Color(0x7b6246)
const BLACK = new THREE.Color(0x18120d)
const WHITE = new THREE.Color(0xaaa192)
const SKIN = new THREE.Color(0x8a544b)
const EAR_SKIN = new THREE.Color(0x4b2f29)
const EYE: Triple = [0.0205, 0.033, 0.0475]
const NOSE = at(0, 0.0135, 0.0755)
const EAR = { radius: 0.0265, height: 0.05, sides: 18, rows: 7 }

export const NECK: Triple = [0, 0.292, 0.078]

const within = (value: number, from: number, to: number) => smoothstep(value, Math.min(from, to), Math.max(from, to))
const tabby = (wave: number, white: number) => BROWN.clone().lerp(BLACK, smoothstep(Math.sin(wave), -0.05, 0.75) * 0.9).lerp(WHITE, white)

const bodyCoat: CoatAt = ({ x, y, z }) => {
  const swirl = Math.sin(x * 31 + y * 17) * 0.9 + Math.sin(z * 43 - y * 23) * 0.7
  const bib = within(z, 0.045, 0.075) * (1 - within(Math.abs(x), 0.026, 0.05)) * within(y, 0.09, 0.13)
  const socks = 1 - within(y, 0.03, 0.055)
  const isTail = Math.hypot(x, z) > 0.14 && y < 0.06
  return {
    color: tabby((y * 0.75 - z) * 112 + swirl, isTail ? 0 : Math.max(bib, socks * within(z, 0, 0.03))),
    length: isTail ? 0.013 : 0.004 + 0.013 * within(y, 0.03, 0.12),
  }
}

const headCoat: CoatAt = ({ x, y, z }) => {
  const side = Math.abs(x)
  const nose = Math.hypot(x, y - NOSE.y, z - NOSE.z)
  const eye = Math.hypot(side - EYE[0], y - EYE[1], z - EYE[2])
  const muzzle = within(z, 0.038, 0.054) * (1 - within(y, 0.012, 0.028)) + (1 - within(side, 0.004, 0.012)) * within(z, 0.04, 0.06) * (1 - within(y, 0.035, 0.06))
  const chin = 1 - within(y, -0.03, -0.008)
  const wave = y > 0.04 ? side * 330 + z * 40 : (y - side * 0.5) * 230 + z * 60
  const color = tabby(wave, Math.min(1, Math.max(muzzle, chin * within(z, 0, 0.03))))
  color.lerp(WHITE, (1 - within(Math.abs(eye - 0.019), 0, 0.004)) * 0.25).lerp(BLACK, 1 - within(eye, 0.0125, 0.0155)).lerp(SKIN, 1 - within(nose, 0.0055, 0.0085))
  return { color, length: 0.0085 * within(eye, 0.013, 0.03) * within(nose, 0.006, 0.05) + 0.004 * within(side, 0.03, 0.045) }
}

export const createBody = () => {
  const torso = blend(
    0.05,
    ball([0, 0.088, -0.085], [0.08, 0.086, 0.092]),
    limb([0, 0.115, -0.065], [0, 0.205, 0.025], 0.072, 0.058),
    ball([0, 0.195, 0.045], [0.054, 0.062, 0.05]),
    limb([0, 0.23, 0.045], [NECK[0], NECK[1] + 0.012, NECK[2]], 0.046, 0.036),
  )
  const legs = mirrored(blend(
    0.018,
    ball([0.064, 0.074, -0.045], [0.036, 0.066, 0.076]),
    limb([0.066, 0.019, -0.03], [0.07, 0.017, 0.045], 0.018, 0.017),
    limb([0.034, 0.185, 0.055], [0.031, 0.03, 0.09], 0.026, 0.0155),
    ball([0.031, 0.017, 0.103], [0.0185, 0.016, 0.025]),
  ))
  const tail = blend(0.01, limb([0, 0.04, -0.15], [0.1, 0.022, -0.155], 0.017, 0.015), limb([0.1, 0.022, -0.155], [0.158, 0.02, -0.07], 0.015, 0.014), limb([0.158, 0.02, -0.07], [0.15, 0.02, 0.045], 0.014, 0.012))
  return dress(createSurface(blend(0.024, torso, legs, tail), [-0.13, -0.012, -0.2], [0.2, 0.35, 0.15], 0.0125), bodyCoat)
}

function createEar(side: number) {
  const ear = new THREE.CylinderGeometry(0.002, EAR.radius, EAR.height, EAR.sides, EAR.rows, true)
  const { position } = ear.attributes
  const isInner = Array.from({ length: position.count }, (_, i) => position.getZ(i) > 0.0005)
  for (let i = 0; i < position.count; i++) {
    const rise = position.getY(i) / EAR.height + 0.5
    const bulge = 1 + Math.sin(rise * Math.PI) * 0.22
    position.setXYZ(i, position.getX(i) * bulge, position.getY(i), position.getZ(i) * (isInner[i] ? -0.32 : 0.55) * bulge)
  }
  ear.computeVertexNormals()
  ear.deleteAttribute('uv')
  let vertex = 0
  dress(ear, ({ x, y }) => {
    if (!isInner[vertex++]) return { color: BLACK.clone().lerp(BROWN, 0.35), length: 0.0035 }
    const rim = within(Math.abs(x) / (EAR.radius * (0.55 - y / EAR.height)), 0.5, 0.95)
    return { color: EAR_SKIN.clone().lerp(BROWN, rim * 0.7), length: 0.001 + 0.009 * rim * (0.5 - y / EAR.height) }
  })
  return ear.rotateZ(-side * 0.42).rotateY(side * 0.45).rotateX(-0.12).translate(side * 0.0345, 0.075, -0.004)
}

export const createHead = () => {
  const skull = blend(
    0.02,
    ball([0, 0.032, 0.008], [0.044, 0.038, 0.046]),
    mirrored(ball([0.021, 0.016, 0.028], [0.025, 0.022, 0.026])),
    limb([0, 0.044, 0.038], [0, 0.017, 0.067], 0.0135, 0.0075),
    limb([0, 0.012, -0.01], [0, -0.024, -0.014], 0.036, 0.034),
  )
  const muzzle = blend(0.009, skull, mirrored(ball([0.0095, 0.0055, 0.059], [0.0125, 0.0095, 0.0145])))
  const face = createSurface(carve(muzzle, mirrored(ball(EYE, [0.0116, 0.008, 0.012]))), [-0.075, -0.07, -0.07], [0.075, 0.09, 0.095], 0.0065)
  return mergeGeometries([dress(face, headCoat), createEar(-1), createEar(1)])
}

export const createJaw = () =>
  dress(createSurface(ball([0, -0.0055, 0.018], [0.0105, 0.0055, 0.0195]), [-0.02, -0.02, -0.01], [0.02, 0.01, 0.05], 0.003), () => ({ color: WHITE, length: 0.0025 }))

export const createMouth = () => painted(new THREE.SphereGeometry(1, 14, 10).scale(0.0092, 1, 0.0165), 0x1d0506)

export function createFace() {
  const parts = [rod(0x24120f, at(0, 0.0105, 0.0752), at(0, 0.0015, 0.0738), 0.0006, 0.0005, 5)]
  for (const side of [-1, 1]) {
    const eye = (geometry: THREE.BufferGeometry, color: number) => painted(geometry.rotateX(Math.PI / 2).rotateY(side * 0.3).translate(side * EYE[0], EYE[1], EYE[2] - 0.0022), color)
    parts.push(
      eye(new THREE.SphereGeometry(0.0112, 20, 14), 0x1c150c),
      eye(new THREE.SphereGeometry(0.01135, 24, 8, 0, Math.PI * 2, 0, 1.05), 0x453f17),
      eye(new THREE.SphereGeometry(0.0115, 24, 8, 0, Math.PI * 2, 0, 0.72), 0x020202),
      rod(0xd8cfb8, at(side * 0.0068, 0.0015, 0.0635), at(side * 0.0064, -0.0055, 0.0645), 0.0012, 0.0002, 6),
    )
    for (let i = 0; i < 7; i++) {
      const root = at(side * (0.013 + (i % 2) * 0.004), 0.004 + (i % 4) * 0.0025, 0.064)
      parts.push(rod(0xb9b3a6, root, root.clone().add(at(side * (0.045 + (i % 3) * 0.008), -0.012 + i * 0.0045, -0.004 - (i % 2) * 0.012)), 0.00035, 0.0001, 3))
    }
  }
  return merged(parts)
}
