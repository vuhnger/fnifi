import { CARD_DOOR, roomAt } from '../../../shared/map/building.ts'
import { pick } from '../../../shared/common/rng.ts'
import { type ItemKind, isGadget } from '../../../shared/game/rules.ts'
import { isInEarshot } from '../../../shared/player/shouts.ts'
import { isInBliss } from '../../../shared/map/bliss.ts'
import { type GameEvent, type Snapshot, isPossessed } from '../../../shared/game/state.ts'
import type { TouchEvent, TouchOutcome } from '../../../shared/objects/touch.ts'
import { keyPlaceOn } from '../../../shared/objects/exitKey.ts'
import type { Body } from '../../../shared/map/world.ts'
import type { Mark } from '../../../shared/player/trail.ts'
import { type EventHandlers, handleEvent } from '../../game/cues/events.ts'
import { fill, strings } from '../../locales/strings.ts'
import { nameOf } from './names.ts'
import { describeAnswer } from './universe.ts'

type Audience = { self: string; snapshot: Pick<Snapshot, 'night' | 'players' | 'finale' | 'monster'> }
type Message = { text: string; seconds: number; isCaption?: true }

const { machines, trail, touches, toasts, captions, robot, objectives, finale, room, shouts, universe, roll } = strings

function canHear(place: Body, { self, snapshot }: Audience) {
  const listener = snapshot.players.find(({ id }) => id === self)
  return listener !== undefined && isInEarshot(place, listener)
}

const finds = ['last', 'socks', 'card', 'cava', 'printed', 'key', 'sack'] as const
const isFind = (kind: ItemKind): kind is (typeof finds)[number] => (finds as readonly string[]).includes(kind)

const FRESHLY_FAINTED = 0.8

const hasFainted = (id: string, { players }: Audience['snapshot']) => (players.find((player) => player.id === id)?.stench ?? 0) > FRESHLY_FAINTED

const readCall = (event: Pick<Extract<GameEvent, { type: 'shout' }>, 'player' | 'call' | 'floor' | 'x' | 'z'>, audience: Audience): Message | null => {
  if (!canHear(event, audience)) return null
  return { text: fill(room.says, { name: nameOf(audience.snapshot.players, event.player), words: shouts[event.call] }), seconds: 2.5, isCaption: true }
}

const isHauntLine = (act: string): act is keyof typeof toasts.below => act in toasts.below

const touchLines: Partial<Record<TouchOutcome, string[]>> = touches

function describeTouch({ outcome, line, player }: TouchEvent, { self, snapshot: { monster } }: Audience): Message | null {
  const place = outcome === 'answeredPhone' && monster.state !== 'absent' ? roomAt(monster.floor, monster.x, monster.z) : null
  const lines = outcome === 'answeredPhone' && !place ? touches.strangeVoice : touchLines[outcome]
  if (player !== self || !lines) return null
  const text = lines[line % lines.length]
  return { text: place ? fill(text, { room: place.name, floor: place.floor + 1 }) : text, seconds: 4.5, isCaption: true }
}

function describeTrail(marks: Mark[]) {
  if (marks.some(({ isBare }) => isBare)) return trail.followed
  return marks.length > 0 ? trail.found : trail.nothing
}

function describeGuardRobot(event: Extract<GameEvent, { type: 'guardRobot' }>, audience: Audience): Message | null {
  const { act, player } = event
  const isMine = player === audience.self
  if (act === 'arrived') return { text: toasts.guardRobot.arrived, seconds: 8 }
  if (act === 'taken' && !isMine && player) return { text: fill(toasts.guardRobot.takenOther, { name: nameOf(audience.snapshot.players, player) }), seconds: 5 }
  return isMine || (act === 'locked' && canHear(event, audience)) ? { text: toasts.guardRobot[act], seconds: 6 } : null
}

