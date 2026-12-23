import { type Floor, roomAt, stairAt } from './building.ts'
import { type Spot, spots } from './furniture.ts'
import { distanceToWalkable } from './nav.ts'

export const BAG_SIZE = 6
export const MAX_PLAYERS = 4
export const NIGHTS = 5
export const REACH = 2.3
export const NIGHT_SECONDS = 480
export const PLAYER_RADIUS = 0.28
export const EYE_STANDING = 1.62
export const EYE_CROUCHED = 0.92
export const SPEED = { walk: 2.7, sprint: 5, crouch: 1.3 }
export const JUMP = { speed: 3.1, gravity: 9.81, stamina: 0.08, noise: 7 }
export const STAMINA_SECONDS = 5.5
export const BATTERY_SECONDS = 230
export const DEPOSIT_SECONDS = 0.65
export const REVIVE_SECONDS = 3
export const BREAKER_SECONDS = 2.5
export const BLEED_SECONDS = 60
export const MERCY_SECONDS = 7
export const RELAY_NOISE = 14

export const BREAKER = { floor: 0, x: 103, z: 11 }

export type NightRules = {
  quota: number
  arrival: number
  walk: number
  run: number
  patrolRide: number
  ride: number
  sight: number
  noticeSeconds: number
  hearing: number
  lockerChance: number
  searchSeconds: number
  scareGap: [number, number]
  blackoutAt: number | null
  rush: boolean
  thief: boolean
}

export const nightRules: NightRules[] = [
  { quota: 6, arrival: 70, walk: 1.5, run: 4.1, patrolRide: 3, ride: 5.6, sight: 13, noticeSeconds: 1.3, hearing: 0.8, lockerChance: 0.08, searchSeconds: 12, scareGap: [32, 55], blackoutAt: null, rush: false, thief: false },
  { quota: 8, arrival: 50, walk: 1.6, run: 4.3, patrolRide: 3.2, ride: 6, sight: 14, noticeSeconds: 1.1, hearing: 0.9, lockerChance: 0.14, searchSeconds: 15, scareGap: [28, 48], blackoutAt: null, rush: false, thief: true },
  { quota: 10, arrival: 40, walk: 1.7, run: 4.45, patrolRide: 3.4, ride: 6.3, sight: 15, noticeSeconds: 0.95, hearing: 1, lockerChance: 0.2, searchSeconds: 18, scareGap: [24, 42], blackoutAt: 170, rush: true, thief: true },
  { quota: 12, arrival: 30, walk: 1.8, run: 4.6, patrolRide: 3.6, ride: 6.6, sight: 16, noticeSeconds: 0.8, hearing: 1.1, lockerChance: 0.26, searchSeconds: 21, scareGap: [20, 38], blackoutAt: 130, rush: true, thief: true },
  { quota: 13, arrival: 20, walk: 1.9, run: 4.7, patrolRide: 3.8, ride: 6.9, sight: 17, noticeSeconds: 0.7, hearing: 1.2, lockerChance: 0.32, searchSeconds: 24, scareGap: [18, 32], blackoutAt: 100, rush: true, thief: true },
]

const soloRules: NightRules[] = nightRules.map((rules) => ({
  ...rules,
  quota: rules.quota * 0.7,
  arrival: rules.arrival * 1.5,
  sight: rules.sight * 0.7,
  hearing: rules.hearing * 0.7,
  noticeSeconds: rules.noticeSeconds * 1.6,
  searchSeconds: rules.searchSeconds * 0.6,
  run: rules.run * 0.88,
  ride: rules.ride * 0.8,
  lockerChance: rules.lockerChance * 0.5,
}))

export const rulesFor = (night: number, players: number) => (players > 1 ? nightRules : soloRules)[night - 1]
export const quotaFor = (night: number, players: number) => Math.round(rulesFor(night, players).quota * (1 + 0.45 * (Math.max(1, players) - 1)))

export const bottleKinds = ['bottle', 'can', 'large'] as const
export type BottleKind = (typeof bottleKinds)[number]
export const itemKinds = [...bottleKinds, 'last', 'battery', 'note'] as const
export type ItemKind = (typeof itemKinds)[number]
export type Item = { id: number; kind: ItemKind; floor: Floor; x: number; y: number; z: number; note: number }

export const pantValue: Record<BottleKind, number> = { bottle: 2, can: 2, large: 3 }
export const isBottle = (kind: ItemKind): kind is BottleKind => (bottleKinds as readonly string[]).includes(kind)

export const itemSpots: Spot[] = spots.filter((spot) => !stairAt(spot.floor, spot.x, spot.z) && roomAt(spot.floor, spot.x, spot.z) && distanceToWalkable(spot) < 1.5)

export const clockHours = (elapsed: number) => Math.min(6, (elapsed / NIGHT_SECONDS) * 6)
export const SCARE = {
  buildup: [2, 4] as [number, number],
  hintStrain: 0.12,
  calm: 0.35,
  calmSeconds: 50,
  threatRange: 16,
  threatSeconds: 40,
  huntSeconds: 4,
  company: 12,
  aloneWeight: 3,
  escalateAt: 0.6,
  escalatedGap: 0.7,
  behind: 2.6,
  flight: 4,
}
export const MAX_STEP = 0.1
