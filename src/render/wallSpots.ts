import { type Floor, type Room, roomAt, walls } from '../../shared/building.ts'
import { props } from '../../shared/furniture.ts'

export type WallSpot = { floor: Floor; x: number; z: number; nx: number; nz: number; length: number; room: Room }

export function wallSpots(along: number, clearance: number): WallSpot[] {
  return walls.flatMap((wall) => {
    const alongX = wall.z1 === wall.z2
    if (wall.kind !== 'plaster' || (!alongX && wall.x1 !== wall.x2)) return []
    const length = Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1)
    if (length < 2.6) return []
    const x = wall.x1 + (wall.x2 - wall.x1) * along
    const z = wall.z1 + (wall.z2 - wall.z1) * along
    if (props.some((prop) => prop.floor === wall.floor && prop.height > 1 && Math.hypot(prop.x - x, prop.z - z) < clearance)) return []
    return [-1, 1].flatMap((side) => {
      const [nx, nz] = alongX ? [0, side] : [side, 0]
      const room = roomAt(wall.floor, x + nx * 0.4, z + nz * 0.4)
      return room ? [{ floor: wall.floor, x, z, nx, nz, length, room }] : []
    })
  })
}
