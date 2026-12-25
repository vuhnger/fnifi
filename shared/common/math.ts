export type Point = { x: number; z: number }

export const TAU = Math.PI * 2
export const NORTH = Math.PI
export const EAST = Math.PI / 2
export const WEST = -Math.PI / 2
export const memoize = <K, V>(compute: (key: K) => V) => {
  const known = new Map<K, V>()
  return (key: K): V => {
    if (!known.has(key)) known.set(key, compute(key))
    return known.get(key)!
  }
}
export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
export const roundToHundredths = (value: number) => Math.round(value * 100) / 100
export const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
export const approach = (dt: number, rate: number) => 1 - Math.exp(-dt * rate)
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
export function segmentGap({ x, z }: Point, { x1, z1, x2, z2 }: { x1: number; z1: number; x2: number; z2: number }) {
  const [dx, dz] = [x2 - x1, z2 - z1]
  const t = clamp(((x - x1) * dx + (z - z1) * dz) / (dx * dx + dz * dz || 1), 0, 1)
  return Math.hypot(x - x1 - dx * t, z - z1 - dz * t)
}
export const bearing = (from: Point, to: Point) => Math.atan2(to.x - from.x, to.z - from.z)
export const pointAhead = ({ x, z }: Point, yaw: number, metres: number): Point => ({ x: x + Math.sin(yaw) * metres, z: z + Math.cos(yaw) * metres })
export const angleOff = (from: Point, yaw: number, to: Point) => Math.abs(wrapAngle(bearing(from, to) - yaw))
export const closest = <T extends object>(items: readonly T[], measure: (item: T) => number) =>
  items.reduce<T | null>((best, item) => (best && measure(best) <= measure(item) ? best : item), null)
