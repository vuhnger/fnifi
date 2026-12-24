import { between, createRng, pick } from './rng.ts'
import type { MonsterState, MonsterView } from './state.ts'

export const gestureSeconds = { sniff: 3, listen: 3.8, laugh: 2.8, unhinge: 3.4, chatter: 2.4, smile: 4.4, drawDown: 3.8, peer: 4, beckon: 3.6, reach: 3.2 } as const
export type Gesture = keyof typeof gestureSeconds
export type GestureView = { gesture: Gesture; age: number; side: 1 | -1 }

const SLOT_SECONDS = 6
const REST_CHANCE = 0.2
const repertoire: Partial<Record<MonsterState, readonly Gesture[]>> = {
  patrol: ['sniff', 'listen', 'laugh', 'unhinge', 'chatter', 'smile', 'drawDown'],
  idle: ['sniff', 'listen', 'laugh', 'unhinge', 'chatter', 'smile', 'drawDown', 'peer', 'beckon'],
  investigate: ['sniff', 'listen', 'peer', 'beckon'],
  search: ['sniff', 'listen', 'peer', 'smile', 'beckon', 'chatter'],
  chase: ['laugh', 'unhinge', 'chatter', 'reach'],
}

export function gestureAt(time: number, { state }: Pick<MonsterView, 'state'>): GestureView | null {
  const known = repertoire[state]
  if (!known) return null
  const slot = Math.floor(time / SLOT_SECONDS)
  const rng = createRng(slot)
  if (rng() < REST_CHANCE) return null
  const gesture = pick(rng, known)
  const age = time - slot * SLOT_SECONDS - between(rng, 0, SLOT_SECONDS - gestureSeconds[gesture])
  return age >= 0 && age < gestureSeconds[gesture] ? { gesture, age, side: rng() < 0.5 ? 1 : -1 } : null
}
