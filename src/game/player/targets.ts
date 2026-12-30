import { Vector3 } from 'three'
import { type Door, type Floor, EXIT, FILAMENT_PRINTER, FLOOR_HEIGHT, LOTTERY_PANEL, MACHINES, MICROWAVE, NEST, doors, heightAt, isMachineOn } from '../../../shared/map/building.ts'
import { isWalledUp } from '../../../shared/map/breaches.ts'
import { lockers } from '../../../shared/map/furniture/furniture.ts'
import { LIFT_PANEL, isInLift, liftButtons, liftDoorOn } from '../../../shared/objects/lift.ts'
import { BREAKER, type Item, hasRoom, REACH } from '../../../shared/game/rules.ts'
import { GATE, SPACE_GATE, isInSpace, planets } from '../../../shared/map/universe.ts'
import { considerPond } from './pondTargets.ts'
import { CONSOLE, TELETYPE, isInReplica } from '../../../shared/map/terminals.ts'
import { type Action, type DescentView, type LiftView, type ObjectiveKind, type MicrowaveView, type ObjectiveView, type PlanetView, type PlayerView, type PrinterView, type SiteView, type Snapshot, type TrapView, type UniverseView, canBeHelped } from '../../../shared/game/state.ts'
import { distance } from '../../../shared/common/math.ts'
import { canUse, isCarriedLoad } from '../../../shared/objectives/sites.ts'
import { isLotteryOpen } from '../../../shared/objects/lottery.ts'
import { canReturn, canStake } from '../../../shared/player/deliveries.ts'
import { canHide } from '../../../shared/player/hiding.ts'
import { canLoot } from '../../../shared/player/theft.ts'
import { type TouchKind, canAnswer, touchablesOn } from '../../../shared/objects/touch.ts'
import type { Fixture } from '../../../shared/map/replica.ts'
import { type World, groundAt, isBeside } from '../../../shared/map/world.ts'
import { POND_EDGE, isInPond } from '../../../shared/map/pond.ts'
import { displacementAt } from '../../render/engine/displacement.ts'

const LYING_RADIUS = 0.95
const BIKE_RADIUS = 0.8
const TOY_RADIUS = 0.7
const FIXTURE_RADIUS = 0.8
const BUTTON_RADIUS = 0.2

type GateReady = 'enter' | 'leave' | 'closed' | 'shut'
type MicrowaveReady = 'load' | 'take' | 'running' | 'dark' | 'empty' | 'full'

export type Target =
  | { kind: 'item'; item: Item; action: Action }
  | { kind: 'door'; open: boolean; locked: boolean; card: 'held' | 'missing' | null; action: Action }
  | { kind: 'lift'; floor: Floor; state: 'call' | 'ride' | 'coming' | 'locked' | 'dark'; action: Action }
  | { kind: 'locker'; isLaden: boolean; action: Action }
  | { kind: 'machine'; machine: number; ready: 'feed' | 'elsewhere' | 'empty' | 'dark' | 'off'; action: Action }
  | { kind: 'ticket'; ready: 'feed' | 'elsewhere' | 'empty' | 'dark' | 'closed'; prize: number; action: Action }
  | { kind: 'microwave'; ready: MicrowaveReady; action: Action }
  | { kind: 'filamentPrinter'; stage: Exclude<PrinterView['stage'], 'done'>; action: Action }
  | { kind: 'breaker'; action: Action }
  | { kind: 'bike'; action: Action }
  | { kind: 'revive'; name: string; action: Action }
  | { kind: 'pond'; use: 'air' | 'valve' | 'in' | 'out'; name?: string; action: Action }
  | { kind: 'trap'; use: 'disarm' | 'struggle'; action: Action }
  | { kind: 'trap'; use: 'free'; name: string; action: Action }
  | { kind: 'struggle'; action: Action }
  | { kind: 'toy'; action: Action }
  | { kind: 'exit'; ready: 'open' | 'key' | 'locked'; action: Action }
  | { kind: 'nest'; action: Action }
  | { kind: 'gate'; ready: GateReady; action: Action }
  | { kind: 'station'; planet: PlanetView; action: Extract<Action, { type: 'answer' }> }
  | { kind: 'vending'; action: Extract<Action, { type: 'buy' }> }
  | { kind: 'touch'; touch: Exclude<TouchKind, 'vending'>; action: Action }
  | { kind: 'site'; site: SiteView; objective: ObjectiveKind; usable: boolean; action: Action }
  | { kind: 'teletype'; ready: 'enter' | 'leave' | 'closed'; action: Action }
  | { kind: 'console'; isManned: boolean; action: Action }
  | { kind: 'punch'; isDone: boolean; action: Action }
  | { kind: 'reader'; missing: number; isFed: boolean; action: Action }
  | { kind: 'gateway'; isOpen: boolean; action: Action }
  | { kind: 'keypad'; site: SiteView; usable: boolean; action: Extract<Action, { type: 'code' }> }

