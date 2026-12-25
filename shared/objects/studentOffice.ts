import { createRng, pick } from '../common/rng.ts'
import { CARD, isTowerSpot, itemSpots } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import { CARD_DOOR, roomAt } from '../map/building.ts'
import { isOpenOn } from '../map/nav.ts'
import type { Body } from '../map/world.ts'

export const OFFICE_DOORSTEP: Body = { floor: CARD_DOOR.floor, x: CARD_DOOR.x, z: CARD_DOOR.z + 0.8 }

const isOffice = ({ floor, x, z }: Body) => floor === CARD_DOOR.floor && ['foreningskontoret', 'fui'].includes(roomAt(floor, x, z)?.id ?? '')
const cavaSpots = itemSpots.filter(isOffice)

export class StudentOffice {
  private isOpen = false
  private announceIn = Infinity
  private readonly sim: Simulation

  constructor(sim: Simulation) {
    this.sim = sim
  }

  lock() {
    this.isOpen = false
    this.announceIn = Infinity
    this.sim.world.doorOpen[CARD_DOOR.id] = false
    this.setLocked(true)
  }

  stock(seed: number) {
    if (!isOpenOn(this.sim.night, OFFICE_DOORSTEP)) return
    const spots = this.sim.supplies.freeSpots().filter((spot) => spot.floor < CARD_DOOR.floor && !isTowerSpot(spot))
    this.sim.supplies.lay('card', pick(createRng(seed), spots))
    for (const spot of cavaSpots) this.sim.supplies.lay('cava', spot)
    this.announceIn = CARD.announceSeconds
  }

  isOpenAt(point: Body) {
    return this.isOpen && isOffice(point)
  }

  admit(player: Player, door: number) {
    if (door !== CARD_DOOR.id || !player.bag.includes('card')) return false
    player.bag = player.bag.filter((kind) => kind !== 'card')
    this.isOpen = true
    this.setLocked(false)
    this.sim.emit({ type: 'card', act: 'used', player: player.id })
    return true
  }

  update(dt: number) {
    this.announceIn -= dt
    if (this.announceIn > 0) return
    this.announceIn = Infinity
    const card = this.sim.supplies.items.find(({ kind }) => kind === 'card')
    if (card) this.sim.emit({ type: 'card', act: 'lost', floor: card.floor, x: card.x, z: card.z })
  }

  private setLocked(isLocked: boolean) {
    this.sim.locks = this.sim.locks.with(CARD_DOOR.id, isLocked)
    this.sim.lockDoors([CARD_DOOR.id], isLocked)
  }
}
