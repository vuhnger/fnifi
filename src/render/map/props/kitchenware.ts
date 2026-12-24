import * as THREE from 'three'
import { type Part, lathe } from '../../engine/geometry.ts'
import { at } from '../../oddities/pieces/shapes.ts'
import type { Paint } from './paints.ts'
import { barrel, cylinderBetween, part } from './round.ts'

const hook = (x: number) => cylinderBetween(at(x, 0.33, 0), at(x, 0.4, 0), 0.004)

const createPan = (x: number, radius: number) => [
  cylinderBetween(at(x, 0.33, 0), at(x, 0.12, 0), 0.01),
  lathe([[0, 0], [radius * 0.8, 0], [radius, 0.045], [radius - 0.008, 0.045], [radius * 0.78, 0.008], [0, 0.008]]).rotateX(Math.PI / 2).translate(x, 0.12 - radius, 0),
]

function createPanRail(paints: Record<Paint, THREE.Material>) {
  const pans = [[-0.85, 0.15], [-0.45, 0.12], [-0.08, 0.16], [0.34, 0.13], [0.78, 0.17]]
  const rail = [cylinderBetween(at(-1.1, 0.4, 0), at(1.1, 0.4, 0), 0.012), ...[-1, 1].map((x) => cylinderBetween(at(x, 0.4, 0), at(x, 0.5, 0), 0.008)), ...pans.map(([x]) => hook(x))]
  return [
    ...rail.map((piece) => part(piece, paints.steel)),
    ...pans.flatMap(([x, radius], index) => createPan(x, radius).map((piece) => part(piece, index % 2 ? paints.steel : paints.counter))),
  ]
}

const createPot = (paints: Record<Paint, THREE.Material>) => [
  part(lathe([[0, 0], [0.17, 0], [0.175, 0.01], [0.175, 0.29], [0.182, 0.295], [0.168, 0.295], [0.166, 0.02], [0, 0.02]]), paints.steel),
  ...[-1, 1].map((side) => part(new THREE.TorusGeometry(0.045, 0.007, 6, 10).rotateX(Math.PI / 2).translate(side * 0.19, 0.22, 0), paints.steel)),
]

const createKettle = (paints: Record<Paint, THREE.Material>) => [
  part(barrel(0.38, 0.1), paints.dark),
  part(lathe([[0.43, 0.1], [0.43, 0.84], [0.41, 0.88], [0.36, 0.89]]), paints.steel),
  part(lathe([[0.37, 0.89], [0.37, 0.92], [0.3, 0.97], [0.16, 1.01], [0, 1.02]]), paints.steel),
  part(cylinderBetween(at(-0.2, 0.98, 0.25), at(0.2, 0.98, 0.25), 0.012), paints.steel),
  ...[-0.2, 0.2].map((x) => part(cylinderBetween(at(x, 0.92, 0.25), at(x, 0.98, 0.25), 0.01), paints.steel)),
  part(cylinderBetween(at(0, 0.3, 0.4), at(0, 0.3, 0.5), 0.035), paints.steel),
  part(cylinderBetween(at(0, 0.3, 0.48), at(0, 0.18, 0.48), 0.028), paints.steel),
  part(new THREE.BoxGeometry(0.12, 0.2, 0.05).translate(0.26, 0.62, 0.35), paints.dark),
]

export const createKitchenware = (paints: Record<Paint, THREE.Material>): Record<'panRail' | 'pot' | 'kettle', Part[]> => ({
  panRail: createPanRail(paints),
  pot: createPot(paints),
  kettle: createKettle(paints),
})
