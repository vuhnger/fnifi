export const TAU = Math.PI * 2
export const memoize = <K, V>(compute: (key: K) => V) => {
  const known = new Map<K, V>()
  return (key: K): V => {
    if (!known.has(key)) known.set(key, compute(key))
    return known.get(key)!
  }
}
export const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value))
export const wrapAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle))
export const approach = (dt: number, rate: number) => 1 - Math.exp(-dt * rate)
