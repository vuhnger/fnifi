import { CARD_DOOR, EXIT, FILAMENT_PRINTER, MACHINES, MICROWAVE, doors } from '../../../shared/map/building.ts'
import { between, pick } from '../../../shared/common/rng.ts'
import { BREAKER } from '../../../shared/game/rules.ts'
import { type Emote, rowPulls } from '../../../shared/player/emotes.ts'
import type { Shout } from '../../../shared/player/shouts.ts'
import type { HauntEvent } from '../../../shared/oddities/depths.ts'
import type { GameEvent, ScareKind } from '../../../shared/game/state.ts'
import type { OneShotName, SoundOptions } from '../../audio/engine/engine.ts'
import { type Listener, spotAbove as at } from '../../audio/engine/places.ts'
import { LAIR, gripSpots, valveSpots } from '../../../shared/map/pond.ts'
import { spotUnder } from '../../audio/map/depths.ts'
import { ownDescentCues, sharedDescentCues } from './descentCues.ts'
import { examCues } from './examCues.ts'
import { type EventHandlers, handleEvent } from './events.ts'
import { mishapCues } from './mishapCues.ts'
import { touchCues } from './touchCues.ts'

export type Cue = [name: OneShotName, options: SoundOptions, wait?: number]
type Ears = { self: string; monster: SoundOptions; isVisiting?: boolean }

export const FALSE_STEPS = { count: 7, seconds: 0.62 }

const STEALTH = 0.3
const WIN_RATES = [1, 1.26, 1.5, 2, 1.5, 2]

export const monsterStepGain = (speed: number, isStalking = false) => (speed > 3 ? 1.2 : 0.8) * (isStalking ? STEALTH : 1)

const scareCues: Record<ScareKind, (spot: Listener) => Cue[]> = {
  slam: () => [],
  window: () => [],
  phantom: () => [['stingerDrop', { gain: 0.55 }]],
  rush: (spot) => [['scream', { ...at(spot, 1.6), gain: 1.1 }], ['stingerCluster', { gain: 0.8 }]],
  uproar: (spot) => [['scream', { ...at(spot, 1.6), gain: 1.4, rate: 0.82, occluded: 0.4 }], ['stingerCluster', { gain: 0.7, rate: 0.8 }]],
  behind: (spot) => [['inhaledSpeech', { ...at(spot, 1.6), gain: 0.6 }]],
  ceiling: (spot) => [['wetClicks', { ...at(spot, 2.8), gain: 0.8 }]],
  whisper: (spot) => [['whisper', { ...at(spot, 1.6), gain: 0.9 }]],
  bell: (spot) => [['bikeBell', { ...at(spot), occluded: 0.5 }]],
  monitors: (spot) => [['stingerScrape', { ...at(spot), gain: 0.4 }]],
  roll: (spot) => [['roll', at(spot, 0.05)]],
  phone: (spot) => [['phone', at(spot)]],
  locker: (spot) => [['lockerOpen', { ...at(spot), gain: 1.2, rate: 0.8 }]],
  flicker: (spot) => [['pipeKnock', { ...at(spot, 2.8), gain: 0.5 }]],
  steps: (spot) => Array.from({ length: FALSE_STEPS.count }, (_, i) => ['monsterStep', { ...at({ ...spot, x: spot.x + i * 0.8 }, 0), occluded: 0.4 }, i * FALSE_STEPS.seconds]),
}

const laptopCues: Record<Extract<GameEvent, { type: 'laptop' }>['state'], (spot: Listener) => Cue[]> = {
  placed: (spot) => [['depositBeep', { ...at(spot, 0.3), gain: 0.5 }]],
  calling: (spot) => [[pick(Math.random, ['mumble', 'shoutHelp', 'inhaledSpeech'] as const), { ...at(spot, 0.3), rate: 0.9 }]],
  smashed: (spot) => [['smash', at(spot, 0.2)]],
  dead: (spot) => [['powerDown', { ...at(spot, 0.3), gain: 0.3 }]],
}

