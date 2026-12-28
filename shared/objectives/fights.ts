import type { Simulation } from '../game/simulation.ts'
import type { Foe } from '../game/state.ts'
import { startCrowdFight } from './crowdFight.ts'
import { startFight } from './fight.ts'
import type { Finale } from './finale.ts'
import { startPondFight } from './pondFight.ts'
import { startLecturerFight } from './lecturerFight.ts'
import { startSharedFight } from './sharedFight.ts'
import { startSurgeonFight } from './surgeonFight.ts'
import { startToddlerFight } from './toddlerFight.ts'
import { startVisit } from './visit.ts'

export const fights: Record<Foe, (sim: Simulation) => Finale> = {
  pantemannen: startFight,
  surgeon: startSurgeonFight,
  both: startSharedFight,
  visit: startVisit,
  crowd: startCrowdFight,
  toddler: startToddlerFight,
  pond: startPondFight,
  lecturer: startLecturerFight,
}
