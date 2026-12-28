import type { DescentView, GameEvent, PlayerView, Snapshot } from '../../../shared/game/state.ts'
import { TELETYPE, isInReplica } from '../../../shared/map/terminals.ts'
import { nameFloor } from '../../../shared/map/shapes.ts'
import { deepestLevel } from '../../game/session/depth.ts'
import type { Target } from '../../game/player/targets.ts'
import { fill, strings } from '../../locales/strings.ts'
import { nameOf } from './names.ts'
import type { Task } from './task.ts'

type DescentEvent = Extract<GameEvent, { type: 'descent' }>
type Visitor = Pick<PlayerView, 'id' | 'floor'>
type Fixture = Extract<Target, { kind: 'teletype' | 'console' | 'punch' | 'reader' | 'gateway' }>

const { descent } = strings
const { tasks, toasts, prompts } = descent

const createTask = (icon: Task['icon'], text: string, places: Task['places'] = []): Task => ({ icon, text, tone: 'goal', share: null, left: null, places, isOrdered: false })

export function describeDescent({ operator, run }: DescentView, { id, floor }: Visitor): Task | null {
  if (operator === id) return createTask('terminal', run ? tasks.guide : tasks.wait)
  if (!run || !isInReplica({ floor })) return null
  if (run.isFed) return createTask('downstairs', tasks.descend)
  if (run.cards >= run.needed) return createTask('machine', tasks.feed)
  return createTask('punched', tasks.punch, Array.from({ length: run.needed }, (_, index) => ({ icon: 'punched', state: index < run.cards ? 'done' : 'open', share: 0, isOwn: false })))
}

export function describeDepth({ level, operator, run }: DescentView, { id, floor }: Visitor, target: Target | null) {
  if (!isInReplica({ floor }) && operator !== id && target?.kind !== 'teletype') return ''
  return fill(descent.depth, { level: run?.level ?? level, deepest: Math.max(1, deepestLevel()) })
}

export function describeDescentEvent({ act, player }: DescentEvent, { self, snapshot }: { self: string; snapshot: Pick<Snapshot, 'players'> }) {
  if (act === 'doors' || act === 'lamp') return null
  if (act === 'found') return { text: fill(toasts.found, { floor: nameFloor(TELETYPE.floor) }), seconds: 7 }
  const { own, other } = toasts[act]
  const text = player === self ? own : fill(other, { name: nameOf(snapshot.players, player) })
  return text ? { text, seconds: 5 } : null
}

export function describeFixture(target: Fixture) {
  switch (target.kind) {
    case 'teletype': return prompts.teletype[target.ready]
    case 'console': return target.isManned ? prompts.consoleTaken : prompts.console
    case 'punch': return target.isDone ? prompts.punched : fill(strings.hud.holding, { action: prompts.punch })
    case 'gateway': return target.isOpen ? prompts.gateOpen : prompts.gateShut
    case 'reader':
      if (target.isFed) return prompts.fed
      return target.missing > 0 ? fill(prompts.hungry, { count: target.missing }) : fill(strings.hud.holding, { action: prompts.feed })
  }
}

export function canUseFixture(target: Target) {
  switch (target.kind) {
    case 'teletype': return target.ready !== 'closed'
    case 'console': return !target.isManned
    case 'punch': return !target.isDone
    case 'gateway': return target.isOpen
    case 'reader': return !target.isFed && target.missing <= 0
    default: return true
  }
}
