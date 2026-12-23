import { Apparition } from './apparition.ts'
import { roomAt } from './building.ts'
import { bearing, distance } from './math.ts'
import type { OddityCue, OddityEvent, OddityPlayer } from './oddity.ts'
import { LOOK_EVERY, type Surroundings, isFacing } from './oddityBehaviours.ts'
import { BAR_HEIGHT, DESK_HEIGHT, STAGE_HEIGHT, TABLE_HEIGHT, pubTables } from './pub.ts'
import { between } from './rng.ts'
import { PENGUINS } from './rules.ts'
import type { Body, Point } from './world.ts'

export type PenguinsView = { places: number[]; watching: string | null; isAlarmed: boolean }
type Place = Point & { y: number; yaw: number }

export const PENGUIN_COUNT = 6
export const PUB_DOOR: Body = { floor: -1, x: 109.05, z: -2.3 }

const onTable = (index: number, yaw: number): Place => ({ ...pubTables[index], y: TABLE_HEIGHT, yaw })

const perches: Place[] = [
  { x: 106.3, y: BAR_HEIGHT, z: -7.52, yaw: Math.PI / 2 },
  { x: 106.3, y: BAR_HEIGHT, z: -5.9, yaw: 1.9 },
  onTable(1, 2.6),
  onTable(6, -0.4),
  onTable(9, 0.9),
  { x: 104.72, y: 0.8, z: -11.3, yaw: 0.9 },
  { x: 106.2, y: DESK_HEIGHT + 0.075, z: -12.4, yaw: 0.5 },
  { x: 105.45, y: 0, z: -7.3, yaw: 0 },
  { x: 117.6, y: 0, z: -9.9, yaw: -Math.PI / 2 },
  { x: 104.85, y: 0, z: -4.3, yaw: -Math.PI / 2 },
  { x: 107.2, y: 0, z: -2.75, yaw: 0 },
  { x: 114.4, y: 0, z: -12.75, yaw: Math.PI },
]

const huddle: Place[] = [
  { x: 110.32, z: -11.95 },
  { x: 110.66, z: -11.88 },
  { x: 111.01, z: -11.98 },
  { x: 110.5, z: -12.24 },
  { x: 110.84, z: -12.22 },
  { x: 110.68, z: -12.54 },
].map((point) => ({ ...point, y: STAGE_HEIGHT, yaw: bearing(point, PUB_DOOR) }))

export const penguinPlaces: readonly Place[] = [...perches, ...huddle]
export const isHuddled = (place: number) => place >= perches.length

export class Penguins extends Apparition {
  private readonly flock: { place: number; wasSeen: boolean; unseen: number }[]
  private untilCall: number
  private alarm = 0
  private watching: string | null = null

  constructor(seed: number, world: Surroundings, emit: (event: OddityEvent) => void) {
    super(seed, world, emit)
    this.untilCall = between(this.rng, ...PENGUINS.call)
    this.flock = []
    for (let i = 0; i < PENGUIN_COUNT; i++) this.flock.push({ place: this.pick(perches.map((_, place) => place).filter((place) => this.isFree(place))), wasSeen: false, unseen: 0 })
  }

  update(dt: number, players: readonly OddityPlayer[], monster: Body | null) {
    if (!this.isLookDue(dt)) return
    const guests = players.filter(({ floor, x, z }) => floor === PUB_DOOR.floor && roomAt(floor, x, z)?.id === 'escape')
    const isNear = monster !== null && monster.floor === PUB_DOOR.floor && distance(monster, PUB_DOOR) < PENGUINS.alarm
    this.alarm = isNear ? PENGUINS.calm : Math.max(0, this.alarm - LOOK_EVERY)
    this.watch(guests)
    this.shuffle(players, guests.length > 0)
    if (guests.length > 0 && this.alarm === 0) this.call()
  }

  view(): PenguinsView {
    return { places: this.flock.map(({ place }) => place), watching: this.watching, isAlarmed: this.alarm > 0 }
  }

  private watch(guests: readonly OddityPlayer[]) {
    const toDoor = (guest: OddityPlayer) => distance(guest, PUB_DOOR)
    if (!guests.some(({ id }) => id === this.watching)) this.watching = guests.toSorted((a, b) => toDoor(a) - toDoor(b)).at(0)?.id ?? null
  }

  private shuffle(players: readonly OddityPlayer[], hasGuests: boolean) {
    for (const penguin of this.flock) {
      if (this.isSeen(penguin.place, players)) {
        penguin.wasSeen = true
        penguin.unseen = 0
        continue
      }
      penguin.unseen += LOOK_EVERY
      const isAlarmed = this.alarm > 0
      const isRestless = isAlarmed ? !isHuddled(penguin.place) : isHuddled(penguin.place) || penguin.wasSeen
      if (!isRestless || penguin.unseen < PENGUINS.unseen) continue
      const free = penguinPlaces
        .map((_, place) => place)
        .filter((place) => isHuddled(place) === isAlarmed && this.isFree(place) && !this.isSeen(place, players) && !this.isCrowded(place, players))
      if (free.length === 0) continue
      penguin.place = this.pick(free)
      penguin.wasSeen = false
      penguin.unseen = 0
      if (hasGuests && !isAlarmed) this.sound('penguin-step', penguin.place)
    }
  }

  private call() {
    this.untilCall -= LOOK_EVERY
    if (this.untilCall > 0) return
    this.untilCall = between(this.rng, ...PENGUINS.call)
    this.sound('penguin-call', this.pick(this.flock.map(({ place }) => place)))
  }

  private sound(cue: OddityCue, place: number) {
    const { x, z } = penguinPlaces[place]
    this.emit({ type: 'oddity', kind: 'penguins', cue, floor: PUB_DOOR.floor, x, z })
  }

  private pick(places: readonly number[]) {
    return places[Math.floor(this.rng() * places.length)]
  }

  private isFree(place: number) {
    return !this.flock.some((penguin) => penguin.place === place)
  }

  private isSeen(place: number, players: readonly OddityPlayer[]) {
    return players.some((player) => isFacing(this.world, player, { ...penguinPlaces[place], floor: PUB_DOOR.floor }, PENGUINS.sight, PENGUINS.cone))
  }

  private isCrowded(place: number, players: readonly OddityPlayer[]) {
    return players.some((player) => player.floor === PUB_DOOR.floor && distance(player, penguinPlaces[place]) < PENGUINS.space)
  }
}