const stalkerCues: Record<Extract<GameEvent, { type: 'stalker' }>['act'], (spot: Listener) => Cue[]> = {
  bolted: (spot) => [['stingerCluster', { gain: 0.9 }], ['inhaledScream', { ...at(spot, 1.6), gain: 1.1, rate: 1.3 }], ['skitter', { ...at(spot, 0.2), gain: 1.2, rate: 1.4 }, 0.1]],
  vanished: (spot) => [['stingerDrop', { gain: 0.9 }], ['inhaledSpeech', { ...at(spot, 1.6), gain: 1, rate: 0.7 }, 0.15]],
}

const siteCues: Record<Extract<GameEvent, { type: 'site' }>['state'], (spot: Listener) => Cue[]> = {
  ring: (spot) => [['phone', at(spot)]],
  denied: (spot) => [['doorLocked', at(spot)]],
  released: () => [],
  engaged: (spot) => [['depositBeep', { ...at(spot), gain: 0.4, rate: 0.8 }]],
  done: (spot) => [['depositBeep', { ...at(spot), gain: 0.4, rate: 1.25 }]],
}

const loadCues: typeof siteCues = {
  ...siteCues,
  engaged: (spot) => [['drag', { ...at(spot, 0.5), gain: 0.5, rate: 1.7 }], ['clatter', { ...at(spot, 0.5), gain: 0.25, rate: 0.7 }, 0.15]],
  released: (spot) => [['bookDrop', { ...at(spot, 0.1), gain: 1, rate: 0.55 }], ['clatter', { ...at(spot, 0.2), gain: 0.4, rate: 0.6 }, 0.05]],
}

const surgeonCues: Partial<Record<Extract<GameEvent, { type: 'surgeon' }>['act'], (spot: Listener) => Cue[]>> = {
  scream: (spot) => [['scream', { ...at(spot, 1.6), gain: 1, rate: 0.8 }]],
  charge: (spot) => [['scream', { ...at(spot, 1.6), gain: 1.1, rate: 1.15 }]],
  hit: (spot) => [['drag', { ...at(spot, 1.1), rate: 1.8 }]],
  crash: (spot) => [['doorSlam', { ...at(spot), rate: 0.6 }]],
}

const guardRobotCues: Record<Extract<GameEvent, { type: 'guardRobot' }>['act'], (spot: Listener) => Cue[]> = {
  arrived: (spot) => [['servo', { ...at(spot), occluded: 0.4 }]],
  spotted: () => [],
  taken: (spot) => [['depositBeep', { ...at(spot), rate: 0.7 }], ['clink', at(spot), 0.2], ['clink', { ...at(spot), rate: 0.9 }, 0.55], ['depositBeep', { ...at(spot), rate: 0.7 }, 0.9]],
  empty: (spot) => [['depositBeep', { ...at(spot), rate: 0.45 }]],
  locked: (spot) => [['doorLocked', { ...at(spot), gain: 1.3, rate: 0.7 }]],
}

const droneCues: Record<Extract<GameEvent, { type: 'drone' }>['act'], (spot: Listener) => Cue[]> = {
  locked: () => [['stingerDrop', { gain: 0.7 }]],
  aim: (spot) => [0, 0.17, 0.31, 0.43, 0.52].map((wait) => ['depositBeep', { ...at(spot, 1.6), gain: 1, rate: 1.9 }, wait]),
  blast: (spot) => [['explosion', at(spot)], ['smash', at(spot, 0.4), 0.06]],
}

const possessionCues: Partial<Record<Extract<GameEvent, { type: 'possession' }>['act'], (spot: Listener) => Cue[]>> = {
  waking: (spot) => [['chokedScream', { ...at(spot, 1.2), gain: 1.4, rate: 0.55, occluded: 0.3 }], ['stingerScrape', { gain: 0.5, rate: 0.6 }, 0.6]],
  hunt: (spot) => [['inhaledScream', { ...at(spot, 1.6), gain: 1.1, rate: 0.7 }]],
  stunned: (spot) => [['chokedScream', { ...at(spot, 1.2), gain: 1, rate: 0.8 }]],
  over: (spot) => [['bookDrop', { ...at(spot, 0.1), gain: 0.8, rate: 0.6 }], ['cough', { ...at(spot, 1.4), gain: 0.9 }, 0.8]],
}

