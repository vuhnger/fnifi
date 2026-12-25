import * as THREE from 'three'
import { at, merged, painted, rod } from '../../oddities/pieces/shapes.ts'

const LEATHER = 0x4a2a16
const WOOD = 0x8a5f35
const WORN = 0x6d4826
const STEEL = 0x8b8f8e
const BRASS = 0x9a7a36
const KNEE = -0.17
const ANKLE = -0.56

const turned = (color: number, profile: [number, number][], isOpen = false) =>
  painted(new THREE.LatheGeometry(profile.map(([radius, y]) => new THREE.Vector2(radius, y)), isOpen ? 28 : 20), color)

const foot = () => {
  const sole = new THREE.Shape([[-0.045, 0], [-0.05, 0.04], [-0.035, 0.085], [0.03, 0.085], [0.09, 0.05], [0.17, 0.035], [0.19, 0.015], [0.18, 0]].map(([x, y]) => new THREE.Vector2(x, y)))
  const bevel = { bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 3 }
  return painted(new THREE.ExtrudeGeometry(sole, { depth: 0.05, ...bevel }).translate(0, 0, -0.025).rotateY(-Math.PI / 2).translate(0, ANKLE - 0.09, 0), WORN)
}

export const shapeLeg = () => merged([
  turned(LEATHER, [[0.098, 0.14], [0.104, 0.142], [0.106, 0.13], [0.1, 0.02], [0.092, -0.09], [0.07, -0.12], [0, -0.125]], true),
  ...[0.1, 0.045, -0.02].map((y) => painted(new THREE.TorusGeometry(0.103 - (0.1 - y) * 0.06, 0.007, 6, 28).rotateX(Math.PI / 2).scale(1, 1.8, 1).translate(0, y, 0), 0x24140a)),
  ...[0.1, 0.045, -0.02].map((y) => painted(new THREE.BoxGeometry(0.03, 0.026, 0.012).translate(0.012, y, 0.106 - (0.1 - y) * 0.06), BRASS)),
  ...[-1, 1].flatMap((side) => [
    rod(STEEL, at(side * 0.107, 0.09, 0), at(side * 0.092, KNEE, 0), 0.008),
    rod(STEEL, at(side * 0.092, KNEE, 0), at(side * 0.055, -0.33, 0), 0.008),
    rod(BRASS, at(side * 0.08, KNEE, 0), at(side * 0.106, KNEE, 0), 0.02),
  ]),
  turned(WOOD, [[0, -0.135], [0.062, -0.14], [0.07, KNEE], [0.063, -0.22], [0.06, -0.3], [0.046, -0.42], [0.034, -0.52], [0.036, ANKLE], [0, ANKLE - 0.005]]),
  rod(STEEL, at(-0.045, ANKLE + 0.005, 0), at(0.045, ANKLE + 0.005, 0), 0.012),
  foot(),
])
