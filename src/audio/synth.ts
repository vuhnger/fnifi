import type { Recipe } from './dsp.ts'
import { bleat, inhaledSpeech, wetClicks, wrongHum } from './creature.ts'
import { doorCreak, doorLocked, doorSlam, liftDoors, lockerClose, lockerOpen } from './doors.ts'
import { clink, crinkle, footstep, monsterStep, pickup, pipeKnock, roll, smash } from './impacts.ts'
import { gasHiss, hardStep, instruments, maskBreath, ratchet, saw, sawStart, springSnap, wireTwang } from './instruments.ts'
import { ballast, clocks, fans, fridges, pages, panes, pipes } from './beds.ts'
import { djSet } from './dj.ts'
import { bikeBell, breaker, bubbling, chain, coffee, depositBeep, depositMotor, freewheel, hvac, lampBuzz, liftDing, phone, powerDown, powerUp, printer, projector, receipt, robot } from './machines.ts'
import { microwaveDoor, microwaveHum, microwavePing } from './microwave.ts'
import { chairScrape, clatter, crawl, drag, scuttle } from './objects.ts'
import { surfacing } from './water.ts'
import { squawk } from './birds.ts'
import { bookDrop, flush, knock, rummage, tapRun } from './fittings.ts'
import { haul, rattle } from './dragger.ts'
import { chuckle, sniff, teeth } from './mouth.ts'
import { knuckles, longStep } from './giant.ts'
import { jointCrack, skitter } from './skitter.ts'
import { bell, blood, chase, dread, heartbeat, impulse, stingerCluster, stingerDrop, stingerScrape, wind } from './score.ts'
import { flies } from './flies.ts'
import { shoutCome, shoutDanger, shoutHelp, shoutQuiet } from './shouts.ts'
import { weeping } from './sobs.ts'
import { applause, breathing, cough, lecture, mumble, rage, whisper } from './throats.ts'
import { bellow, chokedScream, fallingScream, inhaledScream, manyScreams, scream, shriek } from './screams.ts'

const oneShots = {
  shoutCome, shoutDanger, shoutHelp, shoutQuiet,
  footstep, monsterStep, clink, crinkle, pickup, smash, roll, pipeKnock,
  clatter, chairScrape, drag, crawl, scuttle,
  doorCreak, doorSlam, doorLocked, lockerOpen, lockerClose, liftDing, liftDoors,
  bell, bikeBell, phone, depositMotor, depositBeep, receipt, breaker, powerDown, powerUp, printer, coffee, microwaveDoor, microwavePing, surfacing, squawk,
  whisper, mumble, rage, scream, cough, applause,
  shriek, bellow, inhaledScream, chokedScream, manyScreams, fallingScream,
  wetClicks, inhaledSpeech, bleat, wrongHum,
  skitter, jointCrack, longStep, knuckles, haul, rattle,
  tapRun, flush, rummage, knock, bookDrop,
  sniff, chuckle, teeth,
  instruments, sawStart, hardStep, ratchet, springSnap, wireTwang, gasHiss,
  stingerCluster, stingerDrop, stingerScrape, heartbeat,
} satisfies Record<string, Recipe>

const loops = { freewheel, chain, robot, breathing, blood, lecture, projector, lampBuzz, hvac, wind, dread, chase, maskBreath, saw, bubbling, microwaveHum, djSet, flies, weeping, fridges, fans, clocks, panes, pages, ballast, pipes } satisfies Record<string, Recipe>

export type OneShotName = keyof typeof oneShots
export type LoopName = keyof typeof loops
export type SoundName = OneShotName | LoopName

export const oneShotNames = Object.keys(oneShots) as OneShotName[]
export const loopNames = Object.keys(loops) as LoopName[]

const variants: Partial<Record<SoundName, number>> = {
  shoutCome: 3, shoutDanger: 3, shoutHelp: 3, shoutQuiet: 2,
  footstep: 6, monsterStep: 4, clink: 4, crinkle: 3, pickup: 3, smash: 2, roll: 4, pipeKnock: 2, clatter: 5, chairScrape: 4, drag: 3, crawl: 4, scuttle: 2, doorCreak: 3, doorSlam: 2, doorLocked: 2, bikeBell: 2, whisper: 4, mumble: 4, rage: 2, scream: 3, cough: 3,
  surfacing: 3, squawk: 4, wetClicks: 3, inhaledSpeech: 3, bleat: 3, wrongHum: 3, skitter: 3, jointCrack: 2, haul: 2, instruments: 4, hardStep: 5, ratchet: 2, wireTwang: 2, rummage: 3, knock: 2, bookDrop: 2, sniff: 2, chuckle: 2,
}

export const variantCount = (name: SoundName) => variants[name] ?? 1

export type Job = { name: SoundName | 'impulse'; variant: number; rate: number }

const recipes: Record<Job['name'], Recipe> = { ...oneShots, ...loops, impulse }

const seedOf = (name: string, variant: number) => [...name].reduce((hash, letter) => Math.imul(hash ^ letter.charCodeAt(0), 16777619), 2166136261 + variant * 7919)

export const render = ({ name, variant, rate }: Job) => recipes[name](rate, seedOf(name, variant))
