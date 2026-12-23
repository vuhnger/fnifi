import type { Room } from './building.ts'
import { locker, place, spot } from './placement.ts'

const NORTH = Math.PI
const EAST = Math.PI / 2
const WEST = -Math.PI / 2

export function furnishForeningskontor(room: Room) {
  place(room, 'longSofa', 136.2, 4.6, EAST)
  place(room, 'coffeeTable', 137.55, 4.6, 0)
  place(room, 'armChair', 137.5, 2.7, 0.35)
  place(room, 'books', 137.5, 4.95, 1.2, 0.4)
  for (const z of [-0.35, 0.82]) place(room, 'cabinet', 135.98, z, EAST)
  for (const x of [141.75, 142.95]) place(room, 'cabinet', x, 8.8, NORTH)
  for (const [x, z, yaw, y] of [[135.95, -0.5, 1.4, 1.88], [136, 0.1, 1.75, 1.88], [135.97, 1, 1.5, 1.88], [142, 8.8, 3, 1.88], [142.9, 8.82, 3.3, 1.88], [143.2, 7.95, 0.3, 0], [143.18, 7.94, 0.12, 0.34], [142.75, 8.05, 1.2, 0], [138.75, -0.6, 0.2, 0], [139.2, -0.55, 1.4, 0]] as const) {
    place(room, 'box', x, z, yaw, y)
  }
  place(room, 'kitchenCounter', 143.25, 1.4, WEST)
  place(room, 'fridge', 143.25, 3.15, WEST)
  place(room, 'bin', 143.35, -0.3, WEST)
  place(room, 'officeDesk', 143.1, 5.6, WEST)
  place(room, 'chair', 142.2, 5.4, EAST + 0.4)
  place(room, 'monitor', 143.25, 5.9, WEST, 0.79)
  place(room, 'roundTable', 140.4, 3.1)
  for (const turn of [0.3, 1.7, 3.4, 4.9]) place(room, 'diningChair', 140.4 + Math.sin(turn) * 0.92, 3.1 + Math.cos(turn) * 0.92, turn + NORTH)
  place(room, 'bookshelf', 141.2, -0.6)
  place(room, 'trashbag', 142.75, -0.55, 0.8)
  locker(room, 140.75, 8.8, NORTH)
  spot(room, 137.45, 4.2, 0.41)
  spot(room, 140.7, 3.3, 0.76)
  spot(room, 142.9, 4.9, 0.79)
  spot(room, 139.4, 6.6)
}
