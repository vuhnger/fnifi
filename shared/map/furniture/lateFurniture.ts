import { CONSOLE, TELETYPE } from '../terminals.ts'
import { type Floor, FILAMENT_PRINTER, roomAt } from '../building.ts'
import { type PropModel, place, props } from './placement.ts'
import { NORTH, WEST } from '../../common/math.ts'

type Spot = [model: PropModel, floor: Floor, x: number, z: number, yaw: number, y?: number]


const spots: Spot[] = [
  ['vendingMachine', 0, 62.5, 13.87, 0],
  ['vendingMachine', 0, 103.08, 6.15, WEST],
  ['vendingMachine', 1, 69.8, 13.87, 0],
  ['vendingMachine', 2, 101.95, 17.28, NORTH],
  ['seminarTable', FILAMENT_PRINTER.floor, FILAMENT_PRINTER.x, FILAMENT_PRINTER.z, 0],
  ['handDryer', 0, 80.25, 14.21, NORTH, 1.12],
  ['handDryer', 0, 84.91, 13.1, WEST, 1.12],
  ['handDryer', 1, 25.76, 12.6, WEST, 1.12],
  ['handDryer', 1, 115.2, 11.61, NORTH, 1.12],
  ['handDryer', 1, -14.29, 12.7, WEST, 1.12],
  ['handDryer', 2, 97.61, 12.75, WEST, 1.12],
  ['handDryer', 2, 115.2, 11.61, NORTH, 1.12],
]

const desks: Partial<Record<PropModel, { aside: number; ahead: number; top: number }>> = {
  officeDesk: { aside: -0.7, ahead: 0.05, top: 0.79 },
  receptionDesk: { aside: 0.85, ahead: 0, top: 1.05 },
}

export function furnishLate() {
  for (const { floor, x, z, yaw } of [TELETYPE, CONSOLE]) place(roomAt(floor, x, z)!, 'fixture', x, z, yaw, 0, { x0: x - 0.38, z0: z - 0.6, x1: x + 0.38, z1: z + 0.6 }, 1.2)
  for (const [model, floor, x, z, yaw, y] of spots) place(roomAt(floor, x, z)!, model, x, z, yaw, y)
  for (const { model, floor, x, z, yaw } of [...props]) {
    const desk = desks[model]
    if (!desk) continue
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
    const [atX, atZ] = [x + cos * desk.aside + sin * desk.ahead, z - sin * desk.aside + cos * desk.ahead]
    place(roomAt(floor, atX, atZ)!, 'phone', atX, atZ, yaw, desk.top)
  }
}
