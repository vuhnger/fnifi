import { type Floor, isUnderground, roomAt, stairAt } from '../map/building.ts'
import { type Spot, spots } from '../map/furniture/furniture.ts'
import { clamp } from '../common/math.ts'
import { distanceToWalkable } from '../map/grid.ts'
import { isInTower } from '../map/tower.ts'
import type { Body } from '../map/world.ts'

export const BAG_SIZE = 6
export const SPARE_BOTTLES = 3
export const MAX_PLAYERS = 7
export const RETURN_SECONDS = 90
export const FIGHT_NIGHT = 5
export const EXIT_KEY = { fromNight: 3, inTubFrom: FIGHT_NIGHT } as const
export const SURGEON_NIGHT = 6
export const isBottleNight = (night: number) => night !== SURGEON_NIGHT && night !== LAST_NIGHT
export const FALSE_ENDING_SECONDS = 11
export const REACH = 2.3
export const ACTION_REACH = REACH + 0.6
export const NIGHT_SECONDS = 540
export const DAWN_HOUR = 6
export const LATE = { worstAfter: 360, slowestRest: 22, shortestRest: 6, haste: 0.35 }
export const PLAYER_RADIUS = 0.28
export const LENIENT_RADIUS = PLAYER_RADIUS - 0.03
export const EYE_STANDING = 1.62
export const EYE_CROUCHED = 0.92
export const SPEED = { walk: 2.7, sprint: 5, crouch: 1.3 }
export const MOVE_BURST = SPEED.sprint * 1.25
export const JUMP = { speed: 3.1, gravity: 9.81, noise: 7 }
export const JUMP_HEIGHT = JUMP.speed ** 2 / (2 * JUMP.gravity)
export const LEDGE = 0.35
export const liftBetween = (before: number, after: number) => (before > 0 || after > 0 ? JUMP_HEIGHT : 0)
export const STAMINA_SECONDS = 12
export const LOW_BATTERY = 0.15
export const BATTERY_SECONDS = 230
export const DEPOSIT_SECONDS = 0.65
export const MICROWAVE_SECONDS = 8
export const MICROWAVE_LOAD_SECONDS = 1.2
export const PRINT_SECONDS = 25
export const RAGE = { speed: 1.2, patience: 2 }
export const THEFT = { bottles: 3, holdSeconds: 1.8, silenceSeconds: 2.5, speed: 4.9, stunSeconds: 1.5, limitSeconds: 120 } as const
export const BATTERIES = { always: 2, perPlayer: 1 } as const
export const CARD = { announceSeconds: 15 } as const
export const CAVA = { stunSeconds: 6, wounds: 3, slowdown: 0.08, burn: 0.12 } as const
export const PARKING = { seconds: [35, 60], restSeconds: 100 } as const
export const CUT_BLEED_SECONDS = 15
export const REVIVE_SECONDS = 3
export const BREAKER_SECONDS = 2.5
export const BLEED_SECONDS = 60
export const LAST_BLEED_SECONDS = [25, 28, 11, 8, 6, 5, 5] as const
export const RESPAWN_SECONDS = 60
export const canWakeAgain = (night: number) => isBottleNight(night)
export const SHELTER_SECONDS = 6
export const WARNING_SECONDS = 0.8
export const MERCY_SECONDS = 7
export const OPERATION_SECONDS = 21
export const OPERATION_MERCY_SECONDS = OPERATION_SECONDS + 0.5
export const SHOUT = { restSeconds: 1, reach: 26, noise: { come: 13, danger: 10, help: 16, quiet: 2 } } as const
export const ROW = { strokeSeconds: [1.25, 1.05, 0.9, 0.8], pullShare: 0.45 } as const
export const EMOTE = { seconds: { sixSeven: 2.4, ski: 3, row: 4 }, restSeconds: { sixSeven: 2, ski: 20, row: 2 }, noise: { sixSeven: 6, ski: 0, row: 6 } } as const
export const MIMIC = { fromNight: 3, nearest: 7, restSeconds: { least: 50, most: 100 } } as const
export const LOOKALIKE = {
  fromNight: 3,
  perNight: 2,
  restSeconds: { least: 80, most: 170 },
  retrySeconds: 8,
  range: { nearest: 8, farthest: 22 },
  teammateDistance: 20,
  noticeDistance: 6,
  touchDistance: 2,
  litSeconds: 2.5,
  turnSeconds: 1.6,
  unseenSeconds: { before: 30, after: 4 },
} as const
export const SACK = { fromNight: 2, bottles: 2, apart: 45, announceSeconds: 30, clinkSeconds: { least: 7, most: 12 } } as const
export const DEPTHS = {
  worstAfter: 100,
  figures: { least: 1, most: 3 },
  figureSeconds: { calm: [9, 15], worst: [4, 7] },
  scareSeconds: { calm: [14, 22], worst: [6, 10] },
  range: { nearest: 8, farthest: 20, forget: 34 },
  reach: 1.1,
  turnDistance: 5,
  turnSeconds: 1.3,
  staredSeconds: 5,
  stillSeconds: 25,
  creepSpeed: { calm: 1.7, worst: 3 },
  rushSpeed: 3.9,
  rushSeconds: 6,
  wakeDistance: 3.4,
  callSeconds: 7,
  blackSeconds: 2.6,
  torchSeconds: 9,
  mercySeconds: 12,
  dragDistance: 35,
} as const
export const STENCH = { fillSeconds: 25, clearSeconds: 60, coughAt: 0.4, coughSeconds: { first: 5, last: 1.8 }, noise: 16 } as const
export const INTRUSION = { fromNight: FIGHT_NIGHT, stench: { from: 0.1, to: 0.35 }, waitSeconds: 2.5, lookSeconds: 5, doorway: 1.6 } as const
export const TOUCH = { findsPerNight: 2, findsFrom: 14, washes: 0.3, powderReach: 3.2, restlessSeconds: [45, 110], restlessFrom: 3.5, restlessTo: 13, rings: 4, ringSeconds: 4.2, unansweredNoise: 16 } as const
export const CAMERA = { uses: 4, seconds: 3, noise: 14, range: 60, halfView: 0.52 } as const
export const MISHAPS = { firstSeconds: [45, 90], restSeconds: [100, 180], retrySeconds: 3, spread: 0.65, ceilingReach: [2.4, 6], floorReach: [4, 6.5], wallReach: [1.2, 7], handsWidth: 3, markWidth: 1.4 } as const
export const UV_LAMP = { uses: 3, seconds: 12, range: 24, stride: 0.74, memorySeconds: 90, heel: 0.45, followers: 9, fromNight: 2, followedChance: 0.4 } as const
export const RELAY_NOISE = 14
export const FAILURE_NOISE = 30
export const OBJECTIVE_TRUCE_SECONDS = 60
export const RING_SECONDS = 6
export const AMBUSH = { fromNight: 2, firstSeconds: [60, 140], restSeconds: [220, 360], retrySeconds: 0.5, range: { nearest: 9, farthest: 16 }, cone: 0.4, pace: 1.5, behindDoor: 1.2, burstDistance: 6.5, startleSeconds: 0.7, patienceSeconds: 8, mostMenace: 0.7 } as const
export const ROLL_CALL = { openSeconds: 2, nameSeconds: 3.8, names: { alone: 4, together: 8 }, noise: 20, restSeconds: 3, answerShare: 0.5, seatDistance: 2.2 } as const

