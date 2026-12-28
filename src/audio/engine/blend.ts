import { clamp } from '../../../shared/common/math.ts'
import type { LoopName, OneShotName, SoundName } from './synth.ts'

export type BusName = 'effects' | 'ambience' | 'score' | 'heart'
export type Trait = { bus: BusName; gain: number; priority: number; near: number }
export type Claim = { priority: number; loudness: number }

const RENDER_RATE = 24000
const SOFT_RENDER_RATE = 16000
const DULL_RENDER_RATE = 12000
const dull: ReadonlySet<SoundName> = new Set([
  'bell', 'wrongHum', 'dread', 'ballast', 'fridges', 'mumble', 'flies', 'hvac', 'rollName', 'rollAnswer', 'counting', 'servo', 'robotDrive',
  'weeping', 'lecture', 'pipes', 'clocks', 'pipeKnock', 'surfacing', 'bleat', 'maskBreath', 'stingerDrop', 'crawl', 'heartbeat', 'djSet', 'knock', 'longStep', 'knuckles',
  'liftDing', 'chuckle', 'breathing', 'clatter', 'shoutHelp', 'shoutCome', 'shoutRow', 'powerDown', 'wireTwang', 'doorSlam', 'inhaledSpeech', 'microwaveHum', 'dollCrying',
  'propellers', 'explosion', 'ratchet', 'giantScream', 'spineCreak', 'hollowMoan', 'longBreath', 'gurgle', 'metalMoan', 'scratching', 'giggle', 'patter', 'hello', 'murmur', 'announcement', 'musicBox', 'printing', 'grinding', 'lockerOpen', 'lockerClose', 'doorLocked',
  'agony', 'fallingScream', 'draggerScream', 'drag', 'bubbling', 'wetClicks', 'scuttle', 'nailTaps', 'squawk', 'meow', 'teethChatter', 'snowStep', 'exhale', 'plunge', 'hammering', 'keypunch',
])

const soft: ReadonlySet<SoundName> = new Set([
  'bellow', 'chokedScream', 'manyScreams', 'spiderScream', 'tornScream', 'wail', 'childCrying', 'whimper', 'shoutDanger', 'sixSeven', 'cough', 'teethGrind', 'chitter', 'robot',
  'footstep', 'monsterStep', 'hardStep', 'skitter', 'rattle', 'jointCrack', 'stab', 'tearing', 'boneSaw', 'springSnap', 'blood', 'chase', 'stingerCluster', 'stingerScrape',
  'doorCreak', 'liftDoors', 'bikeBell', 'depositMotor', 'depositBeep', 'powerUp', 'microwaveDoor', 'microwavePing', 'flush', 'bookDrop', 'chain', 'panes',
])

export function getRenderRate(name: SoundName) {
  if (dull.has(name)) return DULL_RENDER_RATE
  return soft.has(name) ? SOFT_RENDER_RATE : RENDER_RATE
}

export const SILENCE = 0.0015
export const VOICE_LIMIT = 12

const effect = (gain: number, priority = 1, near = 1.6): Trait => ({ bus: 'effects', gain, priority, near })
const ambient = (gain: number, priority = 1, near = 3): Trait => ({ bus: 'ambience', gain, priority, near })
const scored = (gain: number, priority = 3): Trait => ({ bus: 'score', gain, priority, near: 1 })

