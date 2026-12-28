import { launchCage } from './cage.ts'
import { Finale, GoadStage, Stage, TaskStage } from './finale.ts'
import { angleOff } from '../common/math.ts'
import { Raids } from '../monster/raids.ts'
import { launchers } from './plays.ts'
import { nightOn } from '../game/nights.ts'
import { BEAM, BURN, CAVA, EYE_STANDING, RAID } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { MonsterState } from '../game/state.ts'
import { type Body, gap } from '../map/world.ts'

const DRAG = { full: 0.35, partial: 0.75 }
const UNTOUCHABLE: readonly MonsterState[] = ['absent', 'retreat', 'bolt', 'attack']

function isInBeam(sim: Simulation, player: Player, target: Body) {
  if (player.status !== 'active' || !player.light || player.battery <= 0 || gap(player.body, target) > BEAM.range) return false
  return angleOff(player.body, player.yaw, target) < BEAM.angle && sim.world.clear(target.floor, player.body, target, EYE_STANDING)
}

class BurnStage extends GoadStage {
  private readonly rounds: number
  private readonly raids: Raids

  constructor(sim: Simulation) {
    super(sim)
    this.rounds = BURN.rounds + nightOn(sim.night).extraRounds * BURN.extraRounds
    this.raids = new Raids(sim, RAID.hiddenSeconds.light)
    sim.setPower(false)
    for (const player of sim.players.values()) player.battery = Math.max(player.battery, BURN.minimumBattery)
  }

  update(dt: number) {
    if (this.progress === 1) return true
    const { monster } = this.sim
    this.sim.supplies.restock('battery', BURN.batteries)
    this.raids.update(dt)
    this.isVulnerable = !UNTOUCHABLE.includes(monster.state)
    this.goad(dt, BURN.provokeSeconds)
    if (!this.isVulnerable) return false
    const standing = this.sim.standing()
    const beams = standing.filter((player) => isInBeam(this.sim, player, monster.body)).length
    const isBurning = beams > 0 && beams >= Math.min(BURN.beams, standing.length)
    monster.dazzle(isBurning ? DRAG.full : beams > 0 ? DRAG.partial : 1)
    return isBurning && this.burn((dt * BURN.rounds) / this.rounds / (standing.length === 1 ? BURN.alone : BURN.together))
  }

  private burn(share: number) {
    const before = Math.floor(this.progress * this.rounds)
    this.progress = Math.min(1, this.progress + share)
    if (Math.floor(this.progress * this.rounds) > before) {
      this.sim.monster.recoil()
      this.raids.flee()
    }
    return this.progress === 1
  }

  hurt() {
    if (this.isVulnerable) this.progress = Math.min(1, this.progress + CAVA.burn)
  }

  protected override provoke() {
    if (!this.raids.hide()) super.provoke()
  }

  end() {
    this.sim.monster.dazzle(1)
    this.raids.end()
  }
}

class ChoiceStage extends Stage {
  constructor(sim: Simulation) {
    super(sim)
    sim.setPower(true)
    sim.offerLastBottle()
  }

  update() {
    return false
  }
}

export function startFight(sim: Simulation) {
  sim.objectives.lapse()
  sim.setPower(true)
  sim.supplies.restock('can', BURN.cans)
  sim.monster.summon()
  return new Finale(sim, 'pantemannen', [
    () => new TaskStage(sim, launchers.switches),
    () => new BurnStage(sim),
    () => new TaskStage(sim, launchCage),
    () => new ChoiceStage(sim),
  ])
}
