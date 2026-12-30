import type { NightRules } from './nights.ts'
import { type Floor, MACHINES, isMachineOn, isUnderground, roomAt, stairAt } from '../map/building.ts'
import { type Spot, spots } from '../map/furniture/furniture.ts'
import { clamp } from '../common/math.ts'
import { distanceToWalkable } from '../map/grid.ts'
import { isInTower } from '../map/tower.ts'
import type { Body } from '../map/world.ts'
import type { Wake } from '../monster/process.ts'

export const BAG_SIZE = 6
export const SPARE_BOTTLES = 3
export const MAX_PLAYERS = 7
export const RETURN_SECONDS = 90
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
export const AIR = { seconds: 36, sprint: 1.7, held: 3, gaspSeconds: 4, fillSeconds: 3, bottle: 0.5, shareSeconds: 1.1, shareReach: 1.9, shareGap: 0.1, breaths: { alone: 2, perPlayer: 0.6 }, refillSeconds: 60, chargeSeconds: 10, revived: 0.6, bottles: { alone: 2, perPlayer: 1 }, bottleSeconds: 20 } as const
export const VALVE = { counts: [3, 3, 4, 4, 5, 6, 6], seconds: { alone: 9, together: 15 }, helper: 0.6, reach: 1.9, blackSeconds: 5 } as const
export const crewValue = ({ alone, together }: { alone: number; together: number }, size: number) => (size === 1 ? alone : together)
export const GRIP = { counts: [2, 3, 4, 5, 6, 7, 8], range: 9, angle: 0.3, seconds: { alone: 2.6, together: 4 }, fadeSeconds: 8, regripSeconds: { alone: 50, together: 30 }, minimumBattery: 0.6, blackSeconds: 4 } as const
export const MAW = { lowest: -4, highest: 19, wait: { first: 4, next: 12 }, rise: { alone: 0.9, together: 1.5 }, sink: 3, pull: 0.9, pullSeconds: 6 } as const
export const LURKER = {
  beam: { range: 10, angle: 0.32 },
  firstSeconds: 9,
  restSeconds: [12, 7, 2, 1, 1, 1, 1],
  stalk: 2.4,
  lunge: 5.8,
  flee: 5,
  drag: 1.4,
  repathSeconds: 0.4,
  lungeFrom: 4,
  windUpSeconds: 0.55,
  lungeSeconds: 1.4,
  reach: 1.1,
  patience: { alone: 2.2, together: 5 },
  unlitSeconds: 0.7,
  stalkSeconds: 40,
  breakSeconds: { alone: 1.5, together: 3.3 },
  drownSeconds: 4.5,
  waitChance: 0.25,
  waitSeconds: 16,
  waitDistance: 9,
  waitNotice: 2.6,
  company: 5,
  cost: { lit: 6, company: 8, breathless: -5 },
} as const
export const SWIM = { cruise: 1.7, sprint: 2.6, burst: 3.4, radius: 0.35, lenientRadius: 0.32, eye: 0.15 } as const
export const STAMINA_SECONDS = 12
export const LOW_BATTERY = 0.15
export const BATTERY_SECONDS = 230
export const DEPOSIT_SECONDS = 0.65
export const LOTTERY = { holdSeconds: 1.4, longestRun: 2, winNoise: 60 } as const
export const MICROWAVE_SECONDS = 8
export const MICROWAVE_LOAD_SECONDS = 1.2
export const PRINT_SECONDS = 25
export const MUFFLED = 0.8
export const RAGE = { speed: 1.2, patience: 2 }
export const THEFT = { bottles: 3, holdSeconds: 1.8, silenceSeconds: 2.5, speed: 4.9, stunSeconds: 1.5, limitSeconds: 120 } as const
export const BATTERIES = { always: 2, perPlayer: 1 } as const
export const CARD = { announceSeconds: 15 } as const
export const CAVA = { stunSeconds: 6, wounds: 3, slowdown: 0.08, burn: 0.12 } as const
export const PARKING = { seconds: [35, 60], restSeconds: 100 } as const
export const CUT_BLEED_SECONDS = 15
export const REVIVE_SECONDS = 3
export const WAKE_SECONDS = 6
export const TOGETHER = { reach: 3.5, haste: 1.5 } as const
export const MARK = { seconds: 6, restSeconds: 4, slack: 2 } as const
export const BREAKER_SECONDS = 2.5
export const BLEED_SECONDS = 60
export const LAST_BLEED_SECONDS = [25, 28, 11, 8, 6, 5, 5] as const
export const RESPAWN_SECONDS = 60
export const SHELTER_SECONDS = 6
export const WARNING_SECONDS = 0.8
export const MERCY_SECONDS = 7
export const OPERATION_SECONDS = 21
export const OPERATION_MERCY_SECONDS = OPERATION_SECONDS + 0.5
export const SHOUT = { restSeconds: 1, reach: 26, noise: { come: 13, danger: 10, help: 16, quiet: 2 } } as const
export const ROW = { strokeSeconds: [1.25, 1.05, 0.9, 0.8], pullShare: 0.45 } as const
export const EMOTE = { seconds: { sixSeven: 2.4, ski: 3, row: 4 }, restSeconds: { sixSeven: 2, ski: 20, row: 2 }, noise: { sixSeven: 6, ski: 0, row: 6 } } as const
export const MIMIC = { nearest: 7, restSeconds: { least: 50, most: 100 } } as const
export const LOOKALIKE = {
  silent: { perNight: 2, restSeconds: { least: 80, most: 170 } },
  recorded: { perNight: 5, restSeconds: { least: 25, most: 60 } },
  retrySeconds: 4,
  calls: 2,
  callSeconds: 8,
  range: { nearest: 7, farthest: 16 },
  teammateDistance: 20,
  noticeDistance: 6,
  touchDistance: 2,
  staredSeconds: 5,
  turnSeconds: 1.6,
  unseenSeconds: { before: 30, after: 4 },
} as const
export const SACK = { bottles: 2, apart: 45, announceSeconds: 30, clinkSeconds: { least: 7, most: 12 } } as const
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
export const DESCENT = {
  fromNight: 2,
  announceSeconds: 40,
  restSeconds: 20,
  calmSeconds: 3,
  cardSeconds: 4,
  deckSeconds: 2.5,
  decoys: 2,
  stillSpeed: 0.6,
  sprintSpeed: SPEED.walk + 0.7,
  resumeSeconds: 0.3,
  strikeSeconds: 0.6,
  reach: 1.1,
  closest: 0.55,
  pace: { first: 3.2, growth: 0.25, most: 5.2 },
  clock: { restSeconds: 15, runSeconds: 5 },
  crewPerProcess: 3,
  shutSeconds: 15,
  shutRestSeconds: 5,
  lampSeconds: 25,
  bottles: 3,
  charge: 0.25,
  noise: 16,
} as const
export const countCards = (level: number, crew: number) => Math.min(5, 2 + Number(crew > 2) + Number(level > 3) + Number(level > 6))
export const listWakes = (level: number, crew: number): Wake[] => [
  ...Array.from({ length: Math.min(crew, Math.ceil(crew / DESCENT.crewPerProcess) + Number(level > 3)) }, () => 'still' as const),
  ...(level > 2 ? (['sprint'] as const) : []),
  ...(level > 4 ? (['clock'] as const) : []),
]
export const STENCH = { fillSeconds: 25, clearSeconds: 60, coughAt: 0.4, coughSeconds: { first: 5, last: 1.8 }, noise: 16 } as const
export const INTRUSION = { stench: { from: 0.1, to: 0.35 }, waitSeconds: 2.5, lookSeconds: 5, doorway: 1.6 } as const
export const TOUCH = { findsPerNight: 2, findsFrom: 14, washes: 0.3, powderReach: 3.2, restlessSeconds: [45, 110], restlessFrom: 3.5, restlessTo: 13, rings: 4, ringSeconds: 4.2, unansweredNoise: 16 } as const
export const CAMERA = { uses: 4, seconds: 3, noise: 14, range: 60, halfView: 0.52 } as const
export const MISHAPS = { firstSeconds: [45, 90], restSeconds: [100, 180], retrySeconds: 3, spread: 0.65, ceilingReach: [2.4, 6], floorReach: [4, 6.5], wallReach: [1.2, 7], handsWidth: 3, markWidth: 1.4 } as const
export const UV_LAMP = { uses: 3, seconds: 12, range: 24, stride: 0.74, memorySeconds: 90, heel: 0.45, followers: 9, fromNight: 2, followedChance: 0.4 } as const
export const RELAY_NOISE = 14
export const FAILURE_NOISE = 30
export const DEPOSIT_NOISE = 22
export const OBJECTIVE_TRUCE_SECONDS = 60
export const RING_SECONDS = 6
export const AMBUSH = { firstSeconds: [30, 110], restSeconds: [30, 190], retrySeconds: 0.5, seekSeconds: 8, leaveChance: 0.6, returnSeconds: [8, 60], feint: { chance: 0.7, seconds: [0.9, 1.6] }, range: { nearest: 9, farthest: 16 }, cone: 0.4, pace: 1.5, behindDoor: 1.2, burstDistance: 6.5, startleSeconds: 0.7, patienceSeconds: 8, mostMenace: 0.7 } as const
export const ROLL_CALL = { openSeconds: 2, nameSeconds: 3.8, names: { alone: 4, together: 8 }, noise: 25, restSeconds: 3, answerShare: 0.5, seatDistance: 2.2 } as const

