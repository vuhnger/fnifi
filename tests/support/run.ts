import type { Simulation } from '../../shared/game/simulation.ts'

const STEP = 0.05

export function runUntil(sim: Simulation, seconds: number, until: () => boolean = () => false) {
  let time = 0
  for (; time < seconds && !until(); time += STEP) sim.update(STEP)
  return time
}

export function runAndDrain(sim: Simulation, seconds: number, watch: () => void = () => undefined) {
  for (let time = 0; time < seconds; time += STEP) {
    sim.update(STEP)
    watch()
  }
  return sim.drain()
}
