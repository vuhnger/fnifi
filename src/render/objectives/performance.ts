import type { TakeName } from './lecturer.ts'

const TAKES_PER_SECOND = 6
export const STARTS = [0, 6, 12, 17, 22, 27]

const TALKING: readonly TakeName[] = ['half', 'open', 'half', 'closed', 'open', 'closed', 'notes', 'notes', 'notes', 'half', 'open', 'closed', 'aside', 'aside', 'half']
const performances: readonly (readonly TakeName[])[] = [
  TALKING,
  ['half', 'open', 'half', 'open', 'half', 'open', 'stare', 'stare', 'stare', 'stare', 'stare', 'half', 'open'],
  ['stare', 'mouthing', 'stare', 'stare', 'mouthing', 'mouthing', 'stare'],
  ['tilted', 'tilted', 'tilted', 'tilted', 'tilted', 'broken', 'tilted', 'tilted', 'tilted'],
  ['gone'],
  ['near', 'near', 'near', 'near', 'near', 'wide', 'wide', 'wide', 'wide', 'wide', 'wide', 'wide', 'wide', 'wide', 'wide', 'wide', 'wide', 'wide'],
]

export const slideAt = (shown: number) => STARTS.findLastIndex((start) => shown >= start)

export function takeAt(shown: number, isPaused: boolean): TakeName {
  const slide = slideAt(shown)
  if (isPaused && slide < 4) return 'stare'
  const performance = performances[slide]
  return performance[Math.floor((shown - STARTS[slide]) * TAKES_PER_SECOND) % performance.length]
}