export const BEAM = { range: 11, angle: 0.32 }
export const BURN = { alone: 14, together: 28, beams: 2, rounds: 4, provokeSeconds: 4, batteries: 3, cans: 6, minimumBattery: 0.5 }
export const LURE_SECONDS = 45
export const MOURNERS = { perNight: [2, 2, 3, 4, 5, 6, 7, 8], speed: 2.1, reach: 0.95, torchSeconds: 6, restSeconds: 25 }

export const STALK = { firstSeconds: [35, 70], restSeconds: [60, 110], retrySeconds: 0.5, range: { nearest: 6, farthest: 26 }, distance: { first: 9, last: 2 }, creepSeconds: 28, strikeDistance: 2.6, seconds: 42, pace: 3.3, repathSeconds: 0.4, sight: { lit: 18, dark: 7 }, cone: 0.7, seenSeconds: 0.35, vanishChance: 0.5, bolt: 11, boltSeconds: 2.5, samples: 40, routes: 5, refuge: 30 } as const
export const FOG_SIGHT = 0.7
export const FLOOD_NOISE = 1.8
export const COMPANY_SECONDS = 40
export const SURGEON_ARRIVAL = 38
export const DISARM_BOTTLES = 8

export const LAST_ARRIVAL = { monster: { alone: 50, together: 20 }, surgeon: { alone: 120, together: 70 } } as const
export const BEACON_SECONDS = { alone: 12, together: 5 } as const
export const BAIT = { rounds: [1, 2, 3, 4, 5, 6, 7], reach: 28, seconds: 14, provokeSeconds: 6, bottles: 14 } as const
export const RELEASE_SECONDS = { alone: 45, together: 20 } as const
export const TURNS = { restSeconds: { alone: 20, together: 4 }, truceSeconds: [25, 14, 5, 3, 2, 2, 2], companyCost: 18, chaseSeconds: 60 } as const

