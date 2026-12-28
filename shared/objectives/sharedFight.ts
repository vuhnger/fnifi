import { launchCage } from './cage.ts'
import { EscapeStage, Finale, GoadStage, TaskStage } from './finale.ts'
import { listSiteDoors } from './sites.ts'
import { closest, distance } from '../common/math.ts'
import { pick } from '../common/rng.ts'
import { launchers } from './plays.ts'
import { BAIT, BEACON_SECONDS, LAST_ARRIVAL, RAID, RELEASE_SECONDS } from '../game/rules.ts'
import { nightOn } from '../game/nights.ts'
import type { Simulation } from '../game/simulation.ts'
import type { MonsterState, PlannedKind } from '../game/state.ts'
import { Raids } from '../monster/raids.ts'
import { roomAt } from '../map/building.ts'
import { gap } from '../map/world.ts'

const ERRANDS: readonly PlannedKind[] = ['code', 'rounds', 'call', 'delivery', 'rollcall']
const UNTOUCHABLE: readonly MonsterState[] = ['absent', 'stunned', 'attack', 'drag']

const isAlone = (sim: Simulation) => sim.players.size === 1

class DarkStage extends TaskStage {
  private arrival: number
  private beacon = 0
  private readonly raids: Raids

  constructor(sim: Simulation) {
    super(sim, launchers.switches)
    this.arrival = isAlone(sim) ? LAST_ARRIVAL.monster.alone : LAST_ARRIVAL.monster.together
    this.raids = new Raids(sim, RAID.hiddenSeconds.dark)
    sim.setPower(false)
    sim.supplies.restock('bottle', BAIT.bottles)
  }

  update(dt: number) {
    this.arrival -= dt
    if (this.arrival <= 0) this.stalkLights(dt)
    return super.update(dt)
  }

  private stalkLights(dt: number) {
    const { monster } = this.sim
    this.raids.update(dt)
    this.beacon -= dt
    if (this.beacon > 0) return
    this.beacon = isAlone(this.sim) ? BEACON_SECONDS.alone : BEACON_SECONDS.together
    const lit = this.sim.standing().filter((player) => player.status === 'active' && this.sim.isLit(player))
    const away = ({ body }: (typeof lit)[number]) => distance(body, monster.body) + Math.abs(body.floor - monster.body.floor) * BAIT.reach
    const nearest = closest(lit, away)
    if (nearest) monster.investigate(nearest.body)
  }

  end() {
    super.end()
    this.raids.end()
  }
}

class BaitStage extends GoadStage {
  private readonly rounds: number
  private cuts = 0

  constructor(sim: Simulation) {
    super(sim)
    this.rounds = BAIT.rounds[sim.players.size - 1] + nightOn(sim.night).extraRounds
  }

  update(dt: number) {
    const { monster, surgeon } = this.sim
    this.sim.supplies.restock('bottle', BAIT.bottles)
    const isNear = surgeon.canOperate && gap(surgeon.body, monster.body) < BAIT.reach
    this.isVulnerable = isNear && !UNTOUCHABLE.includes(monster.state)
    if (isNear && monster.state === 'stunned') this.offer()
    this.goad(dt, BAIT.provokeSeconds)
    this.progress = this.cuts / this.rounds
    return this.cuts >= this.rounds
  }

  private offer() {
    this.sim.monster.stun(BAIT.seconds)
    this.sim.surgeon.operate(() => this.cuts++)
  }
}

class LastEscapeStage extends EscapeStage {
  private left: number

  constructor(sim: Simulation) {
    super(sim)
    this.left = isAlone(sim) ? RELEASE_SECONDS.alone : RELEASE_SECONDS.together
  }

  update(dt: number) {
    const before = this.left
    this.left -= dt
    if (before > 0 && this.left <= 0) this.free()
    return false
  }

  private free() {
    const { monster } = this.sim
    const { floor, x, z } = monster.body
    const cell = roomAt(floor, x, z)
    if (cell) this.sim.lockDoors(listSiteDoors({ floor, room: cell.id }).map((door) => door.id), false)
    monster.release()
  }
}

export function startSharedFight(sim: Simulation) {
  sim.surgeon.scheduleReturn(isAlone(sim) ? LAST_ARRIVAL.surgeon.alone : LAST_ARRIVAL.surgeon.together)
  const plan = [
    () => new DarkStage(sim),
    () => new TaskStage(sim, (setting) => launchers[pick(setting.rng, ERRANDS)](setting)),
    () => new BaitStage(sim),
    () => new TaskStage(sim, launchCage),
    () => new LastEscapeStage(sim),
  ]
  return new Finale(sim, 'both', plan.map((open) => () => {
    sim.giveSecondChances()
    return open()
  }))
}
