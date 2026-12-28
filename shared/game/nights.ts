import { clamp } from '../common/math.ts'
import type { Form } from '../monster/forms.ts'
import type { Destination } from '../objectives/sites.ts'
import type { Condition } from './conditions.ts'
import type { StashArea } from './stash.ts'
import type { Ending, Foe, PlannedKind } from './state.ts'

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

export type Danger = 'stalker' | 'ambush' | 'sacks' | 'drone' | 'mimic' | 'lookalike' | 'guardRobot' | 'glimpse' | 'crawler' | 'intrusion' | 'bold' | 'follower'
type Errand = readonly PlannedKind[]

type Night = {
  kind: 'bottles' | Foe
  rules: NightRules
  ease: readonly [alone: number, two: number, three: number]
  dangers: readonly Danger[]
  forms: readonly Form[]
  mourners: number
  conditions: readonly Condition[]
  errands: readonly Errand[]
  isShuffled: boolean
  destinations: readonly Destination[]
  key: 'dumpster' | 'tub' | null
  stash: StashArea | null
  extraRounds: number
  ending: Ending | null
}

const everyForm: readonly Form[] = ['man', 'spider', 'giant', 'dragger']
const farEnds: readonly Destination[] = ['tower', 'libraryBasement']
const anyErrands: readonly Errand[] = [['switches', 'rounds', 'delivery'], ['vault', 'code', 'call', 'rollcall', 'lecture'], ['shutter']]

const fifth: NightRules = { arrival: 40, walk: 1.9, run: 4.7, patrolRide: 3.8, ride: 6.9, sight: 17, noticeSeconds: 0.7, hearing: 1.2, lockerChance: 0.32, searchSeconds: 24, scareGap: [36, 64], blackouts: [100], rush: true, thief: true }
const hunt: NightRules = { ...fifth, arrival: Infinity, scareGap: [60, 100], blackouts: [], rush: false, thief: false }
const late: NightRules = { arrival: 40, walk: 2, run: 4.8, patrolRide: 4, ride: 7.2, sight: 18, noticeSeconds: 0.62, hearing: 1.3, lockerChance: 0.38, searchSeconds: 27, scareGap: [32, 56], blackouts: [55, 190, 330], rush: true, thief: true }
const lateHunt: NightRules = { ...hunt, walk: 2.1, run: 4.8, patrolRide: 4.1, ride: 7.3, sight: 19, noticeSeconds: 0.55, hearing: 1.35, lockerChance: 0.4, searchSeconds: 28 }

const bottles = {
  kind: 'bottles', rules: late, ease: [1.4, 1, 0.4], dangers: [], forms: everyForm, mourners: 8, conditions: [], errands: anyErrands, isShuffled: true, destinations: farEnds, key: 'tub', stash: null, extraRounds: 0, ending: null,
} satisfies Night
const fight = { ...bottles, forms: [], errands: [], destinations: [], key: null } satisfies Night