const crowdCues: Record<Extract<GameEvent, { type: 'crowd' }>['act'], (spot: Listener, isOwn: boolean) => Cue[]> = {
  rush: (spot) => [['manyScreams', { ...at(spot, 0.8), gain: 0.8, rate: 1.4, occluded: 0.3 }], ['patter', { ...at(spot, 0), gain: 1.3, rate: 0.9 }, 0.2]],
  grab: (spot, isOwn) => [['chuckle', { ...(isOwn ? {} : at(spot, 0.8)), gain: 0.9, rate: 1.4 }], ...(isOwn ? [['stingerCluster', { gain: 0.7, rate: 1.2 }] satisfies Cue] : [])],
  pulled: (spot, isOwn) => [['chokedScream', { ...(isOwn ? {} : at(spot, 1)), gain: 1, rate: 1.15 }], ['bookDrop', { ...(isOwn ? {} : at(spot, 0.2)), gain: 1, rate: 0.5 }, 0.5], ['patter', { ...at(spot, 0), gain: 1.2 }, 0.8]],
  woke: (spot) => [['inhaledSpeech', { ...at(spot, 0.8), gain: 1.2, rate: 1.35 }], ['stingerDrop', { gain: 0.8 }]],
  broke: (spot) => [['clatter', { ...at(spot), gain: 1.1, rate: 0.7 }]],
}

const toddlerCues: Record<Extract<GameEvent, { type: 'toddler' }>['act'], (spot: Listener, isOwn: boolean) => Cue[]> = {
  giggle: (spot) => [['giggle', { ...at(spot, 3), gain: 1.6, rate: 0.46 }]],
  look: (spot) => [['longBreath', { ...at(spot, 3), gain: 1.1, rate: 0.62 }], ['stingerDrop', { gain: 0.35, rate: 0.7 }]],
  lunge: (spot) => [['giggle', { ...at(spot, 3), gain: 1.8, rate: 0.6 }], ['stingerCluster', { gain: 0.7, rate: 0.8 }]],
  lift: (spot, isOwn) => [['haul', { ...(isOwn ? {} : at(spot, 2)), gain: 1, rate: 0.6 }], ['hello', { ...at(spot, 3), gain: 1.3, rate: 0.48 }, 0.6]],
  release: (spot) => [['bookDrop', { ...at(spot, 0.2), gain: 1, rate: 0.6 }], ['whimper', { ...at(spot, 3), gain: 1.1, rate: 0.55 }, 0.3]],
  drop: (spot, isOwn) => [['bookDrop', { ...(isOwn ? {} : at(spot, 0.2)), gain: 1.3, rate: 0.42 }], ['giggle', { ...at(spot, 3), gain: 1.3, rate: 0.44 }, 0.9]],
  sulk: (spot) => [['whimper', { ...at(spot, 3), gain: 1.4, rate: 0.5 }], ['bookDrop', { ...at(spot), gain: 1.4, rate: 0.35 }, 0.7], ['bookDrop', { ...at(spot), gain: 1.4, rate: 0.38 }, 1.1]],
  stir: (spot) => [['longBreath', { ...at(spot, 1), gain: 1.4, rate: 0.55 }], ['drag', { ...at(spot), gain: 1, rate: 0.45 }, 0.4]],
  wound: (spot) => [['ratchet', { ...at(spot, 0.4), gain: 0.7, rate: 1.3 }]],
  stopped: (spot) => [['springSnap', { ...at(spot, 0.4), gain: 0.4, rate: 1.5 }]],
}

const visitCues = (): Cue[] => [['doorSlam', { gain: 0.7, rate: 0.5 }], ['stingerDrop', { gain: 0.8, rate: 0.7 }, 0.4]]

