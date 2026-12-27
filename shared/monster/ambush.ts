import { angleOff, bearing, closest, distance } from '../common/math.ts'
import { type Rng, between } from '../common/rng.ts'
import { hasDanger } from '../game/nights.ts'
import { AMBUSH } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { BLISS_DOOR } from '../map/bliss.ts'
import { type Door, descents, doors, sidesOf } from '../map/building.ts'
import { isWalkable, walkableLine } from '../map/grid.ts'
import { isOpenOn } from '../map/nav.ts'
import { type Body, gap } from '../map/world.ts'
import { isCatchable } from './stench.ts'

type Trap = { door: Door; doorstep: Body; hideout: Body }

const usable = doors.filter(({ id, kind, needsCard }) => kind !== 'lift' && !needsCard && id !== BLISS_DOOR.id && !descents.includes(id))

export class Ambush {
  private trap: Trap | null = null
  private wait = 0
  private readonly sim: Simulation
  private readonly rng: Rng

  constructor(sim: Simulation, rng: Rng) {
    this.sim = sim
    this.rng = rng
  }

  reset() {
    this.trap = null
    this.wait = between(this.rng, ...AMBUSH.firstSeconds)
  }

  update(dt: number) {
    const { night, finale, monster } = this.sim
    if (!hasDanger(night, 'ambush') || finale || monster.state === 'absent') return
    this.wait -= dt
    if (this.trap) this.lurk(this.trap)
    else if (this.wait <= 0) this.prepare()
  }

  private lurk({ door, doorstep, hideout }: Trap) {
    const { monster, world } = this.sim
    if (!monster.isPeering) return this.finish()
    const prey = this.prey().find(({ body }) => gap(body, door) < AMBUSH.burstDistance && [doorstep, hideout].some((spot) => world.canTouch(body, spot)))
    if (prey) {
      this.sim.setDoor(door.id, true, true)
      monster.burst(prey)
      this.finish()
    } else if (this.wait <= 0 || world.doorOpen[door.id]) {
      monster.retreat()
      this.finish()
    }
  }

  private finish() {
    this.trap = null
    this.wait = between(this.rng, ...AMBUSH.restSeconds)
  }

  private prepare() {
    this.wait = AMBUSH.retrySeconds
    const { monster } = this.sim
    if (monster.menace > AMBUSH.mostMenace || !monster.canPeer() || !monster.isUnseenAt(monster.body, this.sim.standing())) return
    this.trap = this.prey().filter(({ speed }) => speed > AMBUSH.pace).map((player) => this.trapFor(player)).find((trap) => trap !== null) ?? null
    if (!this.trap) return
    const { door, hideout } = this.trap
    monster.peer(hideout, bearing(hideout, door))
    this.wait = AMBUSH.patienceSeconds
  }

  private prey() {
    return this.sim.standing().filter((player) => isCatchable(player) && this.sim.turns.allows('monster', player))
  }

  private trapFor({ body, yaw }: Player): Trap | null {
    const { night, monster, world } = this.sim
    const ahead = usable.filter((door) => {
      const away = gap(body, door)
      return away > AMBUSH.range.nearest && away < AMBUSH.range.farthest && !world.doorOpen[door.id] && !world.doorLocked[door.id] && angleOff(body, yaw, door) < AMBUSH.cone
    })
    const traps = ahead.flatMap((door) => {
      const [doorstep, hideout] = sidesOf(door, AMBUSH.behindDoor).sort((a, b) => distance(a, body) - distance(b, body))
      const isHidden = isWalkable(hideout) && isOpenOn(night, hideout) && monster.isUnseenAt(hideout, this.sim.standing())
      return isHidden && walkableLine(body.floor, body, doorstep) ? [{ door, doorstep, hideout }] : []
    })
    return closest(traps, ({ door }) => angleOff(body, yaw, door)) ?? null
  }
}
