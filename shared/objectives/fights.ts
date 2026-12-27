import type { Simulation } from '../game/simulation.ts'
import type { Foe } from '../game/state.ts'
import { startFight } from './fight.ts'
import type { Finale } from './finale.ts'
import { startSharedFight } from './sharedFight.ts'
import { startSurgeonFight } from './surgeonFight.ts'

export const fights: Record<Foe, (sim: Simulation) => Finale> = {
  pantemannen: startFight,
  surgeon: startSurgeonFight,
  both: startSharedFight,
}
