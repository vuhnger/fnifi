import { approach, wrapAngle } from '../../../shared/common/math.ts'
import type { PlayerView, Snapshot, WorldState } from '../../../shared/game/state.ts'
import { isInPond } from '../../../shared/map/pond.ts'
import { isInReplica } from '../../../shared/map/terminals.ts'
import { isInSpace } from '../../../shared/map/universe.ts'
import { type Body, type World, isBeside } from '../../../shared/map/world.ts'
import { type Guide, type Rescue, type Way, findGuide, findRescue, findSpaceGuide, followPath, listGoals, turnTowards } from './guide.ts'
import { findPondGuide, findPondRescue } from './pondGuide.ts'

const GUIDE_SECONDS = 1
const POND_SECONDS = 0.2
const ARROW_RATE = 4
const ARROW_REST = 1.2

type Bearings = { body: Body; height: number; world: World; self: PlayerView; items: WorldState['items']; imagine: () => Snapshot }

const follow = <Found extends Way>(way: Found, body: Body): Found => (isInPond(body) ? way : { ...way, ...followPath(body, way.path) })

function steer(arrow: number, body: Body, { place, ahead }: Way, dt: number) {
  if (isBeside(body, place, ARROW_REST)) return arrow
  return arrow + wrapAngle(turnTowards(body, 0, ahead) - arrow) * approach(dt, ARROW_RATE)
}

export class Compass {
  guide: Guide | null = null
  arrow = 0
  rescue: Rescue | null = null
  rescueArrow = 0
  private refreshIn = 0

  refresh() {
    this.refreshIn = 0
  }

  update(dt: number, isActive: boolean, bearings: Bearings) {
    this.refreshIn -= dt
    if (!isActive || this.refreshIn <= 0) {
      this.refreshIn = isActive ? (isInPond(bearings.body) ? POND_SECONDS : GUIDE_SECONDS) : 0
      if (isActive) this.choose(bearings)
      else this.guide = this.rescue = null
    }
    const { body } = bearings
    if (this.guide) {
      this.guide = follow(this.guide, body)
      this.arrow = steer(this.arrow, body, this.guide, dt)
    }
    if (this.rescue) {
      this.rescue = follow(this.rescue, body)
      this.rescueArrow = steer(this.rescueArrow, body, this.rescue, dt)
    }
  }

  private choose({ body, height, world, self, items, imagine }: Bearings) {
    const snapshot = imagine()
    if (isInPond(body)) {
      const at = { x: body.x, y: height, z: body.z }
      this.guide = findPondGuide(at, snapshot, self)
      this.rescue = findPondRescue(at, snapshot, self.id)
      return
    }
    if (isInReplica(body)) {
      this.guide = this.rescue = null
      return
    }
    const isAway = isInSpace(body)
    const goals = snapshot.descent.operator === self.id ? [] : listGoals(snapshot, self, items)
    this.guide = isAway ? findSpaceGuide(body, snapshot.universe) : findGuide(body, goals, world, this.guide)
    this.rescue = isAway ? null : findRescue(body, snapshot, self.id, world, this.rescue)
  }
}