export const BEAM = { range: 11, angle: 0.32 }
export const BURN = { alone: 14, together: 28, beams: 2, rounds: 8, extraRounds: 2, provokeSeconds: 4, batteries: 3, cans: 6, minimumBattery: 0.5 }
export const LURE_SECONDS = 45
export const MOURNERS = { speed: 2.1, reach: 0.95, torchSeconds: 6, restSeconds: 25 }

export const STALK = { firstSeconds: [35, 70], restSeconds: [60, 110], retrySeconds: 0.5, range: { nearest: 6, farthest: 26 }, distance: { first: 9, last: 2 }, creepSeconds: 28, strikeDistance: 2.6, seconds: 42, pace: 3.3, repathSeconds: 0.4, sight: { lit: 18, dark: 7 }, cone: 0.7, seenSeconds: 0.35, vanishChance: 0.5, bolt: 11, boltSeconds: 2.5, samples: 40, routes: 5, refuge: 30 } as const
export const GALLOP = { fromNight: 3, chance: 0.5, after: [1.5, 3.5] } as const
export const RETURN = { range: { nearest: 7.5, farthest: 16 }, farthestSteps: 65, apart: 8 } as const
export const RAID = { hiddenSeconds: { light: [5, 16], dark: [12, 30] }, retrySeconds: 0.5, patienceSeconds: 5, restSeconds: 1 } as const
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

