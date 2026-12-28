import type { Recipe } from './dsp.ts'
import { bleat, inhaledSpeech, wetClicks, wrongHum } from '../monster/creature.ts'
import { childCrying, dollCrying, giggle, patter } from '../oddities/children.ts'
import { metalMoan, scratching } from '../map/structure.ts'
import { doorCreak, doorLocked, doorSlam, liftDing, liftDoors, lockerClose, lockerOpen } from '../map/doors.ts'
import { clink, crinkle, footstep, monsterStep, pickup, pipeKnock, roll, smash } from '../player/impacts.ts'
import { gasHiss, hardStep, instruments, maskBreath, ratchet, saw, sawStart, springSnap, wireTwang } from '../monster/instruments.ts'
import { ballast, clocks, fans, fridges, hvac, pages, panes, pipes } from '../map/beds.ts'
import { djSet } from '../objects/dj.ts'
import { coffee, phone, projector, robot } from '../objects/machines.ts'
import { depositBeep, depositMotor, receipt } from '../objects/depositMachine.ts'
import { printer, printing } from '../objects/printers.ts'
import { bikeBell, chain, freewheel } from '../monster/bike.ts'
import { breaker, lampBuzz, powerDown, powerUp } from '../map/power.ts'
import { hammering, keypunch } from '../monster/process.ts'
import { bubbling } from '../map/bubbling.ts'
import { microwaveDoor, microwaveHum, microwavePing } from '../objects/microwave.ts'
import { meow } from '../objects/cat.ts'
import { chairScrape, clatter, crawl, drag, scuttle } from '../objects/objects.ts'
import { surfacing } from '../map/water.ts'
import { squawk } from '../map/birds.ts'
import { announcement, hello, murmur } from '../oddities/strangers.ts'
import { musicBox } from '../objects/musicBox.ts'
import { bookDrop, flush, knock, rummage, tapRun } from '../map/fittings.ts'
import { gurgle, haul, nailScrape, rattle, whimper } from '../monster/dragger.ts'
import { boneSaw, feast, grinding, stab, tearing } from '../monster/flesh.ts'
import { explosion, propellers } from '../monster/drone.ts'
import { exhale, plunge } from '../map/depths.ts'
import { snowStep, teethChatter } from '../monster/follower.ts'
import { chuckle, sniff, teethGrind } from '../monster/mouth.ts'
import { counting, robotDrive, servo } from '../monster/robotNoises.ts'
import { hollowMoan, knuckles, longBreath, longStep, spineCreak } from '../monster/giant.ts'
import { chitter, jointCrack, nailTaps, skitter, stridulation } from '../monster/skitter.ts'
import { bell, blood, chase, dread, heartbeat, stingerCluster, stingerDrop, stingerScrape, wind } from '../player/score.ts'
import { chalk, chalkScreech } from '../monster/chalk.ts'
import { flies } from '../map/flies.ts'
import { agony, shoutCome, shoutDanger, shoutHelp, shoutQuiet, shoutRow, sixSeven } from '../player/shouts.ts'
import { weeping } from '../oddities/sobs.ts'
import { rollAnswer, rollName } from '../objectives/roll.ts'
import { applause, breathing, cough, lecture, mumble, whisper } from '../monster/throats.ts'
import { bellow, chokedScream, draggerScream, fallingScream, giantScream, inhaledScream, manyScreams, rage, scream, screech, shriek, spiderScream, tornScream, wail } from '../monster/screams.ts'

const screams = { scream, shriek, bellow, inhaledScream, chokedScream, manyScreams, fallingScream, spiderScream, giantScream, draggerScream, screech, tornScream, wail } satisfies Record<string, Recipe>