export const GLIMPSE = { fromNight: 4, at: 210 }
export const POND = { wait: [40, 100] as [number, number], near: 26, sight: 45, cone: 1.1, seen: 1, unseen: 4, patience: 40 }
export const PENGUINS = { sight: 24, cone: 1.1, unseen: 3, space: 1.6, alarm: 18, calm: 6, call: [8, 20] as [number, number] }
export const REMAINS_AFTER_NIGHT = 2

export const WOUND_SECONDS = 22
export const DRUG_SECONDS = 6
export const CONCUSSED_SECONDS = 60
export const DRAG = { chance: 0.35, seconds: 7, pace: 2.6, reach: 1.15, blackSeconds: 2.6, wakeDistance: 30 }
export const CARRY = { pace: 0.62, liftSeconds: 1.2, connectSeconds: 1.8, armLength: 0.6, fromWall: [0.34, 0.45, 0.6], haste: 35, fromDoor: 0.5, apart: { together: 40, alone: 22 }, farthest: { together: 90, alone: 50 }, noise: { step: 7, lower: 8, drop: 16 } } as const
type Ailments = { held: boolean; wounded: boolean; drugged: boolean; laden: boolean }
export const paceOf = ({ held, wounded, drugged, laden }: Ailments) => (held ? 0 : (wounded ? 0.88 : 1) * (drugged ? 0.62 : 1) * (laden ? CARRY.pace : 1))
export const burstOf = (ailments: Ailments) => MOVE_BURST * paceOf(ailments) * (ailments.laden ? SPEED.walk / SPEED.sprint : 1)

export const weaponRules = {
  knife: { reach: 1.7, windUp: 0.6, recover: 0.9, arc: 0.8 },
  saw: { reach: 2.7, windUp: 1.05, recover: 1.7, arc: 1.3 },
  syringe: { reach: 1.5, windUp: 0.5, recover: 1.1, arc: 0.6 },
}

export const weaponCount = (players: number) => 3 + Math.floor(players / 2)

export const SURGEON = {
  stalk: 2.9,
  hunt: 4.6,
  huntPerTeammate: 0.35,
  charge: 7.2,
  lunge: 4.2,
  nearest: 0.8,
  operateReach: 1.3,
  operateRun: 5.4,
  sight: 24,
  hearing: 1.3,
  noticeSeconds: 1.2,
  stalkSeconds: 7,
  huntSeconds: 20,
  flankSeconds: 1.5,
  flankDistance: 9,
  switchSeconds: [6, 11] as [number, number],
  floorCost: 45,
  heldAppeal: 14,
  commitShare: 0.85,
  aimTurn: 2.2,
  chargeFrom: [3.5, 10],
  chargeWarning: 0.75,
  chargeSeconds: 1.5,
  chargeTurn: 0.9,
  chargeRest: 7,
  stunSeconds: 1.8,
  staggerSeconds: 0.7,
  disarmedSeconds: 3,
  patienceSeconds: 16,
  searchChance: 0.35,
  leaveSeconds: 1,
  leaveLimit: 6,
  goneSeconds: [2, 5] as [number, number],
  restSeconds: [9, 14] as [number, number],
  returnDistance: 16,
  withdrawDistance: 40,
  trapSeconds: 2.2,
  trapChance: 0.6,
  armedTraps: 6,
  glimpseDistance: 22,
  glimpseNearest: 13,
  glimpseSeconds: 7,
}