export const GLIMPSE_AT = 210
export const NOTE_COUNT = 16
export const POND = { wait: [40, 100] as [number, number], near: 26, sight: 45, cone: 1.1, seen: 1, unseen: 4, patience: 40 }
export const PENGUINS = { sight: 24, cone: 1.1, unseen: 3, space: 1.6, alarm: 18, calm: 6, call: [8, 20] as [number, number] }
export const REMAINS_AFTER_NIGHT = 2

export const WOUND_SECONDS = 22
export const DRUG_SECONDS = 6
export const CONCUSSED_SECONDS = 60
export const DRAG = { chance: 0.35, seconds: 7, pace: 2.6, reach: 1.15, blackSeconds: 2.6, wakeDistance: 30 }
export const CARRY = { pace: 0.62, liftSeconds: 1.2, connectSeconds: 1.8, armLength: 0.6, fromWall: [0.34, 0.45, 0.6], haste: 35, fromDoor: 0.5, apart: { together: 40, alone: 22 }, farthest: { together: 90, alone: 50 }, noise: { step: 7, lower: 8, drop: 16 } } as const
type Ailments = { held: boolean; wounded: boolean; drugged: boolean; laden: boolean }
export const getPace = ({ held, wounded, drugged, laden }: Ailments) => (held ? 0 : (wounded ? 0.88 : 1) * (drugged ? 0.62 : 1) * (laden ? CARRY.pace : 1))
export const getBurst = (ailments: Ailments, burst = MOVE_BURST) => burst * getPace(ailments) * (ailments.laden ? SPEED.walk / SPEED.sprint : 1)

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
  flinchSeconds: 0.35,
  dash: 11,
  dashSeconds: 1,
  patienceSeconds: 60,
  searchChance: 0.1,
  leaveSeconds: 1,
  leaveLimit: 6,
  goneSeconds: [2, 5] as [number, number],
  struckSeconds: { alone: { bottle: [7, 13], cava: [13, 17] }, together: { bottle: [2, 6], cava: [8, 12] } } as Record<'alone' | 'together', Record<'bottle' | 'cava', [number, number]>>,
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

