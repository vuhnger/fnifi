import { angleOff, bearing, closest } from '../common/math.ts'
import { type Rng, between, shuffled } from '../common/rng.ts'
import { hasDanger } from '../game/nights.ts'
import { AMBUSH } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { walkableLine } from '../map/grid.ts'
import { gap } from '../map/world.ts'
import { type Entrance, entrancesAround, findEntrance, findPrey } from './entrances.ts'

export class Ambush {
  private trap: Entrance | null = null
  private wait = 0
  private sought = 0
  private feintLeft = Infinity
  private wasBusy = false
  private isAway = false
  private readonly sim: Simulation
  private readonly rng: Rng

  constructor(sim: Simulation, rng: Rng) {
    this.sim = sim
    this.rng = rng
  }

  reset() {
    this.trap = null
    this.sought = 0
    this.feintLeft = Infinity
    this.wasBusy = this.isAway = false
    this.wait = between(this.rng, ...AMBUSH.firstSeconds)
  }

  update(dt: number) {
    const { night, finale, hasTruce, monster } = this.sim
    this.isAway &&= monster.state === 'absent'
    if (!hasDanger(night, 'ambush') || finale || hasTruce || (monster.state === 'absent' && !this.isAway)) return
    this.wait -= dt
    if (this.isAway) return this.comeBack()
    this.watchChase(dt)
    if (this.trap) this.lurk(this.trap)
    else if (this.wait <= 0) this.prepare()
  }

  private lurk({ door, doorstep, hideout }: Entrance) {
    const { monster, world } = this.sim
    if (!monster.isPeering) return this.finish()
    const prey = findPrey(this.sim).find(({ body }) => gap(body, door) < AMBUSH.burstDistance && [doorstep, hideout].some((spot) => world.canTouch(body, spot)))
    if (prey) {
      this.sim.setDoor(door.id, true, true)
      monster.burst(prey)
      this.strike()
    } else if (this.wait <= 0 || world.doorOpen[door.id]) {
      monster.retreat()
      this.finish()
    }
  }

  private watchChase(dt: number) {
    const { monster } = this.sim
    this.feintLeft = monster.state === 'chase' ? this.feintLeft - dt : Infinity
    if (this.feintLeft <= 0) this.feign()
    else if (this.wasBusy && monster.state === 'search' && this.rng() < AMBUSH.leaveChance) this.leave()
    this.wasBusy = monster.state === 'chase' || monster.state === 'stunned'
  }

  private feign() {
    const { monster } = this.sim
    if (!this.leave() && !monster.dart()) monster.retreat()
  }

  private leave() {
    const { monster } = this.sim
    this.isAway = monster.hide()
    if (!this.isAway) return false
    monster.changeForm()
    this.sought = 0
    this.wait = between(this.rng, ...AMBUSH.returnSeconds)
    return true
  }

  private comeBack() {
    if (this.wait > 0 || this.raid()) return
    this.wait = AMBUSH.retrySeconds
    this.sought += AMBUSH.retrySeconds
    if (this.sought > AMBUSH.seekSeconds) this.sim.monster.summon()
  }

  private strike() {
    this.finish()
    const { chance, seconds } = AMBUSH.feint
    this.feintLeft = this.rng() < chance ? between(this.rng, ...seconds) : Infinity
  }

  private finish() {
    this.trap = null
    this.sought = 0
    this.wait = between(this.rng, ...AMBUSH.restSeconds)
  }

  private prepare() {
    this.wait = AMBUSH.retrySeconds
    const { monster } = this.sim
    if (monster.menace > AMBUSH.mostMenace || !monster.isAtLeisure || !monster.isUnseenAt(monster.body, this.sim.standing())) return
    this.sought += AMBUSH.retrySeconds
    if (this.sought > AMBUSH.seekSeconds) return void this.raid()
    if (!monster.canPeer()) return
    this.trap = findPrey(this.sim).filter(({ speed }) => speed > AMBUSH.pace).map((player) => this.findTrap(player)).find((trap) => trap !== null) ?? null
    if (!this.trap) return
    const { door, hideout } = this.trap
    monster.peer(hideout, bearing(hideout, door))
    this.wait = AMBUSH.patienceSeconds
  }

  private raid() {
    const { monster } = this.sim
    const [prey] = shuffled(this.rng, findPrey(this.sim))
    const entrance = prey && findEntrance(this.sim, monster, this.rng, prey)
    if (!entrance) return false
    monster.raid(entrance, prey)
    this.strike()
    return true
  }

  private findTrap({ body, yaw }: Player): Entrance | null {
    const { monster, world } = this.sim
    const traps = entrancesAround(this.sim, monster, body, AMBUSH.range)
      .filter(({ door, doorstep }) => !world.doorOpen[door.id] && angleOff(body, yaw, door) < AMBUSH.cone && walkableLine(body.floor, body, doorstep))
    return closest(traps, ({ door }) => angleOff(body, yaw, door))
  }
}
