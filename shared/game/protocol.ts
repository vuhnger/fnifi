import { z } from 'zod'
import { floors } from '../map/building.ts'
import type { Change } from '../common/delta.ts'
import { type LookPart, lookChoices, lookParts } from '../player/look.ts'
import { STEPS_TOP } from '../map/pub.ts'
import { LAST_NIGHT, modes } from './nights.ts'
import { JUMP_HEIGHT, goods } from './rules.ts'
import { shouts } from '../player/shouts.ts'
import { emotes } from '../player/emotes.ts'
import { type Correction, type GameEvent, type WorldState, grades } from './state.ts'
import { POND_FLOOR, SURFACE, isInPond } from '../map/pond.ts'
import { REPLICA_FLOOR } from '../map/terminals.ts'
import { SPACE_FLOOR } from '../map/universe.ts'

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 6
export const NAME_LENGTH = 16
export const TRACKING_ORIGIN = 'https://eu.i.posthog.com'
export const TICK_RATE = 30
export const SNAPSHOT_RATE = 20
export const INPUT_RATE = 20
export const REPLACED = 4001
export const CLIP_SECONDS = 2
export const CLIP_RATE = 12000
export const CLIP_LENGTH = 4 * Math.ceil((CLIP_SECONDS * CLIP_RATE) / 3)

const angle = z.number().finite().min(-1000).max(1000)
const metres = z.number().finite().min(-200).max(300)
const identifier = z.number().int().min(0).max(1e9)
const fourDigits = z.string().regex(/^[0-9]{4}$/)

const name = z
  .string()
  .max(64)
  .transform((value) => value.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, NAME_LENGTH))
  .pipe(z.string().min(1))

const floor = z.number().int().min(floors[0]).max(floors.at(-1)!)

const action = z.union([
  z.strictObject({ type: z.literal('lift'), floor }),
  z.strictObject({ type: z.literal('item'), id: identifier }),
  z.strictObject({ type: z.literal('door'), id: identifier }),
  z.strictObject({ type: z.literal('locker'), id: identifier }),
  z.strictObject({ type: z.literal('unhide') }),
  z.strictObject({ type: z.literal('rise') }),
  z.strictObject({ type: z.literal('struggle') }),
  z.strictObject({ type: z.literal('hold'), kind: z.literal('machine') }),
  z.strictObject({ type: z.literal('hold'), kind: z.literal('ticket') }),
  z.strictObject({ type: z.literal('hold'), kind: z.literal('breaker') }),
  z.strictObject({ type: z.literal('hold'), kind: z.literal('microwave') }),
  z.strictObject({ type: z.literal('hold'), kind: z.literal('bike') }),
  z.strictObject({ type: z.literal('hold'), kind: z.literal('revive'), player: z.string().max(40) }),
  z.strictObject({ type: z.literal('hold'), kind: z.literal('air'), player: z.string().max(40) }),
  z.strictObject({ type: z.literal('hold'), kind: z.literal('valve'), valve: identifier }),
  z.strictObject({ type: z.literal('hold'), kind: z.literal('objective'), site: identifier }),
  z.strictObject({ type: z.literal('hold'), kind: z.literal('trap'), trap: identifier }),
  z.strictObject({ type: z.literal('hold'), kind: z.literal('toy'), toy: identifier }),
  z.strictObject({ type: z.literal('hold'), kind: z.literal('card'), punch: identifier }),
  z.strictObject({ type: z.literal('hold'), kind: z.literal('deck') }),
  z.strictObject({ type: z.enum(['teletype', 'console', 'descend']) }),
  z.strictObject({ type: z.literal('command'), room: fourDigits, order: z.enum(['doors', 'lamp']) }),
  z.strictObject({ type: z.literal('code'), site: identifier, digits: fourDigits }),
  z.strictObject({ type: z.literal('relay') }),
  z.strictObject({ type: z.literal('reply'), choice: z.number().int().min(0).max(grades.length - 1) }),
  z.strictObject({ type: z.literal('lower'), yaw: angle }),
  z.strictObject({ type: z.literal('release') }),
  z.strictObject({ type: z.literal('exit') }),
  z.strictObject({ type: z.literal('print') }),
  z.strictObject({ type: z.literal('gate') }),
  z.strictObject({ type: z.enum(['dive', 'breathe']) }),
  z.strictObject({ type: z.literal('answer'), question: identifier, choice: z.number().int().min(0).max(3) }),
  z.strictObject({ type: z.literal('nest') }),
  z.strictObject({ type: z.literal('shout'), call: z.enum(shouts) }),
  z.strictObject({ type: z.literal('emote'), emote: z.enum(emotes) }),
  z.strictObject({ type: z.literal('mark'), floor, x: metres, z: metres }),
  z.strictObject({ type: z.literal('throw'), yaw: angle, pitch: angle }),
  z.strictObject({ type: z.enum(['cava', 'printed']), yaw: angle }),
  z.strictObject({ type: z.literal('drink') }),
  z.strictObject({ type: z.literal('snap'), yaw: angle }),
  z.strictObject({ type: z.literal('shine'), yaw: angle }),
  z.strictObject({ type: z.literal('place'), yaw: angle }),
  z.strictObject({ type: z.literal('touch'), id: identifier }),
  z.strictObject({ type: z.literal('buy'), machine: identifier, choice: z.number().int().min(0).max(goods.length - 1) }),
])