function describeDrone({ act, player }: Extract<GameEvent, { type: 'drone' }>, audience: Audience): Message | null {
  if (act === 'aim') return player === audience.self ? { text: toasts.drone.aim, seconds: 2 } : null
  if (act === 'blast') return player ? null : { text: toasts.drone.missed, seconds: 6 }
  return player === audience.self ? { text: toasts.drone.locked, seconds: 8 } : { text: fill(toasts.drone.lockedOther, { name: nameOf(audience.snapshot.players, player!) }), seconds: 6 }
}

function describePossession({ act, player }: Extract<GameEvent, { type: 'possession' }>, audience: Audience): Message | null {
  const isMine = isPossessed(audience.snapshot.players, audience.self)
  if (act === 'over') return { text: player === null ? toasts.possession.overAlone : player === audience.self ? toasts.possession.overSelf : fill(toasts.possession.over, { name: nameOf(audience.snapshot.players, player) }), seconds: 7 }
  return !isMine && act === 'stunned' ? { text: toasts.possession.stunned, seconds: 3 } : null
}

const messages: EventHandlers<Audience, Message | null> = {
  voice: ({ line }, audience) => (canHear(audience.snapshot.monster, audience) ? { text: pick(Math.random, captions[line]), seconds: 3, isCaption: true } : null),
  oddity: ({ cue, line }) => (cue === 'robot-speak' && line !== undefined ? { text: `“${robot.lines[line]}”`, seconds: 3.4, isCaption: true } : null),
  pickup: ({ kind, player, machine }, audience) => {
    const { self, snapshot: { finale } } = audience
    if (player !== self) return kind === 'key' ? { text: fill(toasts.keyOther, { name: nameOf(audience.snapshot.players, player) }), seconds: 6 } : null
    if (machine !== null) return finale ? null : { text: fill(toasts.deliver, { place: machines[machine] }), seconds: 5 }
    return isFind(kind) || isGadget(kind) ? { text: toasts[kind], seconds: 7 } : null
  },
  full: ({ player, kind }, { self }) => (player === self ? { text: isGadget(kind) ? toasts.fullGadget : toasts.full, seconds: 3 } : null),
  microwave: ({ state }) => (state === 'started' ? null : { text: state === 'done' ? toasts.socksDone : toasts.socksReturned, seconds: 6 }),
  card: (event) => ({ text: event.act === 'used' ? toasts.cardUsed : fill(toasts.cardLost, { room: roomAt(event.floor, event.x, event.z)?.name ?? '', floor: event.floor + 1, office: CARD_DOOR.floor + 1 }), seconds: 9 }),
  smash: ({ hit, kind }) => (hit && kind === 'cava' ? { text: toasts.cavaHit, seconds: 4 } : null),
  arrival: () => ({ text: toasts.arrival, seconds: 4 }),
  quota: (_, { snapshot }) => {
    const place = keyPlaceOn(snapshot.night)
    return place ? { text: toasts.quotaKey[place], seconds: 10 } : { text: toasts.quota, seconds: 6 }
  },
  key: (_, { snapshot }) => (snapshot.finale ? null : { text: toasts.keyTurned, seconds: 6 }),
  dawn: () => ({ text: toasts.dawn, seconds: 8 }),
  stage: ({ foe, stage }) => ({ text: finale[foe][stage].started, seconds: 7 }),
  trap: ({ act, kind, player }, audience) => (act === 'sprung' && player ? { text: player === audience.self ? toasts.sprung[kind] : fill(toasts.caught, { name: nameOf(audience.snapshot.players, player) }), seconds: 5 } : null),
  surgeon: ({ act }) => (act === 'disarmed' ? { text: toasts.disarmed, seconds: 4 } : null),
  invigilator: (event, audience) => {
    if (event.act === 'arrival') return { text: toasts.invigilator, seconds: 7 }
    return event.act === 'raise' && canHear(event, audience) ? { text: toasts.hush, seconds: 2, isCaption: true } : null
  },
  guardRobot: describeGuardRobot,
  drone: describeDrone,
  possession: describePossession,
  returned: (_, { snapshot }) => (snapshot.finale ? null : { text: toasts.returned, seconds: 6 }),
  power: ({ on }, { snapshot }) => (snapshot.finale ? null : { text: on ? toasts.powerOn : toasts.powerOff, seconds: 5 }),
  caught: ({ player, fatal, by }, audience) => (player === audience.self ? null : { text: fill(fatal ? toasts.fatal : by === 'drone' ? toasts.drone.hitOther : toasts.downed, { name: nameOf(audience.snapshot.players, player) }), seconds: 5 }),
  dragged: ({ player }, audience) => (player === audience.self ? null : { text: fill(toasts.dragged, { name: nameOf(audience.snapshot.players, player) }), seconds: 6 }),
  woke: ({ player }, { self }) => (player === self ? { text: toasts.woke, seconds: 7 } : null),
  cough: (event, { self }) => (event.player === self && isInBliss(event) ? { text: toasts.reeks, seconds: 3 } : null),
  theft: ({ act, player }, audience) => {
    if (act === 'taken') return null
    if (player !== audience.self) return act === 'scream' ? { text: fill(toasts.robbed, { name: nameOf(audience.snapshot.players, player) }), seconds: 7 } : null
    return { text: act === 'scream' ? toasts.thief : toasts.escaped, seconds: 7 }
  },
  shout: (event, audience) => (event.player === audience.self ? null : readCall(event, audience)),
  mimic: readCall,
  sack: ({ act }) => (act === 'hinted' ? { text: toasts.sacks, seconds: 9 } : null),
  haunt: (event, audience) => {
    if (event.player !== audience.self) return null
    if (event.act === 'call') return readCall({ ...event, player: event.as }, audience)
    const line = isHauntLine(event.act) ? toasts.below[event.act] : undefined
    return line ? { text: line, seconds: 7 } : null
  },
  fainted: ({ player, fatal }, audience) => {
    if (player !== audience.self) return { text: fill(fatal ? toasts.fatal : toasts.faintedOther, { name: nameOf(audience.snapshot.players, player) }), seconds: 5 }
    return fatal ? null : { text: toasts.fainted, seconds: 5 }
  },
  revived: ({ player, spared }, { self, snapshot }) => (player === self && spared ? { text: hasFainted(self, snapshot) ? toasts.aired : toasts.mercy, seconds: 6 } : null),
  mourner: ({ player }, { self }) => (player === self ? { text: toasts.mourner, seconds: 6 } : null),
  radio: ({ player, digits }, audience) => ({ text: fill(toasts.radio, { name: nameOf(audience.snapshot.players, player), digits: [...digits].join(' ') }), seconds: 7 }),
  left: ({ player }, audience) => ({ text: fill(toasts.left, { name: nameOf(audience.snapshot.players, player) }), seconds: 4 }),
  gate: ({ state, player }, { self }) => (player === null || player === self ? { text: universe.gate[state], seconds: 7 } : null),
  answer: (event, { self }) => describeAnswer(event, self),
  shine: ({ player, marks }, { self }) => (player === self ? { text: describeTrail(marks), seconds: 5, isCaption: true } : null),
  touch: describeTouch,
  roll: ({ act }) => (act === 'called' ? null : { text: act === 'lost' ? roll.lost : roll.answer, seconds: 3, isCaption: true }),
  objective: ({ kind, state }, { snapshot }) => {
    const line = objectives[kind][state]
    if (snapshot.finale) return state === 'started' ? null : { text: line, seconds: 6 }
    return state === 'completed' ? { text: fill(toasts.truce, { line }), seconds: 8 } : { text: line, seconds: 6 }
  },
}

export const messageFor = (event: GameEvent, audience: Audience) => handleEvent(messages, event, audience) ?? null
