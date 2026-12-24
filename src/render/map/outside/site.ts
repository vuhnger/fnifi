import { PUB_WINDOW } from '../../../../shared/map/pub.ts'
import { FLOOR_HEIGHT } from '../../../../shared/map/building.ts'
import { ease } from '../../oddities/pieces/shapes.ts'
import data from './site.json' with { type: 'json' }

export type Spot = [x: number, z: number]
export type Style = 'brick' | 'tile' | 'render' | 'plaster' | 'office' | 'timber'
type Site = {
  buildings: { levels: number; style: Style; points: Spot[] }[]
  roads: { width: number; points: Spot[] }[]
  rails: { kind: 'tram' | 'subway'; points: Spot[] }[]
  platforms: Spot[][]
  water: Spot[]
  racks: [Spot, Spot][]
  trees: Spot[]
  lamps: Spot[]
}

export const site = data as unknown as Site

export const LAMP_HEIGHT = 4.5
export const WATER_LEVEL = PUB_WINDOW.sill - 0.03 - FLOOR_HEIGHT
export const HILL = { foot: -50, top: -85, height: 6 }
export const groundHeight = (z: number) => HILL.height * ease((HILL.foot - z) / (HILL.foot - HILL.top))

export function walk(points: Spot[], stride: number): Spot[] {
  const steps: Spot[] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const [fromX, fromZ] = points[i - 1]
    const [toX, toZ] = points[i]
    const count = Math.max(1, Math.round(Math.hypot(toX - fromX, toZ - fromZ) / stride))
    for (let j = 1; j <= count; j++) steps.push([fromX + ((toX - fromX) * j) / count, fromZ + ((toZ - fromZ) * j) / count])
  }
  return steps
}