export type View = { floor: Floor; x: number; z: number; eye: number; yaw: number; pitch: number }
export type Surroundings = { world: World; items: Item[]; players: PlayerView[]; self: PlayerView; night: number; powered: boolean; quota: number; deposited: number; prize: number; exitOpen: boolean; microwave: MicrowaveView; printer: PrinterView; lift: LiftView; traps: readonly TrapView[]; universe: UniverseView; descent: DescentView; bike: Snapshot['bike']; monster: Snapshot['monster']; finale?: Snapshot['finale']; objective?: ObjectiveView | null; dive?: Snapshot['dive']; answering?: ReadonlySet<number> }

const holds = new Set<Target['kind']>(['machine', 'microwave', 'breaker', 'revive', 'site', 'trap', 'bike', 'toy'])
export const isHold = (target: Target) => holds.has(target.kind) || target.action.type === 'hold'

function siteTarget(site: SiteView, { kind, named, assignment }: ObjectiveView, self: PlayerView): Target {
  if (kind === 'code' && (site.state === 'waiting' || site.state === 'denied')) return { kind: 'keypad', site, usable: site.state !== 'denied', action: { type: 'code', site: site.id, digits: '' } }
  const free = site.holder === null || site.holder === self.id
  return { kind: 'site', site, objective: kind, usable: free && (named === null || named === self.id) && (site.kind !== 'desk' || self.laden) && !(site.kind === 'page' && assignment?.isFull), action: { type: 'hold', kind: 'objective', site: site.id } }
}

function microwaveReady({ stage }: MicrowaveView, { bag }: PlayerView, powered: boolean): MicrowaveReady {
  if (stage === 'done') return hasRoom(bag, 'socks') ? 'take' : 'full'
  if (!powered) return 'dark'
  if (stage === 'running') return 'running'
  return bag.includes('socks') ? 'load' : 'empty'
}

function liftTarget(floor: Floor, { world, powered, lift }: Surroundings, free: 'call' | 'ride'): Target {
  const isLocked = world.doorLocked[liftDoorOn(floor)!.id]
  const state = isLocked ? 'locked' : !powered ? 'dark' : lift.stops.includes(floor) ? 'coming' : free
  return { kind: 'lift', floor, state, action: { type: 'lift', floor } }
}

function doorTarget({ id, needsCard }: Door, { world, self }: Surroundings): Target {
  const locked = world.doorLocked[id]
  const card = !locked || !needsCard ? null : self.bag.includes('card') ? 'held' : 'missing'
  return { kind: 'door', open: world.doorOpen[id], locked, card, action: { type: 'door', id } }
}

function trapTarget({ id, held }: TrapView, self: PlayerView, players: readonly PlayerView[]): Target {
  const action: Action = { type: 'hold', kind: 'trap', trap: id }
  if (held === null) return { kind: 'trap', use: 'disarm', action }
  if (held === self.id) return { kind: 'trap', use: 'struggle', action }
  return { kind: 'trap', use: 'free', name: players.find((player) => player.id === held)?.name ?? '', action }
}

function gateTarget({ universe, finale }: Surroundings): Target {
  return { kind: 'gate', ready: universe.isOpen ? 'enter' : finale ? 'shut' : 'closed', action: { type: 'gate' } }
}

function findSpaceTarget(view: View, { universe }: Surroundings): Target | null {
  if (aimScore(view, { ...SPACE_GATE, y: 0 }, 1.1, { upright: true }) < Infinity) return { kind: 'gate', ready: 'leave', action: { type: 'gate' } }
  const planet = universe.planets.find((_, index) => distance(planets[index], view) <= REACH)
  return planet ? { kind: 'station', planet, action: { type: 'answer', question: planet.question?.id ?? 0, choice: 0 } } : null
}