const oneShots = {
  ...screams,
  agony, shoutCome, shoutDanger, shoutHelp, shoutQuiet, sixSeven, shoutRow,
  rollName, rollAnswer,
  footstep, monsterStep, clink, crinkle, pickup, smash, roll, pipeKnock,
  clatter, chairScrape, drag, crawl, scuttle,
  doorCreak, doorSlam, doorLocked, lockerOpen, lockerClose, liftDing, liftDoors,
  bell, bikeBell, phone, depositMotor, depositBeep, receipt, breaker, powerDown, powerUp, printer, coffee, microwaveDoor, microwavePing, surfacing, squawk, meow,
  whisper, mumble, rage, cough, applause,
  wetClicks, inhaledSpeech, bleat, wrongHum,
  skitter, jointCrack, nailTaps, stridulation, chitter,
  longStep, knuckles, spineCreak, hollowMoan, longBreath,
  haul, rattle, nailScrape, gurgle, whimper,
  metalMoan, scratching, giggle, patter, hello, murmur, announcement, musicBox,
  tapRun, flush, rummage, knock, bookDrop,
  sniff, chuckle, teethGrind, stab, tearing, boneSaw, grinding, feast, teethChatter, snowStep, exhale, plunge,
  instruments, sawStart, hardStep, ratchet, springSnap, wireTwang, gasHiss,
  chalk, chalkScreech,
  servo, counting, explosion,
  stingerCluster, stingerDrop, stingerScrape, heartbeat,
} satisfies Record<string, Recipe>

const loops = { freewheel, chain, propellers, robotDrive, robot, breathing, blood, lecture, projector, lampBuzz, hvac, wind, dread, chase, maskBreath, saw, bubbling, microwaveHum, printing, djSet, flies, weeping, childCrying, dollCrying, fridges, fans, clocks, panes, pages, ballast, pipes, hammering, keypunch } satisfies Record<string, Recipe>

export type OneShotName = keyof typeof oneShots
export type LoopName = keyof typeof loops
export type SoundName = OneShotName | LoopName

export const screamNames = Object.keys(screams) as (keyof typeof screams)[]
export const oneShotNames = Object.keys(oneShots) as OneShotName[]
export const loopNames = Object.keys(loops) as LoopName[]

const variants: Partial<Record<SoundName, number>> = {
  shoutCome: 3, shoutDanger: 3, shoutHelp: 3, shoutQuiet: 2, sixSeven: 3, shoutRow: 3,
  rollName: 2,
  footstep: 6, monsterStep: 4, clink: 4, crinkle: 3, pickup: 3, smash: 2, roll: 3, pipeKnock: 2, clatter: 5, chairScrape: 4, drag: 3, crawl: 4, scuttle: 2, doorCreak: 3, doorSlam: 2, doorLocked: 2, bikeBell: 2, whisper: 4, mumble: 4, rage: 2, cough: 3,
  scream: 4, shriek: 4, screech: 3, tornScream: 2, wail: 2, heartbeat: 6, bellow: 2, inhaledScream: 2, chokedScream: 2, manyScreams: 2, fallingScream: 2, spiderScream: 2, giantScream: 2, draggerScream: 2,
  surfacing: 2, squawk: 4, wetClicks: 3, inhaledSpeech: 3, bleat: 3, wrongHum: 3, skitter: 3, jointCrack: 2, haul: 2, instruments: 4, hardStep: 5, ratchet: 2, wireTwang: 2, bookDrop: 2, stab: 4,
  nailTaps: 2, stridulation: 2, chitter: 2, spineCreak: 2, hollowMoan: 2, nailScrape: 2, gurgle: 2, whimper: 2, teethGrind: 2,
  metalMoan: 2, scratching: 2, giggle: 3, patter: 2, hello: 2, announcement: 2, musicBox: 2,
  agony: 4, feast: 3, exhale: 3, chalk: 4,
}

export const variantCount = (name: SoundName) => variants[name] ?? 1

export type Job = { name: SoundName; variant: number; rate: number }

const recipes: Record<SoundName, Recipe> = { ...oneShots, ...loops }

const createSeed = (name: string, variant: number) => [...name].reduce((hash, letter) => Math.imul(hash ^ letter.charCodeAt(0), 16777619), 2166136261 + variant * 7919)

export const render = ({ name, variant, rate }: Job) => recipes[name](rate, createSeed(name, variant))
