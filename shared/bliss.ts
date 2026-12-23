import type { Room } from './building.ts'
import { place, spot } from './placement.ts'

const NORTH = Math.PI
const EAST = Math.PI / 2
const WEST = -Math.PI / 2

export function furnishBliss(room: Room) {
  for (const x of [69.6, 73.2, 76.8]) {
    for (const z of [0.6, 3.6]) {
      place(room, 'seminarTable', x, z, x === 73.2 ? 0.09 : 0)
      place(room, 'monitor', x - 0.35, z - 0.1, NORTH + 0.1, 0.74)
      place(room, 'chair', x - 0.4, z + 0.8, NORTH + (z > 2 ? 0.5 : -0.2))
      place(room, 'chair', x + 0.45, z + 0.95, x > 74 ? 2.2 : 3.6)
    }
  }
  place(room, 'fridge', 66.05, 0.4, EAST)
  place(room, 'kitchenCounter', 66.05, 2.2, EAST)
  place(room, 'bin', 66, 3.6, EAST)
  for (const [x, z, yaw] of [[66.9, 4.9, 0.4], [66.2, 5.2, 1.7], [66.75, 5.75, 3.1], [67.6, 5.6, 4.4], [66.1, 4.4, 5.2], [68.3, 5.8, 0.9], [79.8, 5.4, 2.4]] as const) place(room, 'trashbag', x, z, yaw)
  for (const [x, z, yaw, y] of [[70.1, 0.65, 0.3, 0.74], [73.6, 3.6, 1.1, 0.74], [76.35, 5.75, 0.2, 0], [79.75, 0.1, 1.3, 0], [79.8, 0.1, 0.2, 0.34]] as const) place(room, 'box', x, z, yaw, y)
  place(room, 'bin', 77.75, 9.5, EAST)
  place(room, 'plant', 79.8, -0.5, 0.4)
  place(room, 'cabinet', 71.5, -0.7)
  place(room, 'sofa', 79.7, 2.8, WEST + 0.05)
  spot(room, 77.25, 3.55, 0.74)
  spot(room, 70.05, 3.6, 0.74)
  spot(room, 74.9, 5.6)
}
