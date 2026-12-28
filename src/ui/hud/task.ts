import { type AssignmentStage, type AssignmentView, type FinaleView, type Foe, type GradesView, type LectureView, type ObjectiveView, type PlayerView, type PossessionView, type PubView, type SiteView, type RollView, type Snapshot, isPossessed, isUnharmed } from '../../../shared/game/state.ts'
import { isTowerSpot } from '../../../shared/game/rules.ts'
import { nameFloor } from '../../../shared/map/shapes.ts'
import type { Body } from '../../../shared/map/world.ts'
import type { GoalKind, Guide, Way } from '../../game/player/guide.ts'
import { fill, strings } from '../../locales/strings.ts'
import { describeAssignment } from './assignment.ts'
import { describeGrades } from './grades.ts'
import type { IconName } from './icons.ts'
import { describeDescent } from './descent.ts'
import { describeLecture, shareOfLecture } from './lecture.ts'
import { describeStep } from './objectives.ts'
import { countBeers, describePub } from './pub.ts'
import { nameGoal } from './universe.ts'

type Tone = 'calm' | 'goal' | 'danger'
type Place = { icon: IconName; state: 'open' | 'busy' | 'done'; share: number; isOwn: boolean }
export type Task = { icon: IconName; text: string; tone: Tone; share: number | null; left: number | null; places: Place[]; isOrdered: boolean }

const HURRY_SECONDS = 20
const LEVEL = 1.2
const STEEP = 0.7

const goals: Record<Exclude<GoalKind, 'objective' | 'stage'>, [IconName, Tone]> = {
  trapped: ['trapped', 'danger'],
  hide: ['hide', 'danger'],
  evade: ['hide', 'danger'],
  leave: ['leave', 'goal'],
  key: ['key', 'goal'],
  unlock: ['key', 'goal'],
  meet: ['leave', 'goal'],
  last: ['last', 'goal'],
  planet: ['planet', 'goal'],
  home: ['gate', 'goal'],
  air: ['air', 'danger'],
  grasped: ['trapped', 'danger'],
  power: ['power', 'calm'],
  deposit: ['machine', 'calm'],
  office: ['card', 'calm'],
  collect: ['bottle', 'calm'],
}

const stageIcons: Record<Foe, readonly IconName[]> = {
  pantemannen: ['power', 'flashlight', 'cage', 'last'],
  surgeon: ['power', 'phone', 'bottle', 'leave'],
  both: ['power', 'clock', 'bottle', 'cage', 'leave'],
  visit: ['person'],
  crowd: ['flashlight', 'flashlight', 'leave'],
  toddler: ['crank', 'flashlight', 'crank', 'leave'],
  pond: ['downstairs', 'valve', 'flashlight', 'upstairs'],
  lecturer: ['power', 'protocol', 'leave'],
}

function describeStage(stage: (typeof strings.finale)[Foe][number], players: readonly PlayerView[]) {
  if ('alone' in stage && stage.alone && players.filter(isUnharmed).length === 1) return stage.alone
  if ('carried' in stage && stage.carried && players.some(({ bag }) => bag.includes('last'))) return stage.carried
  return stage.text
}

function getPlaceState({ state }: SiteView): Place['state'] {
  if (state === 'done') return 'done'
  return state === 'engaged' ? 'busy' : 'open'
}

const listNames = ({ index, total }: RollView): Place[] =>
  Array.from({ length: Math.max(total - 1, index + 1) }, (_, name) => ({ icon: 'person', state: name < index ? 'done' : 'open', share: 0, isOwn: name === index }))

function describeObjective(objective: ObjectiveView, players: readonly PlayerView[], self: string, guide: Guide | null): Task {
  const { kind, left, limit, roll, sites } = objective
  const { icon, text, site: own } = describeStep(objective, players, self, guide)
  const places: Place[] = roll?.isOpen ? listNames(roll) : sites.map((site) => ({ icon: site.kind, state: getPlaceState(site), share: site.progress, isOwn: site === own }))
  return { icon, text, tone: left < HURRY_SECONDS ? 'danger' : 'goal', share: left / limit, left, places: places.length > 1 ? places : [], isOrdered: kind === 'delivery' }
}

function describeAudience({ left, limit, sites }: ObjectiveView, lecture: LectureView, players: readonly PlayerView[], self: string, possession: PossessionView | null): Task {
  const text = describeLecture(lecture, players, self, possession)
  if (lecture.stage === 'gather') return { icon: 'seat', text, tone: left < HURRY_SECONDS ? 'danger' : 'goal', share: left / limit, left, places: sites.length > 1 ? sites.map((site) => ({ icon: 'seat', state: getPlaceState(site), share: site.progress, isOwn: site.holder === self })) : [], isOrdered: false }
  const isWatching = lecture.stage === 'watch' && !lecture.missing.includes(self)
  return createTask(lecture.stage === 'hunt' ? 'hide' : 'seat', text, isWatching ? 'goal' : 'danger', shareOfLecture(lecture, players, possession))
}

function describeEvening({ sites }: ObjectiveView, pub: PubView, players: readonly PlayerView[], self: string): Task {
  const places: Place[] = pub.stage === 'drink'
    ? countBeers(pub, self).map((isEmpty) => ({ icon: 'glass', state: isEmpty ? 'done' : 'open', share: 0, isOwn: false }))
    : sites.map((site) => ({ icon: site.kind, state: getPlaceState(site), share: site.progress, isOwn: site.holder === self }))
  return { ...createTask(pub.stage === 'guests' ? 'switch' : 'glass', describePub(pub, players, self), 'goal'), places }
}