function findReplicaTarget(view: View, { world: { replica }, descent: { run } }: Surroundings): Target | null {
  if (!replica || !run) return null
  const { terminal, punches, reader, stairs } = replica.layout
  const room = replica.roomAt(view).id
  const fixtures: { at: Fixture; target: Target }[] = [
    { at: terminal, target: { kind: 'teletype', ready: 'leave', action: { type: 'teletype' } } },
    { at: reader, target: { kind: 'reader', missing: run.needed - run.cards, isFed: run.isFed, action: { type: 'hold', kind: 'deck' } } },
    { at: stairs, target: { kind: 'gateway', isOpen: run.isFed, action: { type: 'descend' } } },
    ...punches.map((at, punch) => ({ at, target: { kind: 'punch', isDone: run.punches[punch] >= 1, action: { type: 'hold', kind: 'card', punch } } as const })),
  ]
  const [nearest] = fixtures
    .filter(({ at }) => at.room === room)
    .map(({ at, target }) => ({ target, score: aimScore(view, { ...at, floor: view.floor, y: 0 }, FIXTURE_RADIUS, { upright: true }) }))
    .sort((a, b) => a.score - b.score)
  return nearest?.score < Infinity ? nearest.target : null
}

type Point = { floor: number; x: number; y: number; z: number }

type Aim = { upright?: boolean; reach?: number }
export type Consider = (at: Point, radius: number, target: () => Target, aim?: Aim & { blocked?: boolean }) => void

const [eyeShift, targetShift] = [new Vector3(), new Vector3()]