export const INVIGILATOR = {
  fromNight: 4,
  arrivalSeconds: [210, 140, 125, 110, 100],
  hearing: [0.75, 0.95, 1.05, 1.1, 1.15],
  throughFloor: 0.35,
  roam: 1.15,
  rush: 5.5,
  leave: 2.2,
  prowlDistance: 14,
  spawnDistance: 18,
  strollSeconds: [6, 11] as [number, number],
  listenSeconds: [3, 5] as [number, number],
  startleSeconds: 0.7,
  searchSeconds: 4.5,
  forgetPerSecond: 4,
  blur: 0.06,
  raiseReach: 2.4,
  strikeReach: 1.5,
  windUp: 1.4,
  noiseMemory: 0.65,
  nearSilent: 4,
  patienceSeconds: 12,
  leaveSeconds: 20,
  leaveDistance: 40,
}
export const hasInvigilator = (night: number) => night >= INVIGILATOR.fromNight && isBottleNight(night)

export const GUARD_ROBOT = {
  fromNight: 3,
  arrival: 80,
  walk: 2.2,
  approach: 4.7,
  reach: 1.4,
  sight: 22,
  startDistance: 26,
  noticeSeconds: 0.6,
  loseSeconds: 4,
  searchSeconds: 5,
  pauseSeconds: [1.5, 3.5] as [number, number],
  seizeSeconds: 1.4,
  receiptSeconds: 2.1,
  spareSeconds: 75,
  scatterDistance: 18,
  shiftSeconds: [90, 140] as [number, number],
  restSeconds: [45, 75] as [number, number],
  lockChance: 0.35,
  lockTurnSeconds: 1.5,
  lockedSeconds: [18, 28] as [number, number],
  lockRestSeconds: 25,
  lockDetour: 45,
  alone: { pace: 0.85, wait: 1.7 },
}

export const hasGuardRobot = (night: number) => night >= GUARD_ROBOT.fromNight && isBottleNight(night)

export const DRONE = {
  night: 2,
  launchSeconds: [100, 140] as [number, number],
  retrySeconds: 1,
  startDistance: 32,
  batterySeconds: 38,
  speed: 6.6,
  slowest: 0.35,
  pickUp: 0.8,
  drift: 0.35,
  sight: 30,
  memorySeconds: 0.8,
  fixSeconds: 5,
  doorSeconds: 2.5,
  diveFrom: 4.8,
  aimSeconds: 0.6,
  diveSpeed: 9.5,
  diveSeconds: 0.9,
  fuse: 0.8,
  blast: 2.2,
  bottleReach: 0.5,
}

export const LECTURE = {
  fromNight: 3,
  seconds: 30,
  spareSeconds: 45,
  gatherSeconds: 45,
  sitSeconds: 0.6,
  standReach: 1.1,
  lookAwaySeconds: 1.2,
  cone: { yaw: 0.8, pitch: 0.6 },
}
export const KIDNAPPING = { doorAt: 1.4, enterAt: 2, walkSeconds: 4, grabSeconds: 1, haulSeconds: 3.4, restSeconds: 0.9, armLength: 1 }
export const POSSESSION = {
  seconds: 55,
  secondsAlone: 30,
  wakeSeconds: 5,
  wakeDistance: 22,
  run: 5.3,
  lope: 3,
  runSeconds: [3.5, 5.5] as [number, number],
  lopeSeconds: [1.8, 2.8] as [number, number],
  sight: 22,
  crouchedSight: 9,
  cone: 1.9,
  loseSeconds: 2.2,
  sawHideSeconds: 0.8,
  searchSeconds: 2.6,
  blur: 7,
  reach: 1,
  gloatSeconds: 3,
  stunSeconds: 3,
  confusedSeconds: 16,
  struggle: { gain: 0.17, fadePerSecond: 0.5, slowdown: 0.65, restSeconds: 0.07 },
}

