import { FLOOR_HEIGHT, type Stair, spiralCenter, spiralPoint } from '../../../../shared/map/building.ts'
import { type Batch, getChunkKey } from '../../engine/batch.ts'
import type { Finish } from '../../engine/materials.ts'

type Point = [number, number, number]

const TREADS = 20
const BARS = 13
const TREAD_THICKNESS = 0.045
const POLE = 0.09
const RAIL_HEIGHT = 1
const LANDING_THICKNESS = 0.24

export function addSpiral(batch: Batch<Finish>, stair: Stair) {
  const { x, z } = spiralCenter(stair)
  const { rect } = stair
  const base = stair.floor * FLOOR_HEIGHT
  const top = base + FLOOR_HEIGHT
  const outer = (rect.x1 - rect.x0) / 2 - 0.12
  const chunk = getChunkKey(stair.floor, x)
  const at = (progress: number, radius: number, y: number): Point => {
    const point = spiralPoint(stair, progress, radius)
    return [point.x, y, point.z]
  }
  const sheet = (finish: Finish, a: Point, b: Point, c: Point, d: Point) => {
    batch.quad(finish, chunk, a, b, c, d)
    batch.quad(finish, chunk, d, c, b, a)
  }

  batch.box('concreteFloor', chunk, rect.x0, base - 0.05, rect.z0, rect.x1, base, rect.z1)
  batch.box('step', chunk, x, top - LANDING_THICKNESS, z, rect.x1, top, rect.z1)
  for (let i = 0; i <= BARS; i++) {
    const [barX, barZ] = [x + ((rect.x1 - x) * i) / BARS, z + ((rect.z1 - z) * i) / BARS]
    batch.box('mullion', chunk, barX - 0.01, base, z - 0.01, barX + 0.01, top - LANDING_THICKNESS, z + 0.01)
    batch.box('mullion', chunk, x - 0.01, top, barZ - 0.01, x + 0.01, top + RAIL_HEIGHT, barZ + 0.01)
  }
  batch.box('steel', chunk, x, base + RAIL_HEIGHT - 0.05, z - 0.02, rect.x1, base + RAIL_HEIGHT, z + 0.02)
  batch.box('steel', chunk, x - 0.02, top + RAIL_HEIGHT - 0.05, z, x + 0.02, top + RAIL_HEIGHT, rect.z1)
  batch.box('step', chunk, x - POLE, base, z - POLE, x + POLE, top + RAIL_HEIGHT, z + POLE)
  for (let i = 0; i < TREADS; i++) {
    const [from, to] = [i / TREADS, (i + 1) / TREADS]
    const y = base + (from + 0.5 / TREADS) * FLOOR_HEIGHT
    const low = y - TREAD_THICKNESS
    batch.quad('step', chunk, at(to, POLE, y), at(to, outer, y), at(from, outer, y), at(from, POLE, y))
    batch.quad('mullion', chunk, at(from, POLE, low), at(from, outer, low), at(to, outer, low), at(to, POLE, low))
    sheet('mullion', at(from, POLE, low), at(from, outer, low), at(from, outer, y), at(from, POLE, y))
    sheet('mullion', at(from, outer, low), at(to, outer, low), at(to, outer, y), at(from, outer, y))
    const [start, end] = [base + from * FLOOR_HEIGHT + RAIL_HEIGHT, base + to * FLOOR_HEIGHT + RAIL_HEIGHT]
    sheet('steel', at(from, outer, start - 0.05), at(to, outer, end - 0.05), at(to, outer, end), at(from, outer, start))
    batch.quad('steel', chunk, at(to, outer - 0.05, end), at(to, outer, end), at(from, outer, start), at(from, outer - 0.05, start))
    const [px, , pz] = at(from + 0.5 / TREADS, outer - 0.03, 0)
    batch.box('mullion', chunk, px - 0.01, y, pz - 0.01, px + 0.01, y + RAIL_HEIGHT, pz + 0.01)
  }
}