const nights: readonly Night[] = [
  {
    ...bottles, ease: [1, 0.5, 0], dangers: ['stalker'], forms: ['man'], mourners: 2, errands: [['switches']], isShuffled: false, destinations: [], key: null,
    rules: { arrival: 55, walk: 1.5, run: 4.1, patrolRide: 3, ride: 5.6, sight: 13, noticeSeconds: 1.3, hearing: 0.8, lockerChance: 0.08, searchSeconds: 12, scareGap: [54, 96], blackouts: [], rush: false, thief: false },
  },
  {
    ...bottles, ease: [1, 0.5, 0], dangers: ['stalker', 'ambush', 'sacks', 'drone'], forms: ['man', 'spider'], mourners: 2, conditions: ['fog', 'flood'], errands: [['rounds'], ['beers'], ['code', 'call']], isShuffled: false, destinations: ['tower'], key: null,
    rules: { arrival: 51, walk: 1.6, run: 4.3, patrolRide: 3.2, ride: 6, sight: 14, noticeSeconds: 1.1, hearing: 0.9, lockerChance: 0.14, searchSeconds: 15, scareGap: [46, 82], blackouts: [], rush: false, thief: true },
  },
  {
    ...bottles, ease: [1.2, 0.9, 0.3], dangers: ['stalker', 'ambush', 'sacks', 'mimic', 'lookalike', 'guardRobot'], forms: ['man', 'spider', 'giant'], mourners: 3, conditions: ['fog', 'flood'], errands: [['call', 'switches', 'delivery'], ['vault', 'lecture']], isShuffled: false, destinations: ['libraryBasement'], key: 'dumpster',
    rules: { arrival: 48, walk: 1.7, run: 4.45, patrolRide: 3.4, ride: 6.3, sight: 15, noticeSeconds: 0.95, hearing: 1, lockerChance: 0.2, searchSeconds: 18, scareGap: [42, 74], blackouts: [170], rush: true, thief: true },
  },
  {
    ...bottles, ease: [1.2, 0.9, 0.4], dangers: ['stalker', 'ambush', 'sacks', 'mimic', 'lookalike', 'guardRobot', 'glimpse', 'crawler', 'follower'], mourners: 4, conditions: ['fog', 'flood'], errands: [['lecture'], ['code', 'rounds', 'switches', 'delivery'], ['shutter', 'vault', 'call', 'rollcall']], isShuffled: false, key: 'dumpster',
    rules: { arrival: 45, walk: 1.8, run: 4.6, patrolRide: 3.6, ride: 6.6, sight: 16, noticeSeconds: 0.8, hearing: 1.1, lockerChance: 0.26, searchSeconds: 21, scareGap: [38, 68], blackouts: [130], rush: true, thief: true },
  },
  { ...bottles, kind: 'pantemannen', rules: fifth, dangers: ['stalker', 'ambush', 'sacks', 'mimic', 'lookalike', 'guardRobot', 'glimpse', 'crawler', 'intrusion', 'bold', 'follower'], mourners: 5, ending: 'home' },
  { ...fight, kind: 'surgeon', rules: hunt, ease: [0, 0, 0], dangers: ['glimpse', 'crawler', 'bold'], mourners: 6 },
  { ...bottles, dangers: ['stalker', 'ambush', 'sacks', 'mimic', 'lookalike', 'guardRobot', 'glimpse', 'crawler', 'intrusion', 'bold', 'follower'], mourners: 7, conditions: ['fog', 'flood'] },
  { ...fight, kind: 'both', rules: lateHunt, ease: [1.6, 1.5, 0.5], dangers: ['glimpse', 'crawler', 'bold'] },
  {
    ...bottles, dangers: ['stalker', 'ambush', 'sacks', 'drone', 'mimic', 'guardRobot', 'crawler', 'intrusion', 'bold', 'follower'], errands: [['switches', 'delivery'], ['lecture'], ['call', 'code'], ['shutter']], ending: 'morning',
    rules: { ...late, blackouts: [90, 240, 390] },
  },
  {
    ...bottles, dangers: ['stalker', 'mimic', 'lookalike', 'crawler', 'follower'], forms: ['man', 'spider'], mourners: 6, conditions: ['fog'], errands: [['rounds'], ['rollcall'], ['call', 'delivery']], destinations: ['tower'], key: 'dumpster',
    rules: { ...late, run: 4.65, sight: 15, hearing: 1.4, blackouts: [], thief: false },
  },
  {
    ...bottles, dangers: ['ambush', 'sacks', 'drone', 'guardRobot', 'bold'], forms: ['man', 'giant'], mourners: 5, conditions: ['flood'], errands: [['switches', 'code'], ['vault']], destinations: ['libraryBasement'],
    rules: { ...late, sight: 18.5, hearing: 1.15, blackouts: [120, 300] },
  },
  {
    ...bottles, dangers: ['stalker', 'lookalike', 'intrusion', 'crawler', 'sacks', 'follower'], forms: ['man', 'dragger'], mourners: 7, errands: [['delivery'], ['lecture'], ['code']], key: 'dumpster', stash: 'library',
    rules: { ...late, run: 4.7, lockerChance: 0.46, searchSeconds: 32, blackouts: [200] },
  },
  {
    ...bottles, dangers: ['ambush', 'mimic', 'guardRobot', 'glimpse', 'bold'], forms: ['man', 'spider', 'giant'], mourners: 6, conditions: ['fog'], errands: [['rounds', 'call'], ['shutter'], ['rollcall']],
    rules: { ...late, sight: 16, hearing: 1.35, blackouts: [60, 160, 260, 360], scareGap: [28, 50] },
  },
  {
    ...bottles, dangers: ['stalker', 'drone', 'sacks', 'lookalike', 'crawler', 'intrusion', 'follower'], forms: ['man', 'spider'], mourners: 8, errands: [['switches'], ['lecture', 'vault']], destinations: ['tower'], stash: 'tower',
    rules: { ...late, run: 4.7, noticeSeconds: 0.55, blackouts: [] },
  },
  {
    ...bottles, dangers: ['ambush', 'mimic', 'guardRobot', 'glimpse', 'crawler', 'bold', 'follower'], forms: ['man', 'giant', 'dragger'], mourners: 5, conditions: ['flood'], errands: [['delivery', 'code'], ['rollcall'], ['shutter']], destinations: ['libraryBasement'], key: 'dumpster',
    rules: { ...late, hearing: 1.45, sight: 16, blackouts: [150, 310] },
  },
  {
    ...bottles, dangers: ['stalker', 'ambush', 'sacks', 'drone', 'lookalike', 'intrusion', 'bold'], mourners: 8, conditions: ['fog', 'flood'], errands: [['call'], ['vault', 'shutter'], ['switches', 'rounds']],
    rules: { ...late, sight: 19, blackouts: [80, 220] },
  },
  {
    ...bottles, dangers: ['stalker', 'mimic', 'guardRobot', 'glimpse', 'crawler', 'intrusion', 'sacks', 'follower'], forms: ['man', 'spider', 'dragger'], mourners: 7, errands: [['rounds', 'delivery'], ['lecture'], ['call', 'vault'], ['shutter']], key: 'dumpster', stash: 'library',
    rules: { ...late, run: 4.7, lockerChance: 0.46, searchSeconds: 33, blackouts: [45] },
  },
  {
    ...bottles, kind: 'pantemannen', dangers: ['stalker', 'ambush', 'mimic', 'lookalike', 'guardRobot', 'crawler', 'bold'], conditions: ['fog'], errands: [['switches', 'code'], ['shutter']], extraRounds: 1,
    rules: { ...late, blackouts: [110] },
  },
  {
    ...bottles, dangers: ['stalker', 'drone', 'sacks', 'glimpse', 'crawler', 'intrusion', 'mimic', 'follower'], forms: ['man', 'spider', 'giant'], mourners: 6, conditions: ['flood'], errands: [['delivery'], ['code', 'vault'], ['rollcall']], destinations: ['tower'], key: 'dumpster',
    rules: { ...late, sight: 16, hearing: 1.4, blackouts: [70, 170, 270, 370, 470], scareGap: [28, 50] },
  },
  {
    ...bottles, dangers: ['stalker', 'ambush', 'lookalike', 'guardRobot', 'bold', 'intrusion', 'mimic', 'follower'], forms: ['man', 'dragger'], errands: [['call', 'switches'], ['lecture'], ['shutter']], stash: 'tower',
    rules: { ...late, noticeSeconds: 0.55, sight: 19, blackouts: [] },
  },
  { ...fight, kind: 'surgeon', rules: hunt, ease: [0, 0, 0], dangers: ['glimpse', 'crawler', 'bold'], mourners: 8, conditions: ['fog'], extraRounds: 1 },
  {
    ...bottles, dangers: ['stalker', 'ambush', 'sacks', 'drone', 'mimic', 'crawler', 'bold', 'glimpse', 'follower'], forms: ['man', 'spider', 'dragger'], mourners: 7, conditions: ['fog'], errands: [['rounds', 'code'], ['vault', 'shutter']], destinations: ['libraryBasement'],
    rules: { ...late, hearing: 1.45, sight: 17, blackouts: [130, 280] },
  },
  {
    ...bottles, dangers: ['stalker', 'sacks', 'lookalike', 'guardRobot', 'glimpse', 'crawler', 'intrusion', 'mimic', 'follower'], forms: ['man', 'giant'], conditions: ['flood'], errands: [['delivery', 'call'], ['rollcall'], ['code'], ['shutter']], key: 'dumpster', stash: 'library',
    rules: { ...late, run: 4.7, lockerChance: 0.48, searchSeconds: 34, blackouts: [180, 340] },
  },
  {
    ...bottles, kind: 'pantemannen', dangers: ['stalker', 'ambush', 'drone', 'lookalike', 'intrusion', 'glimpse', 'crawler', 'bold'], conditions: ['flood'], errands: [['call', 'delivery'], ['vault']], extraRounds: 2,
    rules: { ...late, sight: 19, blackouts: [60, 200] },
  },
  {
    ...bottles, dangers: ['ambush', 'sacks', 'mimic', 'guardRobot', 'glimpse', 'bold', 'crawler', 'drone', 'follower'], forms: ['man', 'giant', 'dragger'], conditions: ['fog', 'flood'], errands: [['switches', 'rounds'], ['lecture', 'code'], ['shutter']],
    rules: { ...late, hearing: 1.4, blackouts: [50, 150, 250, 350, 450], scareGap: [26, 46] },
  },
  {
    ...bottles, dangers: ['stalker', 'ambush', 'lookalike', 'mimic', 'glimpse', 'intrusion', 'crawler', 'sacks', 'follower'], forms: ['man', 'spider', 'giant'], mourners: 7, conditions: ['fog'], errands: [['delivery'], ['vault', 'rollcall'], ['call']], destinations: ['tower'], key: 'dumpster', stash: 'tower',
    rules: { ...late, run: 4.75, lockerChance: 0.46, searchSeconds: 32, sight: 17, blackouts: [210] },
  },
  { ...fight, kind: 'surgeon', rules: hunt, ease: [0, 0, 0], dangers: ['glimpse', 'crawler', 'bold'], mourners: 8, conditions: ['flood'], extraRounds: 2 },
  {
    ...bottles, dangers: ['stalker', 'sacks', 'drone', 'guardRobot', 'intrusion', 'bold', 'crawler', 'mimic', 'follower'], forms: ['man', 'giant', 'dragger'], errands: [['code', 'switches'], ['lecture'], ['vault', 'call'], ['shutter']], destinations: ['libraryBasement'],
    rules: { ...late, noticeSeconds: 0.55, hearing: 1.4, blackouts: [100, 230, 360] },
  },
  {
    ...bottles, dangers: ['stalker', 'ambush', 'sacks', 'lookalike', 'guardRobot', 'glimpse', 'bold', 'crawler', 'intrusion', 'follower'], conditions: ['fog', 'flood'], errands: [['rounds', 'delivery'], ['code', 'call'], ['rollcall', 'shutter']], key: 'dumpster',
    rules: { ...late, sight: 19, lockerChance: 0.44, blackouts: [65, 185, 305, 425], scareGap: [26, 46] },
  },
  { ...fight, kind: 'both', rules: lateHunt, ease: [1.6, 1.5, 0.5], dangers: ['glimpse', 'crawler', 'bold'], conditions: ['fog', 'flood'], extraRounds: 1, ending: 'daylight' },
]

export const LAST_NIGHT = nights.length
export const MOST_MOURNERS = Math.max(...nights.map(({ mourners }) => mourners))
const KNOWN_TOTALS = [5, 9]

export const nightOn = (night: number) => nights[night - 1]
export const hasDanger = (night: number, danger: Danger) => nightOn(night).dangers.includes(danger)
export const hasMet = (night: number, danger: Danger) => nights.slice(0, night).some(({ dangers }) => dangers.includes(danger))
export const isBottleNight = (night: number) => ['bottles', 'pantemannen'].includes(nightOn(night).kind)
export const lastKnownNight = (night: number) => KNOWN_TOTALS.find((total) => night <= total) ?? null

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

const teamRules = nights.map(({ rules, ease }) => [...ease, 0].map((each) => easeRules(rules, each)))
export const rulesFor = (night: number, players: number) => teamRules[night - 1][clamp(players, 1, teamRules[0].length) - 1]

const TEAM_QUOTAS = [6, 8, 11, 14, 16, 19, 22]
export const quotaFor = (night: number, players: number) => (isBottleNight(night) ? TEAM_QUOTAS[clamp(players, 1, TEAM_QUOTAS.length) - 1] : 0)