export const TRAP = {
  limit: 10,
  distance: 9,
  spacing: 7,
  sparedRadius: 6,
  radius: 0.45,
  wireHalfWidth: 1.1,
  wireDepth: 0.25,
  wireHeight: 0.25,
  gasRadius: 2.6,
  gasSeconds: 6,
  wireSeconds: 1.5,
  noise: 26,
  disarmSeconds: 1.8,
  freeSeconds: 1.2,
  struggleSeconds: 6,
}

export const BREAKER = { floor: 0, x: 103, z: 11 }

export type NightRules = {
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
  blackouts: readonly number[]
  rush: boolean
  thief: boolean
}

const fightNightRules: NightRules = { arrival: 40, walk: 1.9, run: 4.7, patrolRide: 3.8, ride: 6.9, sight: 17, noticeSeconds: 0.7, hearing: 1.2, lockerChance: 0.32, searchSeconds: 24, scareGap: [36, 64], blackouts: [100], rush: true, thief: true }
const huntNightRules: NightRules = { ...fightNightRules, arrival: Infinity, scareGap: [60, 100], blackouts: [], rush: false, thief: false }

export const nightRules: NightRules[] = [
  { arrival: 55, walk: 1.5, run: 4.1, patrolRide: 3, ride: 5.6, sight: 13, noticeSeconds: 1.3, hearing: 0.8, lockerChance: 0.08, searchSeconds: 12, scareGap: [54, 96], blackouts: [], rush: false, thief: false },
  { arrival: 51, walk: 1.6, run: 4.3, patrolRide: 3.2, ride: 6, sight: 14, noticeSeconds: 1.1, hearing: 0.9, lockerChance: 0.14, searchSeconds: 15, scareGap: [46, 82], blackouts: [], rush: false, thief: true },
  { arrival: 48, walk: 1.7, run: 4.45, patrolRide: 3.4, ride: 6.3, sight: 15, noticeSeconds: 0.95, hearing: 1, lockerChance: 0.2, searchSeconds: 18, scareGap: [42, 74], blackouts: [170], rush: true, thief: true },
  { arrival: 45, walk: 1.8, run: 4.6, patrolRide: 3.6, ride: 6.6, sight: 16, noticeSeconds: 0.8, hearing: 1.1, lockerChance: 0.26, searchSeconds: 21, scareGap: [38, 68], blackouts: [130], rush: true, thief: true },
  fightNightRules,
  huntNightRules,
  { arrival: 40, walk: 2, run: 4.8, patrolRide: 4, ride: 7.2, sight: 18, noticeSeconds: 0.62, hearing: 1.3, lockerChance: 0.38, searchSeconds: 27, scareGap: [32, 56], blackouts: [55, 190, 330], rush: true, thief: true },
  { ...huntNightRules, walk: 2.1, run: 4.8, patrolRide: 4.1, ride: 7.3, sight: 19, noticeSeconds: 0.55, hearing: 1.35, lockerChance: 0.4, searchSeconds: 28 },
]
export const LAST_NIGHT = nightRules.length
export const lastKnownNight = (night: number) => (night <= FIGHT_NIGHT ? FIGHT_NIGHT : LAST_NIGHT)

const EASE = [
  [1, 1, 1.2, 1.2, 1.4, 0, 1.4, 1.6],
  [0.5, 0.5, 0.9, 0.9, 1, 0, 1, 1.5],
  [0, 0, 0.3, 0.4, 0.4, 0, 0.4, 0.5],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
]

const easeRules = (rules: NightRules, ease: number): NightRules => ({
  ...rules,
  arrival: rules.arrival * (1 + 0.5 * ease),
  sight: rules.sight * (1 - 0.3 * ease),
  hearing: rules.hearing * (1 - 0.3 * ease),
  noticeSeconds: rules.noticeSeconds * (1 + 0.6 * ease),
  searchSeconds: rules.searchSeconds * (1 - 0.4 * ease),
  run: rules.run * (1 - 0.12 * ease),
  ride: rules.ride * (1 - 0.2 * ease),
  lockerChance: rules.lockerChance * (1 - 0.5 * ease),
})