const input = z.strictObject({
  floor: floor.or(z.literal([SPACE_FLOOR, POND_FLOOR, REPLICA_FLOOR])),
  x: metres,
  z: metres,
  yaw: angle,
  pitch: angle,
  crouched: z.boolean(),
  height: z.number().min(0).max(SURFACE + 1),
  light: z.boolean(),
}).refine((asked) => isInPond(asked) || asked.height <= JUMP_HEIGHT + STEPS_TOP + 0.01)

const code = z.string().toUpperCase().length(CODE_LENGTH).regex(new RegExp(`^[${CODE_ALPHABET}]+$`))

const option = (part: LookPart) => z.number().int().min(0).max(lookChoices[part] - 1)

export const lookSchema = z.strictObject(Object.fromEntries(lookParts.map((part) => [part, option(part)])) as Record<LookPart, ReturnType<typeof option>>)

const clientMessage = z.discriminatedUnion('t', [
  z.strictObject({ t: z.literal('create'), name, look: lookSchema.optional(), night: z.int().min(1).max(LAST_NIGHT).optional(), mode: z.enum(modes).optional() }),
  z.strictObject({ t: z.literal('join'), name, code, look: lookSchema.optional() }),
  z.strictObject({ t: z.literal('return'), code, token: z.uuid() }),
  z.strictObject({ t: z.literal('dress'), look: lookSchema }),
  z.strictObject({ t: z.literal('input'), input, corrections: identifier }),
  z.strictObject({ t: z.literal('act'), action }),
  z.strictObject({ t: z.literal('clip'), call: z.enum(shouts), clip: z.base64().length(CLIP_LENGTH) }),
  z.strictObject({ t: z.literal('mute') }),
  z.strictObject({ t: z.literal('proceed') }),
  z.strictObject({ t: z.literal('leave') }),
])

export type ClientMessage = z.input<typeof clientMessage>
export type JoinFailure = 'unavailable' | 'busy' | 'slow'

export type ServerMessage =
  | { t: 'joined'; id: string; code: string; token: string }
  | { t: 'refused'; reason: JoinFailure }
  | { t: 'snapshot'; change?: Change; events: GameEvent[] }
  | { t: 'world'; world: WorldState }
  | ({ t: 'correct' } & Correction)

export function parseClientMessage(raw: string) {
  try {
    const result = clientMessage.safeParse(JSON.parse(raw))
    return result.success ? result.data : null
  } catch {
    return null
  }
}
