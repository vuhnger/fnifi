import { Objective, PACE, type Setting, type Site, limitFor } from './objective.ts'
import { type Placement, ahead, standAt, walkBetween, walkFrom } from './sites.ts'
import { clamp, distance } from '../common/math.ts'
import { CARRY } from '../game/rules.ts'
import type { Player } from '../game/simulation.ts'
import type { ObjectiveView } from '../game/state.ts'
import { isSolid, passages, roomAt, stairAt } from '../map/building.ts'
import { isWalkable } from '../map/nav.ts'
import { isInSpace } from '../map/universe.ts'
import type { Body } from '../map/world.ts'
import { isInLift } from '../objects/lift.ts'

export function canRest(body: Body) {
  if (isInSpace(body) || isInLift(body) || stairAt(body.floor, body.x, body.z) || !isWalkable(body)) return false
  const room = roomAt(body.floor, body.x, body.z)
  return room !== null && !isSolid(room) && passages.every((door) => door.floor !== body.floor || distance(door, body) > door.width / 2 + CARRY.fromDoor)
}

export class Delivery extends Objective {
  readonly kind = 'delivery'
  private readonly way: number
  private carrier: string | null = null
  private rest: Body
  private wound = 0

  constructor(setting: Setting, sites: readonly Placement[]) {
    const way = walkBetween(sites[0], sites[1])
    super(setting, sites, [CARRY.liftSeconds, CARRY.connectSeconds], limitFor(setting.sim, sites) - CARRY.haste + (way / PACE) * (1 / CARRY.pace - 1))
    this.way = way
    this.rest = CARRY.fromWall.map((gap) => ahead(sites[0], gap)).find(canRest) ?? standAt(sites[0])
    this.moveTo(this.rest, sites[0].yaw)
  }

  get bearer() {
    return this.carrier
  }

  private get load() {
    return this.sites[0]
  }

  protected holdable(site: Site) {
    return site !== this.load || this.carrier === null
  }

  protected charges(site: Site) {
    return (site === this.load) === (this.carrier === null)
  }

  protected keeps(site: Site) {
    return site === this.load && this.carrier !== null
  }

  protected wanted(site: Site) {
    return site !== this.load && this.carrier !== null
  }

  protected permits(player: Player, site: Site) {
    return site === this.load || player.id === this.carrier
  }

  protected engage(site: Site) {
    if (site !== this.load) return
    const player = this.sim.players.get(site.holder!)!
    player.hold = null
    this.carrier = player.id
    this.wound = player.wounded
  }

  protected apart() {
    return this.carrier !== null && this.sim.standing().length > 1
  }

  get completion() {
    return clamp(1 - walkFrom(this.sites[1], this.load) / this.way, 0, 1)
  }

  protected advance() {
    const desk = this.sites[1]
    if (desk.engaged) {
      this.settle(desk)
      this.outcome = 'completed'
      return
    }
    if (this.carrier === null) return
    const player = this.sim.players.get(this.carrier)
    if (!player || !this.canCarry(player)) return this.putDown(this.rest, this.load.yaw, CARRY.noise.drop)
    this.wound = player.wounded
    if (canRest(player.body)) this.rest = { ...player.body }
    this.moveTo(player.body, player.yaw + Math.PI)
  }

  lower(player: Player, yaw = player.yaw) {
    if (player.id !== this.carrier) return
    const { floor } = player.body
    const reached = { floor, ...this.sim.world.reach(floor, player.body, yaw, CARRY.armLength) }
    const spot = [reached, player.body].find(canRest)
    if (spot) this.putDown(spot, yaw + Math.PI, CARRY.noise.lower)
    else this.announce(this.load, 'denied', player.id)
  }

  private canCarry({ status, taken, held, wounded, body }: Player) {
    return status === 'active' && !taken && !held && wounded <= this.wound && !isInSpace(body)
  }

  private putDown(spot: Body, yaw: number, noise: number) {
    this.carrier = null
    this.load.charge = 0
    this.moveTo(spot, yaw)
    this.sim.noise(spot, noise)
  }

  private moveTo({ floor, x, z }: Body, yaw: number) {
    Object.assign(this.load, { floor, x, z, yaw, room: roomAt(floor, x, z)?.id ?? this.load.room })
  }

  view(viewer?: string): ObjectiveView {
    const view = super.view(viewer)
    if (this.carrier !== null) view.sites[0].holder = this.carrier
    return view
  }
}
