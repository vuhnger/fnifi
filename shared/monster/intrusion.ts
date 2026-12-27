import { distance } from '../common/math.ts'
import { hasDanger } from '../game/nights.ts'
import { INTRUSION } from '../game/rules.ts'
import type { Simulation } from '../game/simulation.ts'
import { INWARD_YAW } from '../map/building.ts'
import { BLISS_DOOR, DOORSTEP, isInBliss } from '../map/bliss.ts'

export class Intrusion {
  private stage: 'waiting' | 'listening' | 'looking' | 'done' = 'waiting'
  private left = 0
  private doneOn = 0
  private readonly sim: Simulation

  constructor(sim: Simulation) {
    this.sim = sim
  }

  reset() {
    this.stage = this.doneOn === this.sim.night ? 'done' : 'waiting'
    this.left = 0
  }

  update(dt: number) {
    const { night, finale, monster } = this.sim
    if (this.stage === 'done' || !hasDanger(night, 'intrusion') || finale) return
    if (this.stage === 'waiting') return this.arrive()
    if (!monster.isPeering) return this.finish()
    this.left -= dt
    if (this.stage === 'listening' && (this.left <= 0 || this.isOpen)) this.look()
    else if (this.stage === 'looking' && this.left <= 0) this.leave()
  }

  private get isOpen() {
    return this.sim.world.doorOpen[BLISS_DOOR.id]
  }

  private arrive() {
    const { monster } = this.sim
    if (!this.isTimely() || !monster.canPeer()) return
    if (this.isOpen) this.sim.setDoor(BLISS_DOOR.id, false, true)
    monster.peer(DOORSTEP, INWARD_YAW)
    this.stage = 'listening'
    this.left = INTRUSION.waitSeconds
  }

  private look() {
    this.sim.setDoor(BLISS_DOOR.id, true, false)
    this.stage = 'looking'
    this.left = INTRUSION.lookSeconds
  }

  private leave() {
    this.finish()
    this.sim.monster.retreat()
  }

  private finish() {
    this.stage = 'done'
    this.doneOn = this.sim.night
  }

  private isTimely() {
    const { monster } = this.sim
    const present = this.sim.standing()
    const inside = present.filter(({ body }) => isInBliss(body))
    const outside = present.filter((player) => !inside.includes(player))
    const { from, to } = INTRUSION.stench
    const smell = Math.max(...inside.map(({ stench }) => stench))
    const isDoorwayFree = inside.every(({ body }) => distance(body, BLISS_DOOR) > INTRUSION.doorway)
    return smell >= from && smell <= to && isDoorwayFree && monster.isUnseenAt(DOORSTEP, outside) && monster.isUnseenAt(monster.body, present)
  }
}