const teamRules = EASE.map((team) => nightRules.map((rules, index) => easeRules(rules, team[index])))
export const rulesFor = (night: number, players: number) => teamRules[clamp(players, 1, teamRules.length) - 1][night - 1]
export const ANGER = {
  closer: 0.6,
  outbursts: 0.6,
  growth: { walk: 1.08, run: 1.04, patrolRide: 1.15, ride: 1.06, sight: 1.2, hearing: 1.25, noticeSeconds: 0.75, searchSeconds: 1.3, lockerChance: 1.3 },
} as const

export function enrage(rules: NightRules, anger: number): NightRules {
  const angry = { ...rules }
  for (const key of Object.keys(ANGER.growth) as (keyof typeof ANGER.growth)[]) angry[key] *= 1 + (ANGER.growth[key] - 1) * anger
  return angry
}

const TEAM_QUOTAS = [6, 8, 11, 14, 16, 19, 22]
export const quotaFor = (night: number, players: number) => (isBottleNight(night) ? TEAM_QUOTAS[clamp(players, 1, TEAM_QUOTAS.length) - 1] : 0)

export const bottleKinds = ['bottle', 'can', 'large'] as const
type BottleKind = (typeof bottleKinds)[number]
export const gadgetKinds = ['drink', 'laptop', 'camera', 'uvLamp'] as const
export type GadgetKind = (typeof gadgetKinds)[number]
export const gadgetShelves: readonly (readonly GadgetKind[])[] = [['drink'], ['laptop'], ['camera', 'uvLamp']]
export const itemKinds = [...bottleKinds, 'last', 'battery', 'note', 'socks', 'card', 'cava', 'printed', 'key', 'sack', ...gadgetKinds] as const
export type ItemKind = (typeof itemKinds)[number]
export type ThrownKind = 'bottle' | 'cava' | 'printed'
export type Item = { id: number; kind: ItemKind; floor: Floor; x: number; y: number; z: number; note: number; machine: number | null }

export const pantValue: Record<BottleKind | 'sack', number> = { bottle: 2, can: 2, large: 3, sack: 4 }
export const isBottle = (kind: ItemKind): kind is BottleKind => (bottleKinds as readonly string[]).includes(kind)

export const isGadget = (kind: ItemKind): kind is GadgetKind => (gadgetKinds as readonly string[]).includes(kind)
export const takesRoom = (kind: ItemKind) => !isGadget(kind) && kind !== 'key'
export const hasRoom = (bag: readonly ItemKind[], kind: ItemKind) => (takesRoom(kind) ? bag.filter(takesRoom).length < BAG_SIZE : !bag.includes(kind))


export const goods = [{ kind: 'drink', price: 14 }, { kind: 'battery', price: 5 }, { kind: 'laptop', price: 10 }] as const satisfies readonly { kind: ItemKind; price: number }[]
export type Good = (typeof goods)[number]

export const isReturnable = (kind: ItemKind): kind is keyof typeof pantValue => kind in pantValue
export const sackedIn = (bag: readonly ItemKind[]) => bag.filter((kind) => kind === 'sack').length * SACK.bottles

export const itemSpots: Spot[] = spots.filter((spot) => !stairAt(spot.floor, spot.x, spot.z) && roomAt(spot.floor, spot.x, spot.z) && !isUnderground(spot) && distanceToWalkable(spot) < 1.5)
export function isTowerSpot({ floor, x, z }: Body) {
  const room = roomAt(floor, x, z)
  return room !== null && isInTower(room)
}

export const clockHours = (elapsed: number) => (elapsed / NIGHT_SECONDS) * DAWN_HOUR
export const latenessAt = (elapsed: number) => clamp((elapsed - NIGHT_SECONDS) / LATE.worstAfter, 0, 1)
export const SCARE = {
  buildup: [1, 3] as [number, number],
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
  facesFrom: 2,
  lull: { chance: 0.25, stretch: 2 },
  behind: 2.6,
  flight: 4,
}
export const MAX_STEP = 0.1
