import { approach, wrapAngle } from '../../../shared/common/math.ts'
import type { PlayerView, Snapshot, WorldState } from '../../../shared/game/state.ts'
import { isInSpace } from '../../../shared/map/universe.ts'
import { type Body, type World, isBeside } from '../../../shared/map/world.ts'
import { type Guide, findGuide, findSpaceGuide, followPath, goalsFor, turnTowards } from './guide.ts'

const GUIDE_SECONDS = 1
const ARROW_RATE = 4
const ARROW_REST = 1.2

type Bearings = { body: Body; world: World; self: PlayerView; items: WorldState['items']; imagine: () => Snapshot }

export class Compass {
  guide: Guide | null = null
  arrow = 0
  private refreshIn = 0

  refresh() {
    this.refreshIn = 0
  }

  update(dt: number, isActive: boolean, bearings: Bearings) {
    this.refreshIn -= dt
    if (!isActive || this.refreshIn <= 0) {
      this.refreshIn = isActive ? GUIDE_SECONDS : 0
      this.guide = isActive ? this.choose(bearings) : null
    }
    if (!this.guide) return
    const { body } = bearings
    this.guide = { ...this.guide, ...followPath(body, this.guide.path) }
    if (isBeside(body, this.guide.ahead, ARROW_REST)) return
    this.arrow += wrapAngle(turnTowards(body, 0, this.guide.ahead) - this.arrow) * approach(dt, ARROW_RATE)
  }

  private choose({ body, world, self, items, imagine }: Bearings) {
    const snapshot = imagine()
    return isInSpace(body) ? findSpaceGuide(body, snapshot.universe) : findGuide(body, goalsFor(snapshot, self, items), world, this.guide)
  }
}
