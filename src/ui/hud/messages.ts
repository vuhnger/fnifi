import { roomAt } from '../../../shared/map/building.ts'
import { nameFloor } from '../../../shared/map/shapes.ts'
import { pick } from '../../../shared/common/rng.ts'
import { isGadget } from '../../../shared/game/rules.ts'
import { isInEarshot } from '../../../shared/player/shouts.ts'
import { isInBliss } from '../../../shared/map/bliss.ts'
import type { GameEvent, Snapshot } from '../../../shared/game/state.ts'
import type { TouchEvent, TouchOutcome } from '../../../shared/objects/touch.ts'
import type { Body } from '../../../shared/map/world.ts'
import type { Mark } from '../../../shared/player/trail.ts'
import { type EventHandlers, handleEvent } from '../../game/cues/events.ts'
import { fill, strings } from '../../locales/strings.ts'
import { describeDescentEvent } from './descent.ts'
import { findName } from './names.ts'
import { describeAnswer } from './universe.ts'

type Audience = { self: string; snapshot: Pick<Snapshot, 'night' | 'players' | 'finale' | 'monster'> }
type Message = { text: string; seconds: number; isCaption?: true }

const { trail, touches, toasts, captions, robot, objectives, finale, room, shouts, universe, roll } = strings

function canHear(place: Body, { self, snapshot }: Audience) {
  const listener = snapshot.players.find(({ id }) => id === self)
  return listener !== undefined && isInEarshot(place, listener)
}

const FRESHLY_FAINTED = 0.8

const hasFainted = (id: string, { players }: Audience['snapshot']) => (players.find((player) => player.id === id)?.stench ?? 0) > FRESHLY_FAINTED

const readCall = (event: Pick<Extract<GameEvent, { type: 'shout' }>, 'player' | 'call' | 'floor' | 'x' | 'z'>, audience: Audience): Message | null => {
  if (!canHear(event, audience)) return null
  return { text: fill(room.says, { name: findName(audience.snapshot.players, event.player), words: shouts[event.call] }), seconds: 2.5, isCaption: true }
}

const touchLines: Partial<Record<TouchOutcome, string[]>> = touches

function describeTouch({ outcome, line, player }: TouchEvent, { self, snapshot: { monster } }: Audience): Message | null {
  const place = outcome === 'answeredPhone' && monster.state !== 'absent' ? roomAt(monster.floor, monster.x, monster.z) : null
  const lines = outcome === 'answeredPhone' && !place ? touches.strangeVoice : touchLines[outcome]
  if (player !== self || !lines) return null
  const text = lines[line % lines.length]
  return { text: place ? fill(text, { room: place.name, floor: nameFloor(place.floor) }) : text, seconds: 4.5, isCaption: true }
}

function describeTrail(marks: Mark[]) {
  if (marks.some(({ isBare }) => isBare)) return trail.followed
  return marks.length > 0 ? trail.found : trail.nothing
}

function describePossession({ act, player }: Extract<GameEvent, { type: 'possession' }>, { self, snapshot }: Audience): Message | null {
  if (act !== 'over') return null
  if (player === null) return { text: toasts.possession.overAlone, seconds: 7 }
  return { text: player === self ? toasts.possession.overSelf : fill(toasts.possession.over, { name: findName(snapshot.players, player) }), seconds: 7 }
}

function describeTicket({ player, won }: Extract<GameEvent, { type: 'ticket' }>, { self, snapshot }: Audience): Message | null {
  if (player === self) return { text: won > 0 ? fill(toasts.ticket.own, { won }) : toasts.ticket.lost, seconds: 4 }
  return won > 0 ? { text: fill(toasts.ticket.other, { name: findName(snapshot.players, player), won }), seconds: 4 } : null
}

