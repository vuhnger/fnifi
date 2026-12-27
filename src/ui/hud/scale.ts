const WINDOW = { width: 1760, height: 990 }
const LEAST_SCALE = 0.7
const LEAST_ROOM = 560

export function hudScale(width: number, height: number, size: number) {
  const fitted = Math.max(LEAST_SCALE, Math.min(width / WINDOW.width, height / WINDOW.height))
  return Math.min(fitted * size, Math.min(width, height) / LEAST_ROOM)
}