const emoteCues: Record<Emote, (options: SoundOptions) => Cue[]> = {
  sixSeven: (options) => [['sixSeven', options]],
  ski: () => [],
  row: (options) => rowPulls.map(({ start }) => ['shoutRow', options, start]),
}
const shoutSounds: Record<Shout, OneShotName> = { come: 'shoutCome', danger: 'shoutDanger', help: 'shoutHelp', quiet: 'shoutQuiet' }

const rollCues: Record<Extract<GameEvent, { type: 'roll' }>['act'], (spot: Listener) => Cue[]> = {
  called: (spot) => Array.from({ length: pick(Math.random, [2, 3]) }, (_, word) => ['rollName', { ...at(spot, 1.5), gain: 0.9, rate: between(Math.random, 0.84, 1.06) }, word * 0.46]),
  lost: (spot) => [['crinkle', { ...at(spot, 1.1), gain: 0.9, rate: 0.7 }]],
  answered: (spot) => [['chairScrape', { ...at(spot, 0.4), gain: 0.35, rate: 0.7 }], ['rollAnswer', { ...at(spot, 1.2), rate: 0.85 }, 0.5], ['stingerDrop', { gain: 0.5 }, 0.9]],
}

const hauntCues: Record<Exclude<HauntEvent['act'], 'call'>, (spot: Listener) => Cue[]> = {
  entered: () => [['doorSlam', { gain: 0.5, rate: 0.5 }], ['stingerDrop', { gain: 0.35, rate: 0.6 }, 0.8]],
  lid: (spot) => [['doorSlam', { ...at(spot), gain: 0.9, rate: 1.5 }], ['clatter', { ...at(spot, 0.4), gain: 0.5, rate: 0.8 }, 0.12]],
  gone: (spot) => [['inhaledSpeech', { ...at(spot, 1.6), gain: 0.9, rate: 0.7 }], ['powerDown', { ...at(spot, 2.8), gain: 0.4, rate: 1.6 }]],
  rose: (spot) => [['jointCrack', { ...at(spot, 0.4), gain: 1 }], ['scream', { ...at(spot, 1.2), gain: 1, rate: 1.2 }, 0.3], ['stingerCluster', { gain: 0.7 }, 0.3]],
  taken: () => [['chokedScream', { gain: 1 }], ['stingerDrop', { gain: 1 }], ['powerDown', { gain: 0.8, rate: 0.6 }], ['drag', { gain: 0.6, rate: 0.7 }, 1]],
  woke: () => [['inhaledSpeech', { gain: 0.5, rate: 0.8 }, 0.6]],
  expelled: () => [['doorSlam', { gain: 0.9, rate: 0.6 }]],
}

const objectiveSounds = { started: 'pipeKnock', split: 'pipeKnock', lapsed: 'pipeKnock', completed: 'receipt', failed: 'stingerScrape' } as const

const diveCues: Record<Extract<GameEvent, { type: 'dive' }>['act'], Cue[]> = {
  in: [['plunge', { gain: 1 }]],
  out: [['plunge', { gain: 0.6, rate: 1.3 }], ['cough', { gain: 0.7 }, 0.5]],
  breath: [['exhale', { gain: 0.9, rate: 1.2 }]],
  gasp: [['gurgle', { gain: 1, rate: 1.1 }]],
}

const lurkerCues: Partial<Record<Extract<GameEvent, { type: 'lurker' }>['act'], (spot: SoundOptions) => Cue[]>> = {
  stalk: (spot) => [['hollowMoan', { ...spot, gain: 1, rate: 0.6 }]],
  stare: (spot) => [['longBreath', { ...spot, gain: 1.1, rate: 0.55 }]],
  lunge: (spot) => [['inhaledScream', { ...spot, gain: 1.1, rate: 0.6 }]],
  hold: (spot) => [['wetClicks', { ...spot, gain: 1.2, rate: 0.5 }], ['stingerCluster', { gain: 0.8, rate: 0.7 }]],
  freed: (spot) => [['chokedScream', { ...spot, gain: 1.2, rate: 0.5 }]],
}

