import { load, store } from './storage.ts'

const DEPTH = 'fnifi.depth'

export const deepestLevel = () => Math.max(0, Math.floor(Number(load(DEPTH))) || 0)

export function recordLevel(level: number) {
  if (level > deepestLevel()) store(DEPTH, level)
}