const oneShotTraits: Record<OneShotName, Trait> = {
  footstep: effect(0.34, 0, 1.2), monsterStep: effect(1, 2, 3), clink: effect(0.55), crinkle: effect(0.6), pickup: effect(0.5, 2), smash: effect(0.95, 2, 3.5), roll: effect(0.6, 1, 2), pipeKnock: ambient(0.6, 0, 4),
  clatter: effect(0.8, 1, 3), chairScrape: effect(0.75, 1, 2.6), drag: effect(0.9, 1, 3), crawl: effect(0.9, 2, 2.4), scuttle: effect(0.6, 1, 2),
  doorCreak: effect(0.8, 1, 2.4), doorSlam: effect(1, 2, 4), doorLocked: effect(0.7, 1, 1.8), lockerOpen: effect(0.6, 2, 1.8), lockerClose: effect(0.75, 2, 2.2), liftDing: effect(0.5, 1, 2.6), liftDoors: effect(0.8, 1, 2.4),
  bell: ambient(0.75, 1, 6), bikeBell: effect(0.8, 2, 3), phone: effect(0.5, 1, 2.6), depositMotor: effect(0.7, 1, 2), depositBeep: effect(0.45, 2, 2), receipt: effect(0.55, 1, 1.6), breaker: effect(0.9, 2, 3), powerDown: effect(0.9, 3, 6), powerUp: effect(0.8, 3, 6), printer: effect(0.75, 1, 2), coffee: effect(0.55, 1, 2), microwaveDoor: effect(0.55, 1, 2), microwavePing: effect(0.85, 2, 4.5), surfacing: effect(0.8, 1, 5), squawk: effect(0.6, 1, 3), meow: effect(0.8, 2, 2.6),
  whisper: effect(0.6, 2, 1.4), mumble: effect(0.9, 2, 2.6), rage: effect(1, 3, 5), scream: effect(1, 3, 6), cough: effect(0.7, 1, 2.4), applause: effect(0.8, 1, 4),
  shriek: effect(1, 3, 6), bellow: effect(1, 3, 6), inhaledScream: effect(1, 3, 6), chokedScream: effect(1, 3, 6), manyScreams: effect(1, 3, 6), fallingScream: effect(1, 3, 6), spiderScream: effect(1, 3, 6), giantScream: effect(1, 3, 7), draggerScream: effect(1, 3, 6), screech: effect(1, 3, 6), tornScream: effect(1, 3, 6), wail: effect(1, 3, 6.5),
  agony: effect(1, 3, 5), shoutCome: effect(0.95, 3, 4), shoutDanger: effect(0.95, 3, 4), shoutHelp: effect(1, 3, 5), shoutQuiet: effect(0.7, 3, 2.4), sixSeven: effect(0.85, 3, 3), shoutRow: effect(0.9, 3, 3),
  rollName: effect(0.9, 3, 4.5), rollAnswer: effect(1, 4, 3),
  wetClicks: effect(0.85, 2, 2.6), inhaledSpeech: effect(0.9, 2, 2.6), bleat: effect(1, 3, 4.5), wrongHum: effect(0.8, 2, 2.8),
  skitter: effect(1, 3, 3.2), jointCrack: effect(0.8, 2, 2.2), longStep: effect(1, 3, 4), knuckles: effect(0.8, 2, 2.8), haul: effect(1, 3, 3.4), rattle: effect(0.8, 2, 2.4),
  nailTaps: effect(0.85, 2, 2.6), stridulation: effect(0.9, 2, 2.8), chitter: effect(0.95, 2, 3), spineCreak: effect(0.9, 2, 3), hollowMoan: effect(1, 3, 5), longBreath: effect(0.95, 2, 3), nailScrape: effect(0.75, 2, 2.6), gurgle: effect(0.95, 2, 3), whimper: effect(0.95, 2, 3.2), teethGrind: effect(0.8, 2, 2.4),
  metalMoan: ambient(0.8, 1, 6), scratching: effect(0.9, 1, 4), giggle: effect(0.85, 1, 4.5), patter: effect(0.9, 1, 4), hello: effect(0.85, 1, 4.5), murmur: effect(0.8, 1, 4), announcement: effect(0.75, 1, 5), musicBox: effect(0.7, 1, 4.5),
  tapRun: effect(0.6, 1, 2), flush: effect(0.8, 1, 2.6), rummage: effect(0.6, 1, 1.8), knock: effect(0.9, 2, 2.6), bookDrop: effect(0.8, 1, 2.6),
  sniff: effect(0.75, 2, 2), chuckle: effect(0.8, 2, 2.6), stab: effect(1, 3), tearing: effect(0.9, 3), boneSaw: effect(1, 3), grinding: effect(0.9, 3), feast: effect(1, 3), teethChatter: effect(0.9, 3, 2.6), snowStep: effect(0.85, 2, 2.8), exhale: effect(0.7, 2, 2.2), plunge: effect(0.95, 2, 4),
  instruments: effect(0.75, 2, 2.6), sawStart: effect(1, 3, 5), hardStep: effect(0.95, 2, 3), ratchet: effect(0.7, 2, 2.4), springSnap: effect(1, 3, 4), wireTwang: effect(0.85, 3, 3.5), gasHiss: effect(0.8, 3, 3),
  chalk: effect(0.6, 1, 2.6), chalkScreech: effect(1, 3, 5),
  servo: effect(0.6, 2, 2.6), counting: effect(0.8, 2, 2.2), explosion: effect(2.4, 5, 14),
  stingerCluster: scored(0.95), stingerDrop: effect(0.9, 3), stingerScrape: scored(0.85), heartbeat: { ...scored(1.7, 4), bus: 'heart' },
}

