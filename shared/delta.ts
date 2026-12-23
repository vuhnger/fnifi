export type Change = [unknown] | { [key: string]: Change }

type Fields = Record<string, unknown>

const PRECISION = 1000

const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null

function hasSameShape(before: Fields, after: Fields) {
  const keys = Object.keys(after)
  return Array.isArray(before) === Array.isArray(after) && keys.length === Object.keys(before).length && keys.every((key) => key in before)
}

export function settle<T>(value: T): T {
  if (typeof value === 'number') return (Math.round(value * PRECISION) / PRECISION) as T
  if (Array.isArray(value)) return value.map(settle) as T
  if (!isFields(value)) return value
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, settle(entry)])) as T
}

export function diff(before: unknown, after: unknown): Change | undefined {
  if (before === after) return undefined
  if (!isFields(before) || !isFields(after) || !hasSameShape(before, after)) return [after]
  const changes = Object.keys(after).flatMap((key) => {
    const change = diff(before[key], after[key])
    return change ? [[key, change] as const] : []
  })
  return changes.length ? Object.fromEntries(changes) : undefined
}

export function patch<T>(before: T, change: Change | undefined): T {
  if (!change) return before
  if (Array.isArray(change)) return change[0] as T
  const after = (Array.isArray(before) ? [...before] : { ...(before as Fields) }) as Fields
  for (const [key, entry] of Object.entries(change)) after[key] = patch(after[key], entry)
  return after as T
}