function aimScore(view: View, at: Point, radius: number, { upright = false, reach = REACH }: Aim) {
  const dx = at.x - view.x
  const dz = at.z - view.z
  if (at.floor !== view.floor || Math.hypot(dx, dz) > reach) return Infinity
  const eye = displacementAt({ x: view.x, y: view.eye, z: view.z }, eyeShift)
  const shift = displacementAt(upright ? { x: at.x, y: view.eye, z: at.z } : at, targetShift).sub(eye)
  const [aimX, aimZ] = [dx + shift.x, dz + shift.z]
  const dy = upright ? 0 : at.y - view.eye + shift.y
  const pitch = upright ? 0 : view.pitch
  const ray = { x: Math.sin(view.yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.cos(view.yaw) * Math.cos(pitch) }
  const along = Math.max(0, aimX * ray.x + dy * ray.y + aimZ * ray.z)
  const miss = Math.hypot(aimX - ray.x * along, dy - ray.y * along, aimZ - ray.z * along) / radius
  return miss > 1 ? Infinity : miss + Math.hypot(dx, dy, dz) * 0.15
}

function machineReady({ self, night, powered }: Surroundings, machine: number) {
  if (!isMachineOn(night, MACHINES[machine])) return 'off'
  if (!powered) return 'dark'
  if (canReturn(self, machine)) return 'feed'
  return self.deliveries.length > 0 ? 'elsewhere' : 'empty'
}

function getTicketState({ self, powered, deposited, quota }: Surroundings, machine: number) {
  if (!powered) return 'dark'
  if (!isLotteryOpen({ deposited, quota })) return 'closed'
  if (canStake(self, machine)) return 'feed'
  return self.deliveries.length > 0 ? 'elsewhere' : 'empty'
}

const createMachineTarget = (surroundings: Surroundings, machine: number): Target => ({ kind: 'machine', machine, ready: machineReady(surroundings, machine), action: { type: 'hold', kind: 'machine' } })
const createTicketTarget = (surroundings: Surroundings, machine: number): Target => ({ kind: 'ticket', ready: getTicketState(surroundings, machine), prize: surroundings.prize, action: { type: 'hold', kind: 'ticket' } })

function considerLottery(consider: Consider, surroundings: Surroundings) {
  const { night, prize } = surroundings
  const { y, ahead, buttons } = LOTTERY_PANEL
  if (prize === 0) return
  for (const [machine, place] of MACHINES.entries()) {
    if (!isMachineOn(night, place)) continue
    const [sin, cos] = [Math.sin(place.yaw), Math.cos(place.yaw)]
    const locate = (side: number) => ({ floor: place.floor, x: place.x + cos * side + sin * ahead, y: place.floor * FLOOR_HEIGHT + y, z: place.z - sin * side + cos * ahead })
    consider(locate(buttons.return), BUTTON_RADIUS, () => createMachineTarget(surroundings, machine), { blocked: false })
    consider(locate(buttons.ticket), BUTTON_RADIUS, () => createTicketTarget(surroundings, machine), { blocked: false })
  }
}

function considerFixtures(consider: Consider, surroundings: Surroundings) {
  const { self, powered, exitOpen, microwave, dive, printer: { stage } } = surroundings
  for (const [machine, place] of MACHINES.entries()) consider({ ...place, y: 0 }, 0.7, () => createMachineTarget(surroundings, machine), { upright: true, blocked: false })
  consider({ ...MICROWAVE, y: 0 }, 0.4, () => ({ kind: 'microwave', ready: microwaveReady(microwave, self, powered), action: { type: 'hold', kind: 'microwave' } }), { upright: true, blocked: false })
  if (stage !== 'done') consider({ ...FILAMENT_PRINTER, y: 0 }, 0.4, () => ({ kind: 'filamentPrinter', stage, action: { type: 'print' } }), { upright: true, blocked: false })
  if (!powered) consider({ ...BREAKER, y: 0 }, 0.5, () => ({ kind: 'breaker', action: { type: 'hold', kind: 'breaker' } }), { upright: true, blocked: false })
  consider({ ...EXIT, y: 0 }, 1.2, () => ({ kind: 'exit', ready: self.bag.includes('key') ? 'key' : exitOpen ? 'open' : 'locked', action: { type: 'exit' } }), { upright: true, reach: REACH + 0.5, blocked: false })
  if (self.bag.includes('last')) consider({ ...NEST, y: 0 }, 1.4, () => ({ kind: 'nest', action: { type: 'nest' } }), { upright: true, reach: REACH + 0.5 })
  if (dive) consider({ ...POND_EDGE, y: 0 }, 1.1, () => ({ kind: 'pond', use: 'in', action: { type: 'dive' } }), { upright: true, blocked: false })
}

function considerTerminals(consider: Consider, { descent: { isOpen, operator } }: Surroundings) {
  consider({ ...TELETYPE, y: 0 }, FIXTURE_RADIUS, () => ({ kind: 'teletype', ready: isOpen ? 'enter' : 'closed', action: { type: 'teletype' } }), { upright: true, blocked: false })
  consider({ ...CONSOLE, y: 0 }, FIXTURE_RADIUS, () => ({ kind: 'console', isManned: operator !== null, action: { type: 'console' } }), { upright: true, blocked: false })
}

function considerBike(consider: Consider, surroundings: Surroundings) {
  if (canLoot(surroundings.self, surroundings)) consider({ ...surroundings.bike, y: 0 }, BIKE_RADIUS, () => ({ kind: 'bike', action: { type: 'hold', kind: 'bike' } }), { upright: true })
}

function considerToys(consider: Consider, { finale }: Surroundings) {
  if (finale?.scene?.kind !== 'toddler') return
  finale.scene.boxes.forEach((box, toy) => consider({ ...box, y: 0 }, TOY_RADIUS, () => ({ kind: 'toy', action: { type: 'hold', kind: 'toy', toy } }), { upright: true }))
}

function considerFriends(consider: Consider, view: View, { self, players, night }: Surroundings) {
  for (const player of players) {
    if (player.id === self.id || !canBeHelped(player, night)) continue
    if (!isBeside(view, player, REACH)) continue
    consider({ ...player, floor: view.floor, y: groundAt(player.floor, player.x, player.z) + 0.3 }, LYING_RADIUS, () => ({ kind: 'revive', name: player.name, action: { type: 'hold', kind: 'revive', player: player.id } }))
  }
}

function considerItems(consider: Consider, items: Surroundings['items']) {
  for (const item of items) {
    consider({ floor: item.floor, x: item.x, y: item.floor * FLOOR_HEIGHT + item.y + 0.1, z: item.z }, 0.28, () => ({ kind: 'item', item, action: { type: 'item', id: item.id } }))
  }
}

function considerTouchables(consider: Consider, { floor }: View, { powered, answering }: Surroundings) {
  for (const touchable of touchablesOn(floor)) {
    if (answering?.has(touchable.id) || !canAnswer(touchable, powered)) continue
    const { id, kind, x, y, z, radius } = touchable
    consider({ floor, x, y: floor * FLOOR_HEIGHT + y, z }, radius, () => (kind === 'vending' ? { kind, action: { type: 'buy', machine: id, choice: 0 } } : { kind: 'touch', touch: kind, action: { type: 'touch', id } }), { blocked: false })
  }
}

function considerTraps(consider: Consider, { traps, self, players }: Surroundings) {
  for (const trap of traps) {
    if (trap.state !== 'armed' && trap.held === null) continue
    consider({ ...trap, y: heightAt(trap.floor, trap.x, trap.z) + 0.1 }, 0.6, () => trapTarget(trap, self, players))
  }
}

function considerSites(consider: Consider, view: View, { objective, self }: Surroundings) {
  for (const site of objective?.sites ?? []) {
    if (site.state === 'done' || isCarriedLoad(site) || !canUse(view, site)) continue
    consider({ ...site, y: 0 }, 0.5, () => siteTarget(site, objective!, self), { upright: true, blocked: false })
  }
}

const isGripped = ({ clung, taken }: PlayerView) => clung > 0 || taken === 'lifted'

class Search {
  best: Target | null = null
  private lowest = Infinity
  private readonly view: View
  private readonly world: Surroundings['world']

  constructor(view: View, world: Surroundings['world']) {
    this.view = view
    this.world = world
  }

  readonly consider: Consider = (at, radius, target, { blocked = true, ...aim } = {}) => {
    const { view, world } = this
    const score = aimScore(view, at, radius, aim)
    if (score >= this.lowest) return
    if (blocked && !world.clear(view.floor, view, at, 1.5)) return
    this.lowest = score
    this.best = target()
  }
}

export function findTarget(view: View, surroundings: Surroundings): Target | null {
  if (isInSpace(view)) return findSpaceTarget(view, surroundings)
  if (isInReplica(view)) return findReplicaTarget(view, surroundings)
  const { world, items, players, self, traps } = surroundings
  const snare = traps.find(({ held }) => held === self.id)
  if (snare) return trapTarget(snare, self, players)
  if (isGripped(self)) return { kind: 'struggle', action: { type: 'struggle' } }
  const search = new Search(view, world)
  const { consider } = search
  if (isInPond(view)) {
    considerPond(consider, view, surroundings)
    return search.best
  }
  considerFriends(consider, view, surroundings)
  if (!search.best) considerItems(consider, items)
  if (isInLift(view)) {
    const { x, y, z } = LIFT_PANEL
    for (const { floor, right, up } of liftButtons) {
      consider({ floor: view.floor, x: x - right, y: view.floor * FLOOR_HEIGHT + y + up, z }, 0.09, () => liftTarget(floor, surroundings, 'ride'), { blocked: false })
    }
    return search.best
  }
  for (const door of doors) {
    if (isWalledUp(world, door.id)) continue
    if (door.kind === 'lift' && world.doorOpen[door.id]) continue
    consider({ ...door, y: 0 }, door.width / 2 + 0.25, () => door.kind === 'lift' ? liftTarget(door.floor, surroundings, 'call') : doorTarget(door, surroundings), { upright: true, blocked: false })
  }
  for (const locker of lockers.filter((entry) => canHide(world, view, entry))) {
    const front = { floor: locker.floor, x: locker.x + Math.sin(locker.yaw) * 0.32, y: 0, z: locker.z + Math.cos(locker.yaw) * 0.32 }
    consider(front, 0.45, () => ({ kind: 'locker', isLaden: self.laden, action: { type: 'locker', id: locker.id } }), { upright: true, blocked: false })
  }
  considerTraps(consider, surroundings)
  considerSites(consider, view, surroundings)
  consider({ ...GATE, y: 0 }, 0.8, () => gateTarget(surroundings), { upright: true, blocked: false })
  considerFixtures(consider, surroundings)
  considerLottery(consider, surroundings)
  considerTerminals(consider, surroundings)
  considerBike(consider, surroundings)
  considerToys(consider, surroundings)
  if (!search.best) considerTouchables(consider, view, surroundings)
  return search.best
}
