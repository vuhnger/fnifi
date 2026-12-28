import { distance } from '../../../../shared/common/math.ts'
import { type Floor, type Room, roomAt, walls, measureWall } from '../../../../shared/map/building.ts'
import { props } from '../../../../shared/map/furniture/furniture.ts'

export type WallSpot = { floor: Floor; x: number; z: number; nx: number; nz: number; length: number; room: Room }

export const PANELS = {
  mural: { width: 6, height: 3, x: 119.85, y: 1.6, z: 14.34 },
  switches: { width: 9, height: 3, x: 14.9, y: 1.55, z: 13.49 },
  dots: { width: 5.4, height: 2.7, x: 55.1, y: 1.55, z: 13.49 },
  coral: { width: 6, height: 3, x: 48.25, y: 1.55, z: 14.54 },
}

const isPanelled = (floor: Floor, x: number, z: number, nz: number) =>
  floor === 0 && nz === 1 && Object.values(PANELS).some((panel) => Math.abs(panel.x - x) < panel.width / 2 + 0.65 && Math.abs(panel.z - z) < 0.5)

export function wallSpots(along: number, clearance: number): WallSpot[] {
  return walls.flatMap((wall) => {
    const alongX = wall.z1 === wall.z2
    if (wall.kind !== 'plaster' || (!alongX && wall.x1 !== wall.x2)) return []
    const length = measureWall(wall)
    if (length < 2.6) return []
    const x = wall.x1 + (wall.x2 - wall.x1) * along
    const z = wall.z1 + (wall.z2 - wall.z1) * along
    if (props.some((prop) => prop.floor === wall.floor && prop.height > 1 && distance(prop, { x, z }) < clearance)) return []
    return [-1, 1].flatMap((side) => {
      const [nx, nz] = alongX ? [0, side] : [side, 0]
      const room = roomAt(wall.floor, x + nx * 0.4, z + nz * 0.4)
      return room && !isPanelled(wall.floor, x, z, nz) ? [{ floor: wall.floor, x, z, nx, nz, length, room }] : []
    })
  })
}