const eventCues: EventHandlers<Ears, Cue[]> = {
  arrival: (_, { monster }) => [['bikeBell', { ...monster, gain: 0.9 }]],
  door: ({ door, slam, open }) => {
    if (doors[door].kind === 'lift') return [['liftDoors', { ...at(doors[door]), gain: 0.8 }], ...(open ? [['liftDing', { ...at(doors[door], 2), gain: 0.7 }] satisfies Cue] : [])]
    return [slam ? ['doorSlam', { ...at(doors[door]), gain: 1 }] : ['doorCreak', { ...at(doors[door]), gain: 0.6 }]]
  },
  locked: ({ player }, { self }) => (player === self ? [['doorLocked', { gain: 0.8 }]] : []),
  pickup: ({ player, kind }, { self }) => {
    if (player !== self) return []
    if (kind === 'note') return [['crinkle', { gain: 0.6 }]]
    return kind === 'bottle' || kind === 'cava' || kind === 'sack' ? [['pickup', { gain: 0.6 }], ['clink', { gain: 0.4 }]] : [['pickup', { gain: 0.6 }]]
  },
  full: ({ player }, { self }) => (player === self ? [['clink', { gain: 0.6 }]] : []),
  deposit: ({ machine }) => [['depositMotor', { ...at(MACHINES[machine]), gain: 0.8 }], ['depositBeep', { ...at(MACHINES[machine]), gain: 0.5 }]],
  ticket: ({ machine, won }) => {
    const mouth = at(MACHINES[machine])
    const draw: Cue[] = [['depositMotor', { ...mouth, gain: 0.8 }], ['receipt', { ...mouth, gain: 0.5 }, 0.4]]
    if (won === 0) return [...draw, ['depositBeep', { ...mouth, gain: 0.5, rate: 0.45 }, 0.9]]
    return [...draw, ...WIN_RATES.map((rate, index): Cue => ['bell', { ...mouth, gain: 1.4, rate }, 0.9 + index * 0.16])]
  },
  microwave: ({ state }) => (state === 'returned' ? [] : [[state === 'started' ? 'microwaveDoor' : 'microwavePing', { ...at(MICROWAVE, 1.1), gain: state === 'started' ? 0.6 : 1 }]]),
  laptop: (event) => laptopCues[event.state](event),
  drink: ({ player }, { self }) => (player === self ? [['crinkle', { gain: 0.7 }], ['pickup', { gain: 0.6 }, 0.3]] : []),
  snap: (event, { self }) => [['lockerClose', { ...(event.player === self ? {} : at(event)), gain: 0.35, rate: 2.6 }], ['depositMotor', { ...(event.player === self ? {} : at(event)), gain: 0.5, rate: 1.7 }, 0.25]],
  shine: (event, { self }) => [['lockerClose', { ...(event.player === self ? {} : at(event)), gain: 0.25, rate: 3 }], ['powerUp', { ...(event.player === self ? {} : at(event)), gain: 0.12, rate: 3.2 }]],
  quota: () => [['receipt', { gain: 0.4 }], ['liftDing', { gain: 0.35, rate: 0.7 }]],
  key: () => [['doorLocked', { ...at(EXIT, 1.1), gain: 1, rate: 0.8 }]],
  dawn: (_, { monster }) => [['stingerDrop', { gain: 0.8 }], ['scream', { ...monster, gain: 1.2, rate: 0.82 }]],
  smash: (event) => [[event.kind === 'printed' ? 'clatter' : 'smash', { ...at(event, event.hit ? 1.4 : 0.2), rate: { bottle: 1, cava: 0.72, printed: 1.5 }[event.kind] }]],
  print: ({ state }) => [['depositBeep', { ...at(FILAMENT_PRINTER, 1), gain: 0.5, rate: state === 'started' ? 0.8 : 1.25 }]],
  card: ({ act }) => (act === 'used' ? [['depositBeep', { ...at(CARD_DOOR, 1.1), gain: 0.6 }]] : []),
  chase: ({ player }, { self }) => (player === self ? [['stingerCluster', { gain: 0.9 }]] : []),
  cough: (event, { self }) => [['cough', event.player === self ? { gain: 0.8 } : at(event, 1.5)]],
  shout: (event, { self }) => [[shoutSounds[event.call], event.player === self ? { gain: 0.6 } : at(event, 1.6)]],
  emote: (event, { self }) => emoteCues[event.emote](event.player === self ? { gain: 0.6 } : at(event, 1.6)),
  lookalike: (event, { self }) => (event.act === 'lunged' && event.player === self ? scareCues.rush(event) : [['inhaledSpeech', { ...at(event, 1.6), rate: 0.7 }]]),
  sack: (event) => (event.act === 'hinted' ? [['clink', { gain: 0.35, rate: 0.8 }], ['clink', { gain: 0.25, rate: 0.7 }, 0.5]] : [['clink', { ...at(event), gain: 1.4 }], ['clatter', { ...at(event), gain: 0.4, rate: 1.4 }, 0.25]]),
  haunt: (event, { self }) => {
    if (event.player !== self) return []
    return event.act === 'call' ? [[shoutSounds[event.call], { ...at(event, 1.6), rate: 0.92 }]] : hauntCues[event.act](event)
  },
  mimic: (event) => [[shoutSounds[event.call], { ...at(event, 1.6), rate: 0.84 }]],
  dragged: ({ player }, { self, monster }) => [
    ['scream', { ...monster, gain: 1.3, rate: 0.85 }],
    ...(player === self ? [['stingerCluster', { gain: 0.9, rate: 0.8 }], ['drag', { gain: 0.8, rate: 0.7 }], ['drag', { gain: 0.7, rate: 0.62 }, 2.4], ['drag', { gain: 0.7, rate: 0.68 }, 4.8]] satisfies Cue[] : []),
  ],
  struck: ({ player }, { self, monster }) => [['doorSlam', { ...(player === self ? {} : monster), gain: 0.9, rate: 0.55 }], ...(player === self ? [['powerDown', { gain: 0.8, rate: 0.6 }] satisfies Cue] : [])],
  woke: ({ player }, { self }) => (player === self ? [['microwavePing', { gain: 0.12, rate: 2.6 }], ['microwavePing', { gain: 0.08, rate: 2.62 }, 0.9], ['inhaledSpeech', { gain: 0.5, rate: 0.8 }, 1.2]] : []),
  seated: ({ player }, { self }) => (player === self ? [['stingerCluster', { gain: 1 }], ['chairScrape', { gain: 0.9, rate: 0.7 }], ['clink', { gain: 0.6, rate: 0.8 }, 0.7]] : [['chairScrape', { gain: 0.4, rate: 0.7 }]]),
  fainted: () => [['stingerDrop', { gain: 0.6 }]],
  locker: ({ player, entered }, { self }) => [[entered ? 'lockerClose' : 'lockerOpen', { gain: player === self ? 0.6 : 0.3 }]],
  dive: (event, { self }) => (event.player === self ? diveCues[event.act] : []),
  air: ({ player, to }, { self }) => (self === player || self === to ? [['exhale', { gain: 0.8, rate: 1.15 }], ['pickup', { gain: 0.3, rate: 0.7 }]] : []),
  valve: ({ id }) => [['ratchet', { ...spotUnder(valveSpots[id]), gain: 1, rate: 0.6 }], ['metalMoan', { ...spotUnder(valveSpots[id]), gain: 1.3, rate: 0.7 }, 0.2], ['plunge', { ...spotUnder(valveSpots[id]), gain: 1, rate: 0.5 }, 0.5]],
  grip: ({ id, isLoose }) => (isLoose ? [['jointCrack', { ...spotUnder(gripSpots[id]), gain: 1.3, rate: 0.45 }], ['giantScream', { ...spotUnder(LAIR), gain: 0.8, rate: 0.6 }, 0.35]] : [['knuckles', { ...spotUnder(gripSpots[id]), gain: 1.4, rate: 0.5 }]]),
  lurker: (event) => lurkerCues[event.act]?.(spotUnder(event)) ?? [],
  maw: ({ act }) => (act === 'rise' ? [['giantScream', { ...spotUnder(LAIR), gain: 1.6, rate: 0.42 }], ['stingerDrop', { gain: 0.9, rate: 0.6 }], ['metalMoan', { ...spotUnder(LAIR), gain: 1.2, rate: 0.5 }, 1.5]] : [['gurgle', { ...spotUnder(LAIR), gain: 1.4, rate: 0.45 }]]),
  drowned: ({ player }, { self }) => (player === self ? [['chokedScream', { gain: 0.8, rate: 0.75 }], ['exhale', { gain: 1, rate: 0.7 }, 0.3], ['heartbeat', { gain: 0.9, rate: 0.7 }, 1.2]] : []),
  power: ({ on }) => [['breaker', at(BREAKER)], [on ? 'powerUp' : 'powerDown', { gain: 0.8 }]],
  site: (event) => (event.kind === 'load' ? loadCues : siteCues)[event.state](event),
  roll: (event) => rollCues[event.act](event),
  shutter: (event) => [['doorSlam', { ...at(event), rate: 0.7 }]],
  objective: ({ state }) => [[objectiveSounds[state], { gain: 0.5 }]],
  gate: ({ state, player }, { self }) => (player === self ? [['liftDing', { gain: 0.5, rate: state === 'entered' ? 0.45 : 0.6 }], ['powerUp', { gain: 0.6, rate: 1.4 }]] : []),
  answer: ({ player, isRight, isLooted }, { self }) => (isLooted ? [['receipt', { gain: 0.6 }], ['liftDing', { gain: 0.5 }]] : player === self ? [[isRight ? 'depositBeep' : 'doorLocked', { gain: 0.7 }]] : []),
  stalker: (event) => stalkerCues[event.act](event),
  warp: (event) => [['pipeKnock', { ...at(event, 2.8), gain: 1.1, rate: 0.6 }], ['powerDown', { ...at(event, 2.8), gain: 0.5, rate: 1.8 }]],
  radio: () => [['depositBeep', { gain: 0.5, rate: 0.5 }], ['mumble', { gain: 0.5, rate: 1.3 }]],
  surgeon: (event) => surgeonCues[event.act]?.(event) ?? [],
  reply: ({ isRight }) => (isRight ? [['chalk', { gain: 0.8, rate: 0.9 }], ['chalk', { gain: 1, rate: 1.1 }, 0.2]] : []),
  grades: ({ act }) => examCues[act],
  guardRobot: (event) => guardRobotCues[event.act](event),
  drone: (event) => droneCues[event.act](event),
  possession: (event) => possessionCues[event.act]?.(event) ?? [],
  visit: visitCues,
  toddler: (event, { self }) => toddlerCues[event.act](event, event.player === self),
  crowd: (event, { self }) => crowdCues[event.act](event, event.player === self),
  mourner: (event, { self }) => [['scream', { ...at(event, 1.6), gain: 1.3, rate: 1.15 }], ...(event.player === self ? [['stingerCluster', { gain: 0.8 }] satisfies Cue] : [])],
  theft: ({ act, player }, { self }) => {
    if (act === 'scream') return [['scream', { gain: 1.2, rate: 0.8 }], ...(player === self ? [['stingerCluster', { gain: 1 }, 0.5] satisfies Cue] : [])]
    return act === 'taken' && player === self ? [['pickup', { gain: 0.6 }], ['clink', { gain: 0.6 }, 0.2]] : []
  },
  descent: ({ act, player }, { self, isVisiting }) => {
    const sounds = (player === self && ownDescentCues[act]) || (isVisiting && sharedDescentCues[act]) || []
    return sounds.map(([name, gain, rate, wait = 0]) => [name, { gain, rate }, wait])
  },
  mishap: (event) => mishapCues[event.kind].map(([name, gain, height, rate = 1, wait = 0]) => [name, { ...at(event, height), gain, rate }, wait]),
  touch: (event) => touchCues[event.outcome].map(([name, gain, rate = 1, wait = 0]) => [name, { ...at(event), gain, rate }, wait]),
  scare: (event, { self }) => (event.player === self ? scareCues[event.kind](event) : []),
}

export const listCues = (event: GameEvent, ears: Ears) => handleEvent(eventCues, event, ears) ?? []
