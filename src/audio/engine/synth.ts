import type { Recipe } from './dsp.ts'
import { bleat, inhaledSpeech, wetClicks, wrongHum } from '../monster/creature.ts'
import { childCrying, dollCrying } from '../oddities/children.ts'
import { doorCreak, doorLocked, doorSlam, liftDoors, lockerClose, lockerOpen } from '../map/doors.ts'
import { clink, crinkle, footstep, monsterStep, pickup, pipeKnock, roll, smash } from '../player/impacts.ts'
import { gasHiss, hardStep, instruments, maskBreath, ratchet, saw, sawStart, springSnap, wireTwang } from '../monster/instruments.ts'
import { ballast, clocks, fans, fridges, pages, panes, pipes } from '../map/beds.ts'
import { djSet } from '../objects/dj.ts'
import { bikeBell, breaker, bubbling, chain, coffee, depositBeep, depositMotor, freewheel, hvac, lampBuzz, liftDing, phone, powerDown, powerUp, printer, projector, receipt, robot } from '../objects/machines.ts'
import { microwaveDoor, microwaveHum, microwavePing } from '../objects/microwave.ts'
import { chairScrape, clatter, crawl, drag, scuttle } from '../objects/objects.ts'
import { surfacing } from '../map/water.ts'
import { squawk } from '../map/birds.ts'
import { bookDrop, flush, knock, rummage, tapRun } from '../map/fittings.ts'
import { haul, rattle } from '../monster/dragger.ts'
import { stab, tearing } from '../monster/flesh.ts'
import { caneTap, hush } from '../monster/invigilator.ts'
import { chuckle, sniff } from '../monster/mouth.ts'
import { counting, keys } from '../monster/keys.ts'
import { knuckles, longStep } from '../monster/giant.ts'
import { jointCrack, skitter } from '../monster/skitter.ts'
import { bell, blood, chase, dread, heartbeat, stingerCluster, stingerDrop, stingerScrape, wind } from '../player/score.ts'
import { flies } from '../map/flies.ts'
import { shoutCome, shoutDanger, shoutHelp, shoutQuiet, sixSeven } from '../player/shouts.ts'
import { weeping } from '../oddities/sobs.ts'
import { rollAnswer, rollName } from '../objectives/roll.ts'
import { applause, breathing, cough, lecture, mumble, whisper } from '../monster/throats.ts'
import { bellow, chokedScream, fallingScream, inhaledScream, manyScreams, rage, scream, shriek } from '../monster/screams.ts'

const screams = { scream, shriek, bellow, inhaledScream, chokedScream, manyScreams, fallingScream } satisfies Record<string, Recipe>

const oneShots = {
  ...screams,
  shoutCome, shoutDanger, shoutHelp, shoutQuiet, sixSeven,
  rollName, rollAnswer,
  footstep, monsterStep, clink, crinkle, pickup, smash, roll, pipeKnock,
  clatter, chairScrape, drag, crawl, scuttle,
  doorCreak, doorSlam, doorLocked, lockerOpen, lockerClose, liftDing, liftDoors,
  bell, bikeBell, phone, depositMotor, depositBeep, receipt, breaker, powerDown, powerUp, printer, coffee, microwaveDoor, microwavePing, surfacing, squawk,
  whisper, mumble, rage, cough, applause,
  wetClicks, inhaledSpeech, bleat, wrongHum,
  skitter, jointCrack, longStep, knuckles, haul, rattle,
  tapRun, flush, rummage, knock, bookDrop,
  sniff, chuckle, stab, tearing, caneTap, hush,
  instruments, sawStart, hardStep, ratchet, springSnap, wireTwang, gasHiss,
  keys, counting,
  stingerCluster, stingerDrop, stingerScrape, heartbeat,
} satisfies Record<string, Recipe>

const loops = { freewheel, chain, robot, breathing, blood, lecture, projector, lampBuzz, hvac, wind, dread, chase, maskBreath, saw, bubbling, microwaveHum, djSet, flies, weeping, childCrying, dollCrying, fridges, fans, clocks, panes, pages, ballast, pipes } satisfies Record<string, Recipe>

export type OneShotName = keyof typeof oneShots
export type LoopName = keyof typeof loops
export type SoundName = OneShotName | LoopName

export const screamNames = Object.keys(screams) as (keyof typeof screams)[]
export const oneShotNames = Object.keys(oneShots) as OneShotName[]
export const loopNames = Object.keys(loops) as LoopName[]

const variants: Partial<Record<SoundName, number>> = {
  shoutCome: 3, shoutDanger: 3, shoutHelp: 3, shoutQuiet: 2, sixSeven: 3,
  rollName: 2,
  footstep: 6, monsterStep: 4, clink: 4, crinkle: 3, pickup: 3, smash: 2, roll: 3, pipeKnock: 2, clatter: 5, chairScrape: 4, drag: 3, crawl: 4, scuttle: 2, doorCreak: 3, doorSlam: 2, doorLocked: 2, bikeBell: 2, whisper: 4, mumble: 4, rage: 2, cough: 3,
  scream: 4, shriek: 2, bellow: 2, inhaledScream: 2, chokedScream: 2, manyScreams: 2, fallingScream: 2,
  surfacing: 2, squawk: 4, wetClicks: 3, inhaledSpeech: 3, bleat: 3, wrongHum: 3, skitter: 3, jointCrack: 2, haul: 2, instruments: 4, hardStep: 5, ratchet: 2, wireTwang: 2, bookDrop: 2, stab: 4, keys: 3, counting: 2,
}

export const variantCount = (name: SoundName) => variants[name] ?? 1

export type Job = { name: SoundName; variant: number; rate: number }

const recipes: Record<SoundName, Recipe> = { ...oneShots, ...loops }

const seedOf = (name: string, variant: number) => [...name].reduce((hash, letter) => Math.imul(hash ^ letter.charCodeAt(0), 16777619), 2166136261 + variant * 7919)

export const render = ({ name, variant, rate }: Job) => recipes[name](rate, seedOf(name, variant))
