import type { Rect } from '../../../shared/map/building.ts'

function subtract(area: Rect, hole: Rect): Rect[] {
  const x0 = Math.max(area.x0, hole.x0)
  const x1 = Math.min(area.x1, hole.x1)
  const z0 = Math.max(area.z0, hole.z0)
  const z1 = Math.min(area.z1, hole.z1)
  if (x0 >= x1 - 1e-3 || z0 >= z1 - 1e-3) return [area]
  return [
    { ...area, x1: x0 },
    { ...area, x0: x1 },
    { x0, x1, z0: area.z0, z1: z0 },
    { x0, x1, z0: z1, z1: area.z1 },
  ].filter((part) => part.x1 - part.x0 > 1e-3 && part.z1 - part.z0 > 1e-3)
}

export const cutOut = (areas: Rect[], holes: Rect[]) => holes.reduce((parts, hole) => parts.flatMap((part) => subtract(part, hole)), areas)
