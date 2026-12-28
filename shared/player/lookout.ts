import { MARK } from '../game/rules.ts'
import { distanceToWalkable, nearestWalkable } from '../map/grid.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { type PlayerStatus, isUnharmed } from '../game/state.ts'
import { isInPond } from '../map/pond.ts'
import type { Body } from '../map/world.ts'

type HunterView = Body & { yaw: number }
export type LookoutView = { hunters: HunterView[]; restSeconds: number }
export type MarkView = Body & { player: string; since: number }

const WATCHING: ReadonlySet<PlayerStatus> = new Set<PlayerStatus>(['downed', 'dead', 'waiting'])

export function markAt(place: Body): Body | null {
  return isInPond(place) || distanceToWalkable(place) > MARK.slack ? null : nearestWalkable(place)
}

const isWalking = (player: Player) => isUnharmed(player) && player.taken !== 'possessed'

export class Lookouts {
  private readonly marks = new Map<string, MarkView>()
  private readonly sim: Simulation

  constructor(sim: Simulation) {
    this.sim = sim
  }

  reset() {
    this.marks.clear()
  }

  mark(player: Player, place: Body) {
    const spot = markAt(place)
    if (!spot || !this.isLookout(player) || this.restSeconds(player) > 0) return
    const { floor, x, z } = spot
    this.marks.set(player.id, { player: player.id, floor, x, z, since: this.sim.time })
  }

  view(viewer?: string): LookoutView | null {
    const player = this.find(viewer)
    return player && this.isLookout(player) ? { hunters: this.hunters(player), restSeconds: Math.ceil(this.restSeconds(player)) } : null
  }

  visibleMarks(viewer?: string): MarkView[] {
    const player = this.find(viewer)
    if (!player || !(isWalking(player) || this.isLookout(player))) return []
    return [...this.marks.values()].filter(({ player: id, since }) => this.sim.players.has(id) && this.sim.time < since + MARK.seconds)
  }

  private find(viewer?: string) {
    return viewer === undefined ? undefined : this.sim.players.get(viewer)
  }

  private isLookout({ status, recovering }: Player) {
    return this.sim.phase === 'playing' && WATCHING.has(status) && !recovering && [...this.sim.players.values()].some(isWalking)
  }

  private restSeconds({ id }: Player) {
    const { since } = this.marks.get(id) ?? { since: -Infinity }
    return Math.max(0, since + MARK.seconds + MARK.restSeconds - this.sim.time)
  }

  private hunters({ id }: Player): HunterView[] {
    const { monster, surgeon, follower, guardRobot, drone, possession, finale, diving, objectives, lecturer } = this.sim
    const scene = finale?.view().scene
    const guests = objectives.view(id)?.pub?.risen ?? []
    const present = [monster.state === 'absent' ? null : monster.view(), surgeon.view(), follower.view(id), guardRobot.view(), drone.view(), possession.view(), scene?.kind === 'toddler' ? scene : null, diving.hunter(), ...guests, lecturer.view()]
    return present.flatMap((hunter) => (hunter ? [{ floor: hunter.floor, x: hunter.x, z: hunter.z, yaw: hunter.yaw }] : []))
  }
}
