import { createRng } from '../../../../shared/common/rng.ts'

export const SPELL = 40

export type Disturbance = { window: number; watcher: number; bike: number }

const choose = (roll: number, chance: number, count: number) => (roll < chance ? Math.floor((roll / chance) * count) : -1)

export function disturbanceAt(seed: number, time: number, lamps: number, bikes: number): Disturbance {
  const spell = Math.floor(time / SPELL)
  const rng = createRng(seed + spell * 7919)
  return { window: rng(), watcher: spell ? choose(rng(), 0.22, lamps) : -1, bike: spell ? choose(rng(), 0.4, bikes) : -1 }
}