export const FOLLOWER = {
  firstSeconds: { alone: [150, 210] as [number, number], together: [110, 160] as [number, number] },
  restSeconds: { alone: [90, 140] as [number, number], together: [85, 135] as [number, number] },
  retrySeconds: 0.5,
  samples: 12,
  start: { nearest: 10, farthest: 14, cone: 1.5, path: 18 },
  distance: 9,
  slack: 1.5,
  creepSeconds: { alone: 75, together: 50 },
  patienceSeconds: 25,
  pace: 3.4,
  repathSeconds: 0.4,
  loseDistance: 21,
  nearest: 0.75,
  reach: 1.7,
  graspSeconds: 1.2,
  graspReach: 2,
  light: { seconds: 3, fade: 0.25, turn: 3 },
  leaveSeconds: 12,
  glimpse: { range: 16, cone: 0.6, seconds: 0.5, restSeconds: 4 },
  chill: { steps: 4, from: 9 },
}

export const GUARD_ROBOT = {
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

export const DRONE = {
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
  seconds: 30,
  spareSeconds: 45,
  gatherSeconds: 45,
  sitSeconds: 0.6,
  standReach: 1.1,
  lookAwaySeconds: 1.2,
  cone: { yaw: 0.8, pitch: 0.6 },
}
export const BEERS = { each: 3, seconds: 2.4, refillSeconds: 1.2, patienceSeconds: 60, drunkSeconds: 50 } as const
export const DRUNK_SECONDS = BEERS.each * BEERS.drunkSeconds
export const measureDrunkenness = ({ drunk }: { drunk: number }) => Math.min(1, drunk / DRUNK_SECONDS)
export const GUESTS = {
  share: 0.72,
  switches: { alone: 3, together: 5 },
  switchSeconds: 3,
  lullSeconds: [3, 6],
  darkSeconds: [2, 3],
  reliefSeconds: [3, 5],
  watchSeconds: [3.5, 6],
  drinkSeconds: [2.4, 3.4],
  graceSeconds: 0.7,
  riseSeconds: [1.5, 3.5],
  secondRiseSeconds: [8, 14],
  secondFrom: 3,
  noticedSpeed: 0.6,
  drift: 0.7,
  pace: 3.4,
  haste: 1.3,
  restSeconds: 5,
  reach: 0.9,
  room: 1.1,
  seatedDistance: 4,
  doorway: 2,
  riseDistance: [3, 8],
  strikes: 3,
} as const
export const ASSIGNMENT = { pages: { alone: 3, together: 2 }, apart: { together: 22, alone: 18 }, takeSeconds: 0.8, handInSeconds: 1.6, gatherSeconds: 60, boardReach: 2.8, answerSeconds: 32, secondsPerPart: 4, huntSeconds: 32 } as const
export const LECTURER = { run: 4.7, walk: 2.4, reach: 1.25, windUpSeconds: 0.5, rageSeconds: 2.6, stunSeconds: 3, leaveSeconds: 0.7, repathSeconds: 0.3, searchSeconds: 3, seenCone: 0.6, sawHideRange: 9, turn: 5, sated: 0.3, fury: { speed: 0.06, windUpSeconds: 0.1 } } as const
export const LECTURER_ARRIVAL = { first: { alone: 45, together: 30 }, late: { alone: 75, together: 60 }, last: { alone: 14, together: 8 } } as const
export const PROWL = { distance: 15, seconds: 24, restSeconds: 26 } as const
export const GRADING = {
  rounds: { alone: 3, together: 4 },
  seconds: 3600,
  signSeconds: 6,
  interruptedAt: 0.3,
  writeSeconds: [6, 9.5] as [number, number],
  graceSeconds: 1,
  stareSeconds: 3.6,
  straySeconds: 20,
  struckSeconds: 9,
  answerSeconds: 16,
  huntSeconds: { least: 9.5, each: 2.5 },
  angrySeconds: 3,
  restSeconds: 3.5,
  calmest: 3,
  hurry: 0.14,
  ambushDistance: 5,
  bottles: 6,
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
export const getSackSpace = (bag: readonly ItemKind[]) => bag.filter((kind) => kind === 'sack').length * SACK.bottles

export const itemSpots: Spot[] = spots.filter((spot) => !stairAt(spot.floor, spot.x, spot.z) && roomAt(spot.floor, spot.x, spot.z) && !isUnderground(spot) && distanceToWalkable(spot) < 1.5)
export function isTowerSpot({ floor, x, z }: Body) {
  const room = roomAt(floor, x, z)
  return room !== null && isInTower(room)
}
export const towerMachineOn = (night: number) => MACHINES.find((machine) => isTowerSpot(machine) && isMachineOn(night, machine))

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

export const CROWD = {
  size: 50,
  height: 0.88,
  early: 6,
  inside: [22, 26, 36, 39, 41, 43, 44],
  holdSeconds: [45, 48, 60, 65, 70, 75, 80],
  fronts: [1, 1, 2, 2, 3, 3, 3],
  waveSeconds: [9, 14] as [number, number],
  wave: [6, 7, 11, 13, 15, 18, 21],
  bold: [8, 9, 15, 18, 21, 24, 27],
  most: { alone: 9, together: 3 },
  darkAt: 0.5,
  keep: 0.8,
  slip: 0.5,
  darkSeconds: 3,
  company: 3.5,
  notice: 13,
  speed: { mill: 0.8, chase: 3.1, charge: 2.7, flee: 3.6 },
  climbSeconds: 1.9,
  frightSeconds: [1.2, 2.2] as [number, number],
  rattle: 20,
  grab: 0.55,
  weary: { slow: 1, heavy: 3, held: 4, relief: 0.4 },
  pullSeconds: 2.8,
  shakeSeconds: 0.22,
  haul: { least: 3, speed: 0.9 },
  startDistance: 7,
  wake: { run: 5, noise: 0.5, touch: 0.42, seconds: 7 },
  batteries: 4,
} as const

export const VISIT = { reach: 2.6, seconds: 4, patience: 90, spots: [{ floor: 0, x: 91.6, z: 16.6 }, { floor: 0, x: 107.6, z: 16.6 }] } as const

export const TODDLER = {
  height: 7.2,
  seat: { floor: 0, x: 94.7, z: 7 },
  gate: { floor: 0, x: 96.9, z: 14.4 },
  turn: { floor: 0, x: 95, z: 16.2 },
  bed: { floor: 0, x: 73, z: 16.2 },
  speed: { crawl: 2.1, lunge: 5.8, back: 2.6 },
  coverSeconds: [2.5, 5.5] as [number, number],
  peekSeconds: 0.9,
  lookSeconds: [3.5, 5.5] as [number, number],
  dozeSeconds: [5, 9] as [number, number],
  stirSeconds: 2.2,
  sight: 17,
  still: 0.35,
  near: 4,
  reach: 2.3,
  lungeSeconds: 3,
  grabs: 3,
  loud: 8,
  lift: { rise: 2.2, height: 1.6, low: 0.9, ahead: 2.9, seconds: 3.6, shake: 0.115, shakeSeconds: 0.22, dazzle: 0.35, call: 0.4, harder: 0.7, crowd: 0.5, shelter: 3, face: 1.2 },
  windSeconds: 2.5,
  playSeconds: [16, 24, 26, 28, 30, 30, 30],
  boxes: [2, 2, 3, 4, 5, 5, 5],
  boxSeconds: { play: [40, 30, 28, 26, 26, 26, 26], lull: [34, 24, 22, 20, 20, 20, 20] },
  attention: { alone: 11, together: 7, rest: 6, again: 0.6, annoyed: 0.3, range: 7.5, gap: 3.4 },
  boredSeconds: 6,
  minimumBattery: 0.5,
  sulk: { seconds: 5, reach: 3.2 },
  sleepSeconds: [36, 34, 32, 32, 32, 32, 32],
  setback: 0.12,
}
