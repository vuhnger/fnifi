import { type PathCost, findSteps, nearestCell, rankOf, stepTo, walkableCount } from './grid.ts'
import type { Body } from './world.ts'

export class Flow {
  private readonly steps = new Uint16Array(walkableCount)
  private readonly queue = new Int32Array(walkableCount)
  private readonly covers: (index: number) => boolean

  constructor(covers: (index: number) => boolean) {
    this.covers = covers
  }

  aim(goals: readonly Body[], ways: PathCost, farthest = Infinity) {
    const { steps, queue } = this
    steps.fill(UNREACHED)
    let found = 0
    for (const { floor, x, z } of goals) {
      const index = nearestCell(floor, x, z)
      if (index < 0 || steps[rankOf[index]] === 0) continue
      steps[rankOf[index]] = 0
      queue[found++] = index
    }
    for (let head = 0; head < found; head++) {
      const length = steps[rankOf[queue[head]]] + 1
      if (length > farthest) return
      const count = findSteps(queue[head], ways)
      for (let i = 0; i < count; i++) {
        const next = stepTo[i]
        if (steps[rankOf[next]] !== UNREACHED || !this.covers(next)) continue
        steps[rankOf[next]] = length
        queue[found++] = next
      }
    }
  }

  from(index: number) {
    return this.steps[rankOf[index]]
  }
}

export const UNREACHED = 65535
