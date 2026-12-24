import { type Rect, type Room, type RoomKind, isSolid } from '../building.ts'
import { type PropModel, depth, locker, middle, place, spot, width } from './placement.ts'
import { type Rng, between } from '../../common/rng.ts'

type Grid = { model: PropModel; height: number; gapX: number; gapZ: number; marginX: number; yaw: number; missing: number; chair?: PropModel; chairAt?: number; top?: PropModel }

const grids: Partial<Record<RoomKind, Grid>> = {
  dining: { model: 'longTable', height: 0.75, gapX: 2.6, gapZ: 5.6, marginX: 1.7, yaw: Math.PI / 2, missing: 0 },
  server: { model: 'serverRack', height: 2.1, gapX: 0.82, gapZ: 2.3, marginX: 1.3, yaw: 0, missing: 0.08 },
  exam: { model: 'examDesk', height: 0.74, gapX: 1.45, gapZ: 1.6, marginX: 1, yaw: 0, missing: 0.04, chair: 'shellChair', chairAt: 0.55 },
  archive: { model: 'stack', height: 2.35, gapX: 1.21, gapZ: 1.75, marginX: 1.5, yaw: 0, missing: 0.1 },
  technical: { model: 'airUnit', height: 2.1, gapX: 3, gapZ: 3.4, marginX: 1.75, yaw: 0, missing: 0 },
  lab: { model: 'seminarTable', height: 0.74, gapX: 2.7, gapZ: 2.9, marginX: 1.4, yaw: 0, missing: 0.1, chair: 'barStool', chairAt: 0.75, top: 'robotArm' },
}

function dressTable(room: Room, x: number, z: number, { height, chair, chairAt = 0, top }: Grid, rng: Rng) {
  if (top) place(room, top, x - 0.35, z, rng() * 6, height)
  if (chair) place(room, chair, x + between(rng, -0.08, 0.08), z + chairAt, Math.PI + between(rng, -0.25, 0.25))
  if (height < 1 && rng() < 0.2) spot(room, x + 0.2, z + 0.1, height)
}

function fillGrid(room: Room, area: Rect, grid: Grid, rng: Rng) {
  const isNarrow = width(area) < 5
  const columns = isNarrow ? 1 : Math.floor((width(area) - 2 * grid.marginX) / grid.gapX) + 1
  const start = isNarrow ? area.x1 - grid.marginX : middle(area).x - ((columns - 1) * grid.gapX) / 2
  for (let z = area.z0 + grid.gapZ / 2 + 0.4; z < area.z1 - 0.8; z += grid.gapZ) {
    for (let column = 0; column < columns; column++) {
      const x = start + column * grid.gapX
      if (rng() >= grid.missing && place(room, grid.model, x, z, grid.yaw)) dressTable(room, x, z, grid, rng)
    }
    if (rng() < 0.4) spot(room, area.x0 + 0.6, z + grid.gapZ / 2)
  }
}

function setTable(room: Room, area: Rect, { gapZ }: Grid, rng: Rng) {
  for (let z = area.z0 + gapZ / 2 + 0.4; z < area.z1 - 0.8; z += gapZ) {
    for (const x of [middle(area).x - 1.3, middle(area).x + 1.3]) {
      for (const side of [-1, 1]) for (let seat = 0; seat < 6; seat++) if (rng() < 0.85) place(room, 'redChair', x + side * between(rng, 0.62, 0.8), z - 2 + seat * 0.8, -side * (Math.PI / 2) + between(rng, -0.3, 0.3))
    }
  }
}

function furnishEdges(room: Room) {
  if (isSolid(room) || room.kind === 'outdoor' || depth(room.rects[0]) < 5) return
  for (const area of new Set([room.rects[0], room.rects[room.rects.length - 1]])) {
    locker(room, area.x1 - 0.42, area.z0 + 0.5, -Math.PI / 2)
    spot(room, area.x1 - 0.5, area.z1 - 0.7)
  }
}

function furnishMaster(room: Room) {
  const { x, z } = middle(room.rects[0])
  place(room, 'officeDesk', x, z, 0)
  place(room, 'monitor', x, z - 0.1, Math.PI, 0.79)
  place(room, 'chair', x, z + 0.85, Math.PI)
  spot(room, x + 0.7, z + 0.1, 0.79)
  const { x0, z1 } = room.rects[0]
  place(room, 'hotTub', x0 + 1.25, z1 - 1.25)
  spot(room, x0 + 2.2, z1 - 1.25, 0.86)
}

export function furnishTower(room: Room, rng: Rng) {
  if (room.kind === 'master') furnishMaster(room)
  const grid = grids[room.kind]
  for (const area of room.rects.filter((rect) => grid && width(rect) > 4)) {
    fillGrid(room, area, grid!, rng)
    if (room.kind === 'dining') setTable(room, area, grid!, rng)
  }
  furnishEdges(room)
  return Boolean(grid)
}