const assignmentIcons: Record<AssignmentStage, IconName> = { search: 'page', gather: 'tray', board: 'terminal', hunt: 'hide' }

function describeCoursework({ left, limit, sites }: ObjectiveView, assignment: AssignmentView, players: readonly PlayerView[], self: string): Task {
  const { stage, isFull, pages, called } = assignment
  const text = describeAssignment(assignment, players, self)
  const icon = stage === 'search' && isFull ? 'tray' : assignmentIcons[stage]
  if (stage === 'hunt') return createTask(icon, text, 'danger')
  if (stage === 'board') return { ...createTask(icon, text, called === self ? 'danger' : 'goal'), left: assignment.left }
  const places = pages.map(({ holder }, index): Place => ({ icon: 'page', state: getPlaceState(sites[index]), share: sites[index].progress, isOwn: holder === self }))
  return { ...createTask(icon, text, left < HURRY_SECONDS ? 'danger' : 'goal', left / limit), left, places }
}

function describeExam(view: GradesView, players: readonly PlayerView[], self: string): Task {
  const { round, rounds, called, left } = view
  const places = Array.from({ length: rounds }, (_, index): Place => ({ icon: 'protocol', state: index < round ? 'done' : 'open', share: 0, isOwn: index === round }))
  return { ...createTask(called ? 'terminal' : 'protocol', describeGrades(view, players, self), called === self ? 'danger' : 'goal'), left: called ? left : null, places }
}

const createTask = (icon: IconName, text: string, tone: Tone, share: number | null = null): Task => ({ icon, text, tone, share, left: null, places: [], isOrdered: false })

function listVoters({ scene }: FinaleView, players: readonly PlayerView[], self: string): Place[] {
  if (scene?.kind !== 'visit') return []
  const voters = players.filter(isUnharmed)
  const [agreed] = [...scene.stands].sort((a, b) => b.length - a.length)
  return voters.length > 1 ? voters.map(({ id }) => ({ icon: 'person', state: agreed.includes(id) ? 'done' : 'open', share: 0, isOwn: id === self })) : []
}

function describeFinale(finale: FinaleView, players: readonly PlayerView[], self: string): Task {
  const { foe, stage, progress } = finale
  return { ...createTask(stageIcons[foe][stage], describeStage(strings.finale[foe][stage], players), 'goal', progress || null), places: listVoters(finale, players, self) }
}

function describeGoal(kind: keyof typeof goals) {
  const [icon, tone] = goals[kind]
  return createTask(icon, kind === 'hide' || kind === 'evade' ? '' : strings.guide[kind], tone)
}

export function describeTask({ objective, finale, players, possession, descent }: Pick<Snapshot, 'objective' | 'finale' | 'players' | 'possession' | 'descent'>, self: string, guide: Guide | null): Task | null {
  if (isPossessed(players, self)) return null
  const player = players.find(({ id }) => id === self)
  const visit = player && describeDescent(descent, player)
  if (visit) return visit
  if (guide && guide.kind !== 'objective' && guide.kind !== 'stage') return describeGoal(guide.kind)
  if (objective?.lecture) return describeAudience(objective, objective.lecture, players, self, possession)
  if (objective?.pub) return objective.pub.stage === 'dark' ? null : describeEvening(objective, objective.pub, players, self)
  if (objective?.assignment) return describeCoursework(objective, objective.assignment, players, self)
  if (objective?.grades) return describeExam(objective.grades, players, self)
  if (objective) return describeObjective(objective, players, self, guide)
  if (finale) return describeFinale(finale, players, self)
  return player?.status === 'active' ? describeGoal('collect') : null
}

type Destination = Pick<Way, 'place' | 'room' | 'distance'>

const isOnTowerFloor = (guide: Destination, self: Body) => self.floor === guide.place.floor && isTowerSpot(self)

function describePlace(guide: Destination, self: Body) {
  if (!isTowerSpot(guide.place) || isOnTowerFloor(guide, self)) return nameGoal(guide)
  return fill(strings.guide.tower, { floor: nameFloor(guide.place.floor) })
}

type Climb = { icon: 'upstairs' | 'downstairs'; text: string }

function describeRise(distance: number, climb = 0): Climb | null {
  if (Math.abs(climb) < Math.min(LEVEL, distance * STEEP)) return null
  return climb > 0 ? { icon: 'upstairs', text: strings.guide.above } : { icon: 'downstairs', text: strings.guide.below }
}

export function describeWay(guide: Destination & Pick<Way, 'climb'>, self: Body): { room: string; distance: number; climb: Climb | null } {
  const floors = Math.abs(guide.place.floor - self.floor)
  const isUp = guide.place.floor > self.floor
  const { up, down, farUp, farDown } = strings.guide
  const line = floors === 1 ? (isUp ? up : down) : isUp ? farUp : farDown
  return { room: describePlace(guide, self), distance: Math.ceil(guide.distance), climb: floors === 0 ? describeRise(guide.distance, guide.climb) : { icon: isUp ? 'upstairs' : 'downstairs', text: fill(line, { floors }) } }
}
