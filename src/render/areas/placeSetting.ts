import * as THREE from 'three'
import { LAID_TABLE } from '../../../shared/roomDetails.ts'
import { at, merged, painted, rod, slab } from '../oddities/shapes.ts'

const PORCELAIN = 0xd9d6cc
const STEEL = 0x9a9c9e
const NAPKIN = 0xb9b4a4
const FROM_MIDDLE = 0.27
const SEAT_GAP = 0.8

const profile = (points: [number, number][]) => new THREE.LatheGeometry(points.map(([radius, y]) => new THREE.Vector2(radius, y)), 20)

const createSetting = () => [
  painted(profile([[0, 0], [0.08, 0], [0.123, 0.018], [0.12, 0.02], [0.075, 0.006], [0, 0.006]]), PORCELAIN),
  painted(profile([[0.026, 0], [0.036, 0.004], [0.038, 0.085], [0.034, 0.085], [0.032, 0.012], [0, 0.012]]).translate(0.15, 0, -0.15), PORCELAIN),
  slab(NAPKIN, -0.215, 0, -0.09, -0.145, 0.003, 0.09),
  slab(STEEL, -0.183, 0.003, -0.02, -0.176, 0.006, 0.09),
  slab(STEEL, -0.19, 0.003, -0.045, -0.169, 0.006, -0.02),
  ...[-0.189, -0.181, -0.173].map((x) => slab(STEEL, x, 0.003, -0.095, x + 0.003, 0.006, -0.045)),
  slab(STEEL, 0.15, 0, 0.005, 0.161, 0.005, 0.09),
  slab(STEEL, 0.147, 0, -0.1, 0.165, 0.002, 0.005),
  rod(STEEL, at(0.19, 0.003, 0.09), at(0.19, 0.003, -0.04), 0.0035, 0.0035, 5),
  painted(new THREE.SphereGeometry(0.02, 10, 6).scale(1, 0.25, 1.5).translate(0.19, 0.004, -0.065), STEEL),
]

export const createSettings = () => Array.from({ length: LAID_TABLE.places }, (_, index) => {
  const side = index % 2 === 0 ? -1 : 1
  const row = Math.floor(index / 2)
  return merged(createSetting())
    .rotateY((side * Math.PI) / 2)
    .translate(LAID_TABLE.x + side * FROM_MIDDLE, LAID_TABLE.top, LAID_TABLE.z + (row - 1) * SEAT_GAP + SEAT_GAP / 2)
})
