import { launchCage } from './cage.ts'
import { Finale, Stage, TaskStage } from './finale.ts'
import { wrapAngle } from './math.ts'
import { launchers } from './plays.ts'
import { BEAM, BURN, EYE_STANDING } from './rules.ts'
import type { Player, Simulation } from './simulation.ts'
import type { Body } from './world.ts'
import { gap } from './walker.ts'

const PROVOKABLE = ['patrol', 'idle', 'search', 'investigate']
const DRAG = { full: 0.35, partial: 0.75 }

function isLitBy(sim: Simulation, player: Player, target: Body) {
  if (player.status !== 'active' || !player.light || player.battery <= 0 || gap(player.body, target) > BEAM.range) return false
  const bearing = Math.atan2(target.x - player.body.x, target.z - player.body.z)
  return Math.abs(wrapAngle(bearing - player.yaw)) < BEAM.angle && sim.world.clear(target.floor, player.body, target, EYE_STANDING)
}

class BurnStage extends Stage {
  private quiet = 0

  constructor(sim: Simulation) {
    super(sim)
    sim.setPower(false)
    for (const player of sim.players.values()) player.battery = Math.max(player.battery, BURN.minimumBattery)
  }

  update(dt: number) {
    const { monster } = this.sim
    this.sim.restock('battery', BURN.batteries)
    this.isVulnerable = !['retreat', 'attack'].includes(monster.state)
    this.provoke(dt)
    if (!this.isVulnerable) return false
    const standing = this.sim.standing()
    const beams = standing.filter((player) => isLitBy(this.sim, player, monster.body)).length
    const isBurning = beams > 0 && beams >= Math.min(BURN.beams, standing.length)
    monster.dazzle(isBurning ? DRAG.full : beams > 0 ? DRAG.partial : 1)
    return isBurning && this.burn(dt / (standing.length === 1 ? BURN.alone : BURN.together))
  }

  private burn(share: number) {
    const before = Math.floor(this.progress * BURN.rounds)
    this.progress = Math.min(1, this.progress + share)
    if (Math.floor(this.progress * BURN.rounds) > before) this.sim.monster.recoil()
    return this.progress === 1
  }

  private provoke(dt: number) {
    const { monster } = this.sim
    this.quiet = PROVOKABLE.includes(monster.state) ? this.quiet + dt : 0
    if (this.quiet < BURN.provokeSeconds) return
    this.quiet = 0
    monster.provoke()
  }

  end() {
    this.sim.monster.dazzle(1)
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
  sim.restock('can', BURN.cans)
  sim.monster.summon()
  return new Finale(sim, 'pantemannen', [
    () => new TaskStage(sim, launchers.switches),
    () => new BurnStage(sim),
    () => new TaskStage(sim, launchCage),
    () => new ChoiceStage(sim),
  ])
}