const messages: EventHandlers<Audience, Message | null> = {
  voice: ({ line }, audience) => (canHear(audience.snapshot.monster, audience) ? { text: pick(Math.random, captions[line]), seconds: 3, isCaption: true } : null),
  oddity: ({ cue, line }) => (cue === 'robot-speak' && line !== undefined ? { text: `“${robot.lines[line]}”`, seconds: 3.4, isCaption: true } : null),
  pickup: ({ kind, player }, { self, snapshot }) => (kind === 'key' && player !== self ? { text: fill(toasts.keyOther, { name: findName(snapshot.players, player) }), seconds: 6 } : null),
  full: ({ player, kind }, { self }) => (player === self ? { text: isGadget(kind) ? toasts.fullGadget : toasts.full, seconds: 3 } : null),
  card: (event) => (event.act === 'lost' ? { text: fill(toasts.cardLost, { room: roomAt(event.floor, event.x, event.z)?.name ?? '', floor: nameFloor(event.floor) }), seconds: 7 } : null),
  arrival: () => ({ text: toasts.arrival, seconds: 4 }),
  ticket: describeTicket,
  quota: () => ({ text: toasts.quota, seconds: 6 }),
  key: (_, { snapshot }) => (snapshot.finale ? null : { text: toasts.keyTurned, seconds: 6 }),
  dawn: () => ({ text: toasts.dawn, seconds: 4 }),
  stage: ({ foe, stage }) => ({ text: finale[foe][stage].started, seconds: 7 }),
  trap: ({ act, kind, player }, audience) => (act === 'sprung' && player ? { text: player === audience.self ? toasts.sprung[kind] : fill(toasts.caught, { name: findName(audience.snapshot.players, player) }), seconds: 5 } : null),
  guardRobot: ({ act, player }, { self, snapshot }) => (act === 'taken' && player && player !== self ? { text: fill(toasts.robbedByRobot, { name: findName(snapshot.players, player) }), seconds: 5 } : null),
  possession: describePossession,
  returned: (_, { snapshot }) => (snapshot.finale ? null : { text: toasts.returned, seconds: 6 }),
  power: ({ on }, { snapshot }) => (snapshot.finale ? null : { text: on ? toasts.powerOn : toasts.powerOff, seconds: 5 }),
  caught: ({ player, fatal }, audience) => (player === audience.self ? null : { text: fill(fatal ? toasts.fatal : toasts.downed, { name: findName(audience.snapshot.players, player) }), seconds: 5 }),
  dragged: ({ player }, audience) => (player === audience.self ? null : { text: fill(toasts.dragged, { name: findName(audience.snapshot.players, player) }), seconds: 6 }),
  woke: ({ player }, { self }) => (player === self ? { text: toasts.woke, seconds: 7 } : null),
  cough: (event, { self }) => (event.player === self && isInBliss(event) ? { text: toasts.reeks, seconds: 3 } : null),
  shout: (event, audience) => (event.player === audience.self ? null : readCall(event, audience)),
  mimic: readCall,
  sack: ({ act }) => (act === 'hinted' ? { text: toasts.sacks, seconds: 9 } : null),
  haunt: (event, audience) => (event.act === 'call' && event.player === audience.self ? readCall({ ...event, player: event.as }, audience) : null),
  fainted: ({ player, fatal }, audience) => {
    if (player !== audience.self) return { text: fill(fatal ? toasts.fatal : toasts.faintedOther, { name: findName(audience.snapshot.players, player) }), seconds: 5 }
    return fatal ? null : { text: toasts.fainted, seconds: 5 }
  },
  drowned: ({ player, fatal }, audience) => {
    if (player !== audience.self) return { text: fill(fatal ? toasts.fatal : toasts.drownedOther, { name: findName(audience.snapshot.players, player) }), seconds: 5 }
    return fatal ? null : { text: toasts.drowned, seconds: 5 }
  },
  air: ({ player, to }, audience) => (to === audience.self ? { text: fill(toasts.air, { name: findName(audience.snapshot.players, player) }), seconds: 4 } : null),
  revived: ({ player, spared }, { self, snapshot }) => (player === self && spared ? { text: hasFainted(self, snapshot) ? toasts.aired : toasts.mercy, seconds: 6 } : null),
  mourner: ({ player }, { self }) => (player === self ? { text: toasts.mourner, seconds: 6 } : null),
  radio: ({ player, digits }, audience) => ({ text: fill(toasts.radio, { name: findName(audience.snapshot.players, player), digits: [...digits].join(' ') }), seconds: 7 }),
  left: ({ player }, audience) => ({ text: fill(toasts.left, { name: findName(audience.snapshot.players, player) }), seconds: 4 }),
  gate: ({ state, player }, { self }) => ((state === 'found' || state === 'moved') && (player === null || player === self) ? { text: universe.gate[state], seconds: 7 } : null),
  descent: describeDescentEvent,
  answer: (event, { self }) => describeAnswer(event, self),
  shine: ({ player, marks }, { self }) => (player === self ? { text: describeTrail(marks), seconds: 5, isCaption: true } : null),
  touch: describeTouch,
  roll: ({ act }) => (act === 'called' ? null : { text: act === 'lost' ? roll.lost : roll.answer, seconds: 3, isCaption: true }),
  objective: ({ kind, state }, { snapshot }) => {
    if (state === 'split') return null
    const line = objectives[kind][state]
    if (snapshot.finale) return state === 'started' ? null : { text: line, seconds: 6 }
    return state === 'completed' ? { text: fill(toasts.truce, { line }), seconds: 8 } : { text: line, seconds: 6 }
  },
}

export const getMessage = (event: GameEvent, audience: Audience) => handleEvent(messages, event, audience) ?? null
