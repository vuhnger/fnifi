import { bearing } from '../common/math.ts'
import { type Rng, createRng, pick } from '../common/rng.ts'
import { LURKER, SWIM } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { LurkerState, LurkerView } from '../game/state.ts'
import { LAIR, type WaterPoint, findRoute, isClearWater, isInPond, moveTowards, pockets, span } from '../map/pond.ts'
import { spotOf } from '../player/swimming.ts'

const WAIT_DEPTH = 0.75
const GRASP = 0.75

export class Lurker {
  state: LurkerState = 'lurk'
  at: WaterPoint = { ...LAIR }
  isHunting = false
  private yaw = 0
  private pitch = 0
  private target: string | null = null
  private since = 0
  private rest = 0
  private lit = 0
  private unlit = 0
  private route: WaterPoint[] = []
  private repathIn = 0
  private pocket = 0
  private readonly rng: Rng
  private readonly sim: Simulation

  constructor(sim: Simulation, seed: number) {
    this.sim = sim
    this.rng = createRng(seed)
  }

  reset() {
    this.letGo()
    this.state = 'lurk'
    this.at = { ...LAIR }
    this.isHunting = false
    this.rest = LURKER.firstSeconds
  }

  hunt() {
    this.isHunting = true
    this.rest = Math.min(this.rest, LURKER.firstSeconds)
  }

  withdraw() {
    this.isHunting = false
    if (this.state !== 'lurk') this.turnAway()
  }

  view(): LurkerView {
    return { ...this.at, yaw: this.yaw, pitch: this.pitch, state: this.state, target: this.target }
  }

  update(dt: number) {
    this.since += dt
    const isLit = this.sim.diving.divers().some((player) => this.sim.diving.isLighting(player, this.at, LURKER.beam))
    this.lit = isLit ? this.lit + dt : 0
    this.unlit = isLit ? 0 : this.unlit + dt
    this[this.state](dt)
  }

  private get prey() {
    const player = this.sim.players.get(this.target ?? '')
    return player?.status === 'active' && isInPond(player.body) ? player : null
  }

  private enter(state: LurkerState) {
    this.state = state
    this.since = 0
    this.repathIn = 0
    this.sim.emit({ type: 'lurker', act: state, player: this.target, ...this.at })
  }

  private turnAway() {
    this.letGo()
    this.enter('flee')
  }

  private letGo() {
    const prey = this.sim.players.get(this.target ?? '')
    if (this.state === 'hold' && prey) {
      prey.held = false
      prey.allowance = SWIM.burst
    }
    this.target = null
  }

  private faceTowards(to: WaterPoint) {
    this.yaw = bearing(this.at, to)
    this.pitch = Math.atan2(to.y - this.at.y, Math.hypot(to.x - this.at.x, to.z - this.at.z))
  }

  private follow(goal: WaterPoint, pace: number, dt: number) {
    this.repathIn -= dt
    if (this.repathIn <= 0 || this.route.length === 0) {
      this.route = findRoute(this.at, goal)
      this.repathIn = LURKER.repathSeconds
    }
    let left = pace * dt
    while (left > 0 && this.route.length > 0) {
      const away = span(this.at, this.route[0])
      this.at = moveTowards(this.at, this.route[0], left)
      left -= away
      if (left > 0) this.route.shift()
    }
  }

  private choose() {
    const divers = this.sim.diving.divers()
    const { lit, company, breathless } = LURKER.cost
    const costOf = (player: Player) => {
      const near = divers.filter((other) => other !== player && span(spotOf(other), spotOf(player)) < LURKER.company).length
      return span(this.at, spotOf(player)) + (this.sim.isLit(player) ? lit : 0) + near * company + (player.air < 0.3 ? breathless : 0)
    }
    return divers.filter((player) => player.sheltered <= 0 && !this.sim.diving.isBreathing(player)).sort((a, b) => costOf(a) - costOf(b))[0] ?? null
  }

  private lurk(dt: number) {
    this.rest -= dt
    const prey = this.isHunting && this.rest <= 0 ? this.choose() : null
    if (!prey) return
    this.target = prey.id
    const quiet = pockets.flatMap((pocket, index) => (this.sim.diving.isFull(index) && this.sim.diving.divers().every((player) => span(spotOf(player), pocket) > LURKER.waitDistance) ? [index] : []))
    const isPatient = quiet.length > 0 && this.rng() < LURKER.waitChance
    if (isPatient) this.pocket = pick(this.rng, quiet)
    this.enter(isPatient ? 'wait' : 'stalk')
  }

  private wait(dt: number) {
    const pocket = pockets[this.pocket]
    this.follow({ ...pocket, y: pocket.y - WAIT_DEPTH }, LURKER.flee, dt)
    const near = this.sim.diving.divers().find((player) => span(spotOf(player), this.at) < LURKER.waitNotice)
    if (near) {
      this.target = near.id
      this.sim.diving.spoil(this.pocket)
      this.enter('stare')
    } else if (this.since > LURKER.waitSeconds) this.turnAway()
  }

  private stalk(dt: number) {
    const { prey } = this
    if (!prey || prey.sheltered > 0 || this.since > LURKER.stalkSeconds) return this.turnAway()
    if (this.lit > 0) return this.enter('stare')
    const at = spotOf(prey)
    this.faceTowards(at)
    if (span(this.at, at) > LURKER.lungeFrom || !isClearWater(this.at, at)) return this.follow(at, LURKER.stalk, dt)
    if (!this.sim.diving.isBreathing(prey)) this.enter('lunge')
  }

  private stare() {
    const { prey } = this
    if (!prey) return this.turnAway()
    const at = spotOf(prey)
    this.faceTowards(at)
    if (this.lit > this.ofTeam(LURKER.patience)) return this.turnAway()
    if (this.unlit > LURKER.unlitSeconds) this.enter(span(this.at, at) < LURKER.lungeFrom * 1.5 && !this.sim.diving.isBreathing(prey) ? 'lunge' : 'stalk')
  }

  private lunge(dt: number) {
    const { prey } = this
    if (!prey || this.since > LURKER.windUpSeconds + LURKER.lungeSeconds) return this.turnAway()
    if (this.lit > dt) return this.enter('stare')
    const at = spotOf(prey)
    this.faceTowards(at)
    if (this.since < LURKER.windUpSeconds) return
    this.follow(at, LURKER.lunge, dt)
    if (span(this.at, at) > LURKER.reach) return
    prey.held = true
    prey.hold = null
    this.enter('hold')
  }

  private hold(dt: number) {
    const { prey } = this
    if (!prey) return this.turnAway()
    if (this.lit > this.ofTeam(LURKER.breakSeconds)) {
      this.sim.emit({ type: 'lurker', act: 'freed', player: prey.id, ...this.at })
      prey.sheltered = LURKER.windUpSeconds * 4
      return this.turnAway()
    }
    this.follow(LAIR, LURKER.drag, dt)
    const at = spotOf(prey)
    this.faceTowards(at)
    this.sim.diving.place(prey, moveTowards(at, this.at, Math.max(0, span(at, this.at) - GRASP)))
    if (this.since < LURKER.drownSeconds) return
    this.turnAway()
    this.sim.capture(prey, 'caught', 'lurker')
  }

  private flee(dt: number) {
    this.follow(LAIR, LURKER.flee, dt)
    if (span(this.at, LAIR) > 0.1) return
    this.rest = LURKER.restSeconds[this.sim.players.size - 1]
    this.enter('lurk')
  }

  private ofTeam({ alone, together }: { alone: number; together: number }) {
    return this.sim.players.size === 1 ? alone : together
  }
}
