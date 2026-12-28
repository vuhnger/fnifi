import type { RunView } from '../../../shared/game/state.ts'
import { Replica, layOut } from '../../../shared/map/replica.ts'
import type { World } from '../../../shared/map/world.ts'

export function syncReplica(world: World, run: RunView | null) {
  if (!run) {
    world.replica = null
    return
  }
  if (world.replica?.layout.seed !== run.seed) world.replica = new Replica(layOut(run.seed, run.level, run.punches.length))
  world.replica.shutOnly(run.shut)
}
