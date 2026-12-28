import { shuffled, createRng } from '../common/rng.ts'
import { GRIP, MAW, VALVE } from '../game/rules.ts'
import type { Simulation } from '../game/simulation.ts'
import { SHAFT_HALF, POND_CENTER, gripSpots, valveSpots } from '../map/pond.ts'
import { Finale, Stage } from './finale.ts'

const GATHER_SECONDS = 25
const ESCAPE_BOTTLES = 2

const ofTeam = (sim: Simulation, { alone, together }: { alone: number; together: number }) => (sim.players.size === 1 ? alone : together)

class DiveStage extends Stage {
  private since = 0

  update(dt: number) {
    const present = this.sim.unharmed()
    const divers = this.sim.diving.divers()
    this.progress = divers.length / Math.max(1, present.length)
    this.since = divers.length > 0 ? this.since + dt : 0
    return divers.length > 0 && (divers.length === present.length || this.since > GATHER_SECONDS)
  }
}

class ValveStage extends Stage {
  private isDark = false

  constructor(sim: Simulation) {
    super(sim)
    const { diving, players, night } = sim
    const order = shuffled(createRng(night * 31 + Math.round(sim.time * 10)), [...valveSpots.keys()])
    diving.valves = order.slice(0, VALVE.counts[players.size - 1]).map((id) => ({ id, progress: 0, isTurning: false }))
    diving.lurker.hunt()
  }

  update() {
    const { valves } = this.sim.diving
    const open = valves.filter(({ progress }) => progress === 1).length
    this.progress = open / valves.length
    if (!this.isDark && open > 0 && open >= Math.floor(valves.length / 2)) {
      this.isDark = true
      this.sim.douse(VALVE.blackSeconds)
    }
    return open === valves.length
  }
}

class GripStage extends Stage {
  private readonly regripIn = new Map<number, number>()
  private readonly crew: number

  constructor(sim: Simulation) {
    super(sim)
    const { diving, players } = sim
    this.crew = players.size
    diving.grips = Array.from({ length: GRIP.counts[players.size - 1] }, (_, index) => ({ id: (index % 2) * 8 + ((index * 3) % 8), loosened: 0, isLoose: false }))
    for (const player of players.values()) player.battery = Math.max(player.battery, GRIP.minimumBattery)
    sim.douse(GRIP.blackSeconds)
  }

  update(dt: number) {
    const { diving } = this.sim
    const divers = diving.divers()
    for (const grip of diving.grips) {
      if (grip.isLoose) {
        const left = this.regripIn.get(grip.id)! - dt
        this.regripIn.set(grip.id, left)
        if (left <= 0) this.set(grip, false)
        continue
      }
      const beams = divers.filter((player) => diving.isLighting(player, gripSpots[grip.id], GRIP)).length
      grip.loosened = Math.max(0, grip.loosened + (beams > 0 ? (beams * dt) / ofTeam(this.sim, GRIP.seconds) : -dt / GRIP.fadeSeconds))
      if (grip.loosened >= 1) this.set(grip, true)
    }
    this.progress = diving.grips.filter(({ isLoose }) => isLoose).length / diving.grips.length
    return this.progress === 1
  }

  private set(grip: Simulation['diving']['grips'][number], isLoose: boolean) {
    grip.isLoose = isLoose
    grip.loosened = Number(isLoose)
    this.regripIn.set(grip.id, (ofTeam(this.sim, GRIP.regripSeconds) * this.crew) / Math.max(1, this.sim.unharmed().length))
    this.sim.emit({ type: 'grip', id: grip.id, isLoose })
  }
}

class SurfaceStage extends Stage {
  readonly opensExit = true
  private wait: number = MAW.wait.first
  private isSinking = false

  constructor(sim: Simulation) {
    super(sim)
    sim.diving.maw = MAW.lowest
    sim.diving.lurker.withdraw()
  }

  update(dt: number) {
    const { diving } = this.sim
    diving.pull = Math.min(MAW.pull, diving.pull + (dt * MAW.pull) / MAW.pullSeconds)
    this.wait -= dt
    if (this.wait <= 0) this.rise(dt)
    return false
  }

  private rise(dt: number) {
    const { diving } = this.sim
    const before = diving.maw!
    if (this.isSinking) {
      diving.maw = Math.max(MAW.lowest, before - MAW.sink * dt)
      if (diving.maw > MAW.lowest) return
      this.isSinking = false
      this.wait = MAW.wait.next
      return
    }
    if (before === MAW.lowest) this.sim.emit({ type: 'maw', act: 'rise' })
    diving.maw = before + ofTeam(this.sim, MAW.rise) * dt
    for (const player of diving.divers()) {
      const isAbove = Math.abs(player.body.x - POND_CENTER.x) < SHAFT_HALF && Math.abs(player.body.z - POND_CENTER.z) < SHAFT_HALF
      if (isAbove && player.sheltered <= 0 && player.height < diving.maw) this.sim.capture(player, 'caught', 'lurker')
    }
    if (diving.maw < MAW.highest) return
    this.isSinking = true
    this.sim.emit({ type: 'maw', act: 'sink' })
  }
}

export function startPondFight(sim: Simulation) {
  sim.supplies.stockEscape(ESCAPE_BOTTLES * sim.players.size)
  const plan = [() => new DiveStage(sim), () => new ValveStage(sim), () => new GripStage(sim), () => new SurfaceStage(sim)]
  return new Finale(sim, 'pond', plan.map((open) => () => {
    sim.giveSecondChances()
    return open()
  }))
}
