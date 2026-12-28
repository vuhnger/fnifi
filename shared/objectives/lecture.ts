import { bearing, wrapAngle } from '../common/math.ts'
import { roomAt } from '../map/building.ts'
import { pick } from '../common/rng.ts'
import { LECTURE } from '../game/rules.ts'
import type { Player } from '../game/simulation.ts'
import type { LectureStage, LectureView } from '../game/state.ts'
import { type Hall, hallsOn } from './halls.ts'
import { Objective, type Setting, type Site, getTimeLimit } from './objective.ts'
import { type Placement, listSiteRooms, measureWalk } from './sites.ts'

export class Lecture extends Objective {
  readonly kind = 'lecture'
  readonly hall: Hall
  stage: LectureStage = 'gather'
  private readonly occupants = new Map<Site, string>()
  private readonly awayFor = new Map<string, number>()
  private shown = 0
  private missing: string[] = []
  private victim: string | null = null

  constructor(setting: Setting, hall: Hall) {
    const seats = hall.seats.slice(0, setting.sim.players.size).map((seat): Placement => ({ floor: hall.floor, room: hall.room, kind: 'seat', ...seat }))
    super(setting, seats, seats.map(() => LECTURE.sitSeconds), getTimeLimit(setting.sim, seats) + LECTURE.gatherSeconds)
    this.hall = hall
  }

  get needsPeace() {
    return this.stage !== 'gather'
  }

  get venue() {
    return this.hall
  }

  get completion() {
    return this.stage === 'gather' ? super.completion : Math.min(1, this.shown / LECTURE.seconds)
  }

  protected get lecture(): LectureView {
    const { floor, room } = this.hall
    return { stage: this.stage, floor, room, shown: this.shown, missing: this.missing, victim: this.victim }
  }

  protected apart() {
    return false
  }

  protected holdable(site: Site) {
    return !this.isOccupied(site) && (this.stage === 'gather' || this.stage === 'watch')
  }

  protected wanted(site: Site) {
    return this.holdable(site)
  }

  protected permits(player: Player) {
    return !player.seat
  }

  protected keeps(site: Site) {
    return this.isOccupied(site)
  }

  protected engage(site: Site) {
    const player = this.sim.players.get(site.holder ?? '')
    if (!player) return
    this.occupants.set(site, player.id)
    this.sim.sit(player, this.hall.seats[this.sites.indexOf(site)])
  }

  protected advance(dt: number) {
    for (const site of this.occupants.keys()) if (!this.isOccupied(site)) this.vacate(site)
    if (this.stage === 'gather') this.gather()
    else if (this.stage === 'watch') this.watch(dt)
    else this.left += dt
    if (this.stage === 'cut' && !this.sim.kidnapping.isActive) this.afterCut()
    else if (this.stage === 'hunt' && !this.sim.possession.isActive) this.outcome = this.sim.possession.isSurvived ? 'completed' : 'failed'
  }

  private isOccupied(site: Site) {
    return Boolean(this.sim.players.get(this.occupants.get(site) ?? '')?.seat)
  }

  private vacate(site: Site) {
    this.occupants.delete(site)
    site.charge = 0
    site.engaged = false
  }

  private afterCut() {
    this.stage = 'hunt'
    for (const player of this.sim.players.values()) this.sim.rise(player)
    if (!this.sim.possession.isActive) this.outcome = this.sim.unharmed().length > 0 ? 'completed' : 'failed'
  }

  private gather() {
    const players = this.sim.unharmed()
    this.missing = players.filter(({ seat }) => !seat).map(({ id }) => id)
    if (players.length === 0 || this.missing.length > 0 || !this.isPeaceful()) return
    this.stage = 'watch'
    this.limit = this.left = LECTURE.seconds + LECTURE.spareSeconds
  }

  private isPeaceful() {
    const players = [...this.sim.players.values()]
    return this.sim.monster.isCalm && players.every(({ status, taken, held }) => status !== 'downed' && !taken && !held)
  }

  private watch(dt: number) {
    const players = this.sim.unharmed()
    for (const player of players) this.awayFor.set(player.id, this.isWatching(player) ? 0 : (this.awayFor.get(player.id) ?? 0) + dt)
    this.missing = players.filter(({ id, seat }) => !seat || this.awayFor.get(id)! > LECTURE.lookAwaySeconds).map(({ id }) => id)
    if (players.length === 0 || this.missing.length > 0) return
    this.shown += dt
    if (this.shown < LECTURE.seconds) return
    const victim = pick(this.rng, players)
    this.victim = victim.id
    this.stage = 'cut'
    for (const site of this.sites) site.done = true
    this.sim.kidnapping.begin(victim, this.hall)
  }

  private isWatching({ seat, body, yaw, pitch }: Player) {
    return seat !== null && Math.abs(wrapAngle(bearing(body, this.hall) - yaw)) < LECTURE.cone.yaw && Math.abs(pitch) < LECTURE.cone.pitch
  }

  cleanup() {
    this.sim.kidnapping.cancel()
  }
}

export function launchLecture(setting: Setting) {
  const { sim, rng } = setting
  const isHaunted = (hall: Hall) => sim.oddities?.view().some(({ floor, x, z }) => floor === hall.floor && roomAt(floor, x, z)?.id === hall.room)
  const isUsable = (hall: Hall) => !isHaunted(hall) && !sim.world.doorLocked[hall.door.id] && listSiteRooms('seat', sim.night).some(({ floor, id }) => floor === hall.floor && id === hall.room)
  const usable = hallsOn(sim.night).filter(isUsable)
  if (usable.length === 0) return null
  const approach = (hall: Hall) => Math.max(...sim.standing().map(({ body }) => measureWalk(hall, body)))
  return new Lecture(setting, pick(rng, usable.sort((a, b) => approach(a) - approach(b)).slice(0, 3)))
}
