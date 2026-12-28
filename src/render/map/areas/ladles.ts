import * as THREE from 'three'
import { TAU } from '../../../../shared/common/math.ts'
import { LADLES } from '../../../../shared/map/furniture/roomDetails.ts'
import { at, getFloorLevel, merged, painted, rod } from '../../engine/shapes.ts'

const STEEL = 0x8f9496
const SPACING = 0.2
const RAIL_HEIGHT = 0.4

const createLadle = () => [
  rod(STEEL, at(0, RAIL_HEIGHT, 0), at(0, RAIL_HEIGHT - 0.05, 0.01), 0.003, 0.003, 5),
  rod(STEEL, at(0, RAIL_HEIGHT - 0.05, 0.01), at(0, 0, 0), 0.006, 0.008, 6),
  painted(new THREE.SphereGeometry(0.05, 12, 6, 0, TAU, Math.PI / 2, Math.PI / 2).translate(0, 0.01, 0.045), STEEL),
  painted(new THREE.SphereGeometry(0.047, 12, 6, 0, TAU, Math.PI / 2, Math.PI / 2).scale(-1, 1, 1).translate(0, 0.011, 0.045), 0x3c3f40),
]

export const createLadles = () => Array.from({ length: LADLES.count }, (_, index) =>
  merged(createLadle()).translate(LADLES.x + (index - (LADLES.count - 1) / 2) * SPACING, getFloorLevel(LADLES.floor) + LADLES.y, LADLES.z))
