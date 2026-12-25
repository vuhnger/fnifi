import { ACTION_REACH, PRINT_SECONDS } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { PrinterView } from '../game/state.ts'
import { PRINT_BED } from '../map/building.ts'
import { gap } from '../map/world.ts'

export class FilamentPrinter {
  private left = 0
  private readonly sim: Simulation

  constructor(sim: Simulation) {
    this.sim = sim
  }

  view(): PrinterView {
    const { left } = this
    const isBedTaken = this.sim.supplies.items.some(({ kind, x, z }) => kind === 'printed' && x === PRINT_BED.x && z === PRINT_BED.z)
    if (isBedTaken) return { stage: 'done', left }
    if (!this.sim.powered) return { stage: 'dark', left }
    return { stage: left > 0 ? 'printing' : 'empty', left }
  }

  reset() {
    this.left = 0
  }

  start(player: Player) {
    if (gap(player.body, PRINT_BED) > ACTION_REACH || this.view().stage !== 'empty') return
    this.left = PRINT_SECONDS
    this.sim.emit({ type: 'print', state: 'started' })
  }

  update(dt: number) {
    if (this.view().stage !== 'printing') return
    this.left = Math.max(0, this.left - dt)
    if (this.left > 0) return
    this.sim.supplies.lay('printed', PRINT_BED)
    this.sim.emit({ type: 'print', state: 'done' })
  }
}