const loopTraits: Record<LoopName, Trait> = {
  freewheel: effect(0.75, 3, 2.4), propellers: effect(0.8, 4, 3.4), robotDrive: effect(0.7, 3, 2.6), chain: effect(0.6, 2, 2.2), robot: effect(0.55, 1, 2.2), lecture: effect(0.6, 1, 3), projector: effect(0.35, 0, 2),
  breathing: scored(0.6, 2), blood: scored(0.6, 2), lampBuzz: ambient(0.3, 0), hvac: ambient(0.55, 1), wind: ambient(0.9, 1, 5), dread: scored(0.55, 1), chase: scored(0.75, 3),
  maskBreath: effect(0.85, 3, 2.4), saw: effect(0.9, 3, 4.5), bubbling: effect(0.6, 1, 2.6), microwaveHum: effect(0.55, 1, 2.4), printing: effect(0.5, 1, 2.4), djSet: effect(0.5, 1, 2.4), flies: effect(0.55, 2, 2.6),
  weeping: effect(0.7, 1, 3), childCrying: effect(0.9, 2, 3), dollCrying: effect(0.7, 2, 2.6),
  fridges: ambient(0.4), fans: ambient(0.34), clocks: ambient(0.3), panes: ambient(0.42), pages: ambient(0.3), ballast: ambient(0.36), pipes: ambient(0.46),
  hammering: effect(1, 4, 3.4), keypunch: effect(0.5, 1, 2),
}

export const traits: Record<SoundName, Trait> = { ...oneShotTraits, ...loopTraits }

export const attenuation = (distance: number, near: number) => near / (near + 1.35 * Math.max(0, distance - near))

export function muffle(occluded: number) {
  const share = clamp(occluded, 0, 1)
  return { cutoff: 11000 * (380 / 11000) ** share, gain: 1 - 0.45 * share }
}

export const outranks = (a: Claim, b: Claim) => a.priority + a.loudness * 1.6 > b.priority + b.loudness * 1.6

export function weakest(claims: readonly Claim[]) {
  let index = -1
  for (let i = 0; i < claims.length; i++) if (index < 0 || outranks(claims[index], claims[i])) index = i
  return index
}

export type Admission = { admit: boolean; evict: number }

export function admission(playing: readonly Claim[], candidate: Claim, limit: number): Admission {
  if (candidate.loudness < SILENCE) return { admit: false, evict: -1 }
  if (playing.length < limit) return { admit: true, evict: -1 }
  const evict = weakest(playing)
  return outranks(candidate, playing[evict]) ? { admit: true, evict } : { admit: false, evict: -1 }
}

export function nextVariant(count: number, previous: number, roll: number) {
  if (count < 2) return 0
  if (previous < 0) return Math.floor(roll * count)
  return (previous + 1 + Math.floor(roll * (count - 1))) % count
}
