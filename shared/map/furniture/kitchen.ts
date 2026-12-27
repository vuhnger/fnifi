import type { Room } from '../building.ts'
import { type PropModel, locker, place, spot } from './placement.ts'
import { NORTH, EAST, WEST } from '../../common/math.ts'

const WORKTOP = 0.9

type Placement = [model: PropModel, x: number, z: number, yaw?: number, y?: number]

const cookingIsland: Placement[] = [
  ['range', 110.02, 2.6, NORTH], ['range', 111.24, 2.6, NORTH], ['kettle', 112.42, 2.55, NORTH], ['kettle', 113.46, 2.55, NORTH], ['steelCounter', 115.3, 2.62, NORTH],
  ['steelCounter', 110.6, 3.38], ['steelCounter', 113.02, 3.38], ['steelCounter', 115.44, 3.38],
  ['extractorHood', 113.02, 2.95, 0, 2.08], ['panRail', 110.7, 3.62, 0, 1.72], ['panRail', 115.34, 3.62, 0, 1.72],
  ['pot', 109.75, 2.45, 0.4, WORKTOP], ['pot', 111.5, 2.72, 2.1, WORKTOP], ['pot', 115.9, 3.3, 1.2, WORKTOP],
  ['floorDrain', 113.02, 5.2],
]

const northWall: Placement[] = [
  ['fridge', 112.96, -0.33], ['fridge', 113.74, -0.33], ['combiOven', 114.63, -0.25], ['combiOven', 115.61, -0.25], ['steelCounter', 117.33, -0.33],
  ['wallShelf', 117.31, -0.6, 0, 1.45], ['kitchenCounter', 108.6, -1.94],
]

const southWall: Placement[] = [
  ['steelCounter', 107.95, 7.13, NORTH], ['steelCounter', 110.38, 7.13, NORTH], ['wallShelf', 107.95, 7.4, NORTH, 1.45], ['wallShelf', 110.37, 7.4, NORTH, 1.45], ['pot', 110.9, 7.2, 0.9, WORKTOP],
  ['trayTrolley', 122.82, 3.2, WEST], ['trayTrolley', 122.82, 3.95, WEST],
]

const coldRoom: Placement[] = [['coldRoom', 103.78, 6.1, EAST], ['trayTrolley', 105.5, 5.02], ['box', 104.4, 4.95, 0.2], ['box', 104.42, 4.95, 0.5, 0.34]]

const dishLine: Placement[] = [
  ['steelCounter', 117.95, 13.82, NORTH], ['dishwasher', 119.54, 13.79, NORTH], ['steelCounter', 121.16, 13.82, NORTH],
  ['steelCounter', 118.4, 10.6], ['potSink', 120.1, 10.6], ['rack', 113.86, 9.6, EAST], ['bin', 122.8, 13.85], ['trashbag', 122.7, 13.2, 0.8], ['floorDrain', 119.54, 12.4],
]

export function furnishKitchen(room: Room) {
  for (const [model, x, z, yaw, y] of [...cookingIsland, ...northWall, ...southWall, ...coldRoom, ...dishLine]) place(room, model, x, z, yaw, y)
  for (const [x, z, yaw] of [[118.88, -0.4, 0], [107, -1.2, EAST], [106.15, 7.28, NORTH], [115.8, 11.48, NORTH]]) locker(room, x, z, yaw)
  for (const [x, z, y] of [[112.1, 3.4, WORKTOP], [108.6, 7.15, WORKTOP], [121.4, 13.75, WORKTOP], [105.2, 5.9, 0]]) spot(room, x, z, y)
}
