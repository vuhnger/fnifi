import { between, pick, shuffled, type Rng } from '../common/rng.ts'
import { CROWD } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { CrowdView } from '../game/state.ts'
import { EXIT } from '../map/building.ts'
import { type Body, gap } from '../map/world.ts'
import { Crowd, isInArena } from '../monster/crowd.ts'
import { Finale, Stage, bySize } from './finale.ts'

const ROWS = { from: 84, to: 118, step: 0.72, lines: [15.6, 17.3], aisle: 1.1, clear: 1.5 }

abstract class CrowdStage extends Stage {
  protected readonly crowd: Crowd
  protected readonly wanted: number
  protected rush: Body | null = null

  constructor(sim: Simulation, crowd: Crowd) {
    super(sim)
    this.crowd = crowd
    this.wanted = bySize(CROWD.inside, sim)
  }

  update(dt: number) {
    this.crowd.update(dt)
    return false
  }

  struggle(player: Player) {
    this.crowd.struggle(player)
  }

  scene(): CrowdView {
    return { kind: 'crowd', pack: this.crowd.view(), inside: this.crowd.inside, wanted: this.wanted, rush: this.rush }
  }

  end() {
    this.crowd.letGo()
  }
}

class HerdStage extends CrowdStage {
  constructor(sim: Simulation, crowd: Crowd) {
    super(sim, crowd)
    sim.setPower(false)
  }

  update(dt: number) {
    super.update(dt)
    this.sim.supplies.restock('battery', CROWD.batteries, isInArena)
    this.progress = Math.min(1, this.crowd.inside / this.wanted)
    return this.progress === 1
  }
}

class HoldStage extends CrowdStage {
  private readonly rng: Rng
  private readonly fronts: number[]
  private waveIn: number

  constructor(sim: Simulation, crowd: Crowd, rng: Rng) {
    super(sim, crowd)
    this.rng = rng
    this.fronts = shuffled(rng, [...crowd.fronts.keys()]).slice(0, bySize(CROWD.fronts, sim))
    this.waveIn = CROWD.waveSeconds[0] / 2
    sim.setPower(true)
  }

  update(dt: number) {
    super.update(dt)
    this.sim.supplies.restock('battery', CROWD.batteries, isInArena)
    const pace = dt / bySize(CROWD.holdSeconds, this.sim)
    if (this.crowd.inside < this.wanted * CROWD.keep) {
      this.progress = Math.max(0, this.progress - pace * CROWD.slip)
      return false
    }
    this.waveIn -= dt
    if (this.waveIn <= 0) this.press()
    this.progress = Math.min(1, this.progress + pace)
    if (this.progress >= CROWD.darkAt) this.sim.setPower(false)
    return this.progress === 1
  }

  private press() {
    this.waveIn = between(this.rng, ...CROWD.waveSeconds)
    const front = pick(this.rng, this.fronts)
    this.rush = this.crowd.fronts[front].mouth
    this.crowd.charge(front, bySize(CROWD.wave, this.sim))
  }
}

class LeaveStage extends CrowdStage {
  readonly opensExit = true
  private lightsIn: number = CROWD.darkSeconds

  constructor(sim: Simulation, crowd: Crowd) {
    super(sim, crowd)
    sim.setPower(false)
    crowd.settle(createPosts(sim))
  }

  update(dt: number) {
    this.lightsIn -= dt
    if (this.lightsIn <= 0) this.sim.setPower(true)
    return super.update(dt)
  }

  hear(source: Body, radius: number) {
    this.crowd.hear(source, radius)
  }
}

function createPosts(sim: Simulation) {
  const bodies = [...sim.players.values()].map(({ body }) => body)
  const columns = Array.from({ length: Math.floor((ROWS.to - ROWS.from) / ROWS.step) }, (_, index) => ROWS.from + index * ROWS.step)
  return columns
    .filter((x) => Math.abs(x - EXIT.x) > ROWS.aisle)
    .flatMap((x) => ROWS.lines.map((z): Body => ({ floor: EXIT.floor, x, z })))
    .filter((post) => bodies.every((body) => gap(body, post) > ROWS.clear))
    .sort((a, b) => Math.abs(a.x - EXIT.x) - Math.abs(b.x - EXIT.x))
}

export function startCrowdFight(sim: Simulation) {
  const { rng } = sim.objectives.setting()
  const crowd = new Crowd(sim, rng)
  const plan = [() => new HerdStage(sim, crowd), () => new HoldStage(sim, crowd, rng), () => new LeaveStage(sim, crowd)]
  return new Finale(sim, 'crowd', plan.map((open) => () => {
    sim.giveSecondChances()
    return open()
  }))
}
