import { type Door, type Floor, WALL_THICKNESS, roomAt } from '../map/building.ts'
import { bearing, distance, wrapAngle } from '../common/math.ts'
import { cellCenter, findPath, isOpenOn, nearestCell } from '../map/nav.ts'
import { doorInto, seatsOf, sites } from '../oddities/odditySites.ts'
import type { Seat, Site } from '../oddities/oddity.ts'
import { LECTURE, MAX_PLAYERS } from '../game/rules.ts'
import type { Body } from '../map/world.ts'

type HallSeat = Seat & { stand: Body }
export type Hall = Site & { door: Door; outside: Body; seats: HallSeat[] }

const VIEWING = { nearest: 2.4, best: 5, farthest: 15, turn: 0.7 }
const SEAT_GAP = 0.55
const OUTSIDE = 2.4

export const throughDoor = (id: number) => ({ doorPenalty: (door: number) => (door === id ? 0 : Infinity), stairs: false })

function outsideOf(door: Door, room: string): Body | null {
  const away = WALL_THICKNESS / 2 + OUTSIDE
  const [x, z] = door.alongX ? [0, away] : [away, 0]
  const sides = [1, -1].map((sign) => ({ floor: door.floor, x: door.x + x * sign, z: door.z + z * sign }))
  const spot = sides.find((side) => roomAt(side.floor, side.x, side.z)?.id !== room)
  const cell = spot ? nearestCell(spot.floor, spot.x, spot.z) : -1
  return cell < 0 ? null : cellCenter(cell)
}

function standBy({ floor, room }: Site, seat: Seat): Body | null {
  const cell = nearestCell(floor, seat.x, seat.z)
  if (cell < 0) return null
  const stand = cellCenter(cell)
  return distance(stand, seat) <= LECTURE.standReach && roomAt(floor, stand.x, stand.z)?.id === room ? stand : null
}

function arrange(site: Site, door: Door, outside: Body): HallSeat[] {
  const fromScreen = (seat: Seat) => distance(seat, site)
  const usable = seatsOf(site.floor, site.room)
    .filter((seat) => fromScreen(seat) > VIEWING.nearest && fromScreen(seat) < VIEWING.farthest && Math.abs(wrapAngle(bearing(seat, site) - seat.yaw)) < VIEWING.turn)
    .sort((a, b) => Math.abs(fromScreen(a) - VIEWING.best) - Math.abs(fromScreen(b) - VIEWING.best))
  const chosen: HallSeat[] = []
  for (const seat of usable) {
    const stand = chosen.every((other) => distance(other, seat) > SEAT_GAP) ? standBy(site, seat) : null
    if (stand && findPath(outside, stand, throughDoor(door.id))) chosen.push({ ...seat, stand })
    if (chosen.length === MAX_PLAYERS) break
  }
  return chosen
}

let arranged: Hall[] | null = null

const arrangeHalls = () =>
  sites.lecture.flatMap((site) => {
    const door = doorInto(site.floor, site.room)
    const outside = door && outsideOf(door, site.room)
    const seats = outside ? arrange(site, door, outside) : []
    return door && outside && seats.length === MAX_PLAYERS ? [{ ...site, door, outside, seats }] : []
  })

const halls = () => (arranged ??= arrangeHalls())

export const hallIn = (floor: Floor, room: string) => halls().find((hall) => hall.floor === floor && hall.room === room)

export const hallsOn = (night: number) => halls().filter((hall) => isOpenOn(night, hall.outside) && hall.seats.every(({ stand }) => isOpenOn(night, stand)))
