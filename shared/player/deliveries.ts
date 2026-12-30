import { type Rng, shuffled } from '../common/rng.ts'
import { type Floor, MACHINES, isMachineOn } from '../map/building.ts'
import type { Body } from '../map/world.ts'
import { type Good, type ItemKind, hasRoom, isBottle, isTowerSpot } from '../game/rules.ts'
import type { PlayerView } from '../game/state.ts'

type Carrier = Pick<PlayerView, 'bag' | 'deliveries'>
export type Load = { kind: ItemKind; machine: number | null }

const isInTower = (machine: number) => isTowerSpot(MACHINES[machine])

const isNearby = (machine: number, body: Body) => (isTowerSpot(body) ? isInTower(machine) : !isInTower(machine) && MACHINES[machine].floor === body.floor)

export class Dispatcher {
  private readonly rng: Rng
  private readonly open: number[]
  private readonly sent = MACHINES.map(() => 0)
  private readonly sentFrom = new Map<Floor, number[]>()

  constructor(rng: Rng, night: number) {
    this.rng = rng
    this.open = MACHINES.flatMap((machine, index) => (isMachineOn(night, machine) ? [index] : []))
  }

  choose(from: Body) {
    const far = this.open.filter((machine) => !isNearby(machine, from))
    const load = (machine: number) => this.sent[machine] / (isInTower(machine) ? this.open.length - 1 : 1)
    const sentHere = this.sentFrom.get(from.floor) ?? MACHINES.map(() => 0)
    this.sentFrom.set(from.floor, sentHere)
    const [machine] = far.length > 1
      ? shuffled(this.rng, far).sort((a, b) => load(a) - load(b))
      : shuffled(this.rng, this.open).sort((a, b) => sentHere[a] - sentHere[b] || load(a) - load(b))
    this.sent[machine]++
    sentHere[machine]++
    return machine
  }
}

export function stow({ bag, deliveries }: Carrier, { kind, machine }: Load) {
  bag.push(kind)
  if (machine !== null) deliveries.push(machine)
}

export const canBuy = ({ bag, battery }: Pick<PlayerView, 'bag' | 'battery'>, money: number, { kind, price }: Good) => money >= price && (kind === 'battery' ? battery < 1 : hasRoom(bag, kind))

export function takeKind(bag: ItemKind[], kind: ItemKind): ItemKind | null {
  const index = bag.indexOf(kind)
  return index < 0 ? null : bag.splice(index, 1)[0]
}

function takeBottle({ bag, deliveries }: Carrier, order: number): ItemKind {
  const index = bag.flatMap((kind, i) => (isBottle(kind) ? [i] : []))[order]
  deliveries.splice(order, 1)
  return bag.splice(index, 1)[0]
}

export const takeAnyBottle = (carrier: Carrier) => (carrier.deliveries.length > 0 ? takeBottle(carrier, 0) : null)

export const canReturn = ({ bag, deliveries }: Carrier, machine: number) => machine >= 0 && (bag.includes('last') || bag.includes('sack') || deliveries.includes(machine))

export const canStake = ({ deliveries }: Pick<Carrier, 'deliveries'>, machine: number) => deliveries.includes(machine)

export const takeStake = (carrier: Carrier, machine: number) => (canStake(carrier, machine) ? takeBottle(carrier, carrier.deliveries.indexOf(machine)) : null)

export function takeReturn(carrier: Carrier, machine: number): ItemKind | null {
  return takeKind(carrier.bag, 'last') ?? takeStake(carrier, machine) ?? takeKind(carrier.bag, 'sack')
}

export function listLoads({ bag, deliveries }: Carrier): Load[] {
  let order = 0
  return bag.map((kind) => ({ kind, machine: isBottle(kind) ? deliveries[order++] : null }))
}
