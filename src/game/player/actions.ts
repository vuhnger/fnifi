import { type ObjectiveView, type PlayerView, type Snapshot, canDrink, grades } from '../../../shared/game/state.ts'
import { isInPond } from '../../../shared/map/pond.ts'
import { goods } from '../../../shared/game/rules.ts'
import { ROOM_DIGITS } from '../../../shared/map/terminals.ts'
import { CODE_DIGITS } from '../../../shared/objectives/code.ts'
import { isEmote } from '../../../shared/player/emotes.ts'
import { isShout } from '../../../shared/player/shouts.ts'
import type { Hud } from '../../ui/hud/hud.ts'
import { canRelay } from '../session/relay.ts'
import type { Session } from '../session/session.ts'
import type { Command, Controls } from './controls.ts'
import type { Lookout } from './lookout.ts'
import { type Target, isHold } from './targets.ts'
import { type Tool, heldTool, isCarried, nextTool, tools, useTool } from './tools.ts'
import type { Walker } from './walker.ts'

type Situation = { session: Session; snapshot: Snapshot; self: PlayerView; walker: Walker; target: Target | null; isActive: boolean; isAttacked: boolean; isPaused: boolean }

const numbered: ReadonlySet<Target['kind']> = new Set(['keypad', 'station', 'vending'])

const orders = ['doors', 'lamp'] as const

function countChoices(objective: ObjectiveView | null, self: string) {
  const { assignment, grades: exam } = objective ?? {}
  if (exam && exam.called === self) return grades.length
  return assignment?.question && assignment.isAnswering && assignment.called === self ? assignment.question.choices.length : 0
}

export class Actions {
  light = true
  tool: Tool = 'bottle'
  aired: string | null = null
  private isHolding = false
  private readonly controls: Controls
  private readonly hud: Hud
  private readonly lookout: Lookout
  private readonly pause: () => void

  constructor(controls: Controls, hud: Hud, lookout: Lookout, pause: () => void) {
    this.controls = controls
    this.hud = hud
    this.lookout = lookout
    this.pause = pause
  }

  reset() {
    this.light = true
    this.tool = 'bottle'
    this.aired = null
  }

  obey(situation: Situation) {
    const { controls } = this
    const { session, self, isActive, isAttacked, isPaused } = situation
    this.enterCode(situation)
    if (!isActive || self.laden || self.taken || self.seat !== null || isAttacked) controls.emotes.close()
    this.tool = heldTool(this.tool, self.bag)
    for (const command of controls.commands()) {
      if (command === 'pause') return this.pause()
      if (isPaused || isAttacked) continue
      if (self.taken === 'possessed') this.resist(command, session)
      else this.perform(command, situation)
    }
    if (this.isHolding && !controls.using) {
      this.isHolding = false
      session.act({ type: 'release' })
    }
  }

  private enterCode({ session, snapshot, self, target }: Situation) {
    const { controls } = this
    if (snapshot.descent.operator === self.id) return this.command(session)
    if (this.reply(session, snapshot, Number(controls.digits[0]))) return void (controls.digits = '')
    if (target?.kind === 'keypad' && controls.digits.length < CODE_DIGITS) return
    if (target?.kind === 'station') this.answer(session, target, Number(controls.digits[0]))
    if (target?.kind === 'vending') this.buy(session, target, Number(controls.digits[0]))
    if (target?.kind === 'keypad' && target.usable) session.act({ ...target.action, digits: controls.digits.slice(0, CODE_DIGITS) })
    if (!target || !numbered.has(target.kind)) this.selectTool(tools[Number(controls.digits.at(-1)) - 1], self.bag)
    controls.digits = ''
  }

  private command(session: Session) {
    const { controls } = this
    if (controls.digits.length <= ROOM_DIGITS) return
    const order = orders[Number(controls.digits[ROOM_DIGITS]) - 1]
    if (order) session.act({ type: 'command', room: controls.digits.slice(0, ROOM_DIGITS), order })
    controls.digits = ''
  }

  private selectTool(tool: Tool | undefined, bag: PlayerView['bag']) {
    if (tool && isCarried(tool, bag)) this.tool = tool
  }

  private answer(session: Session, { planet: { question }, action }: Extract<Target, { kind: 'station' }>, digit: number) {
    if (!question || !(digit >= 1 && digit <= question.choices.length)) return
    session.act({ ...action, choice: digit - 1 })
  }

  private reply(session: Session, { objective }: Snapshot, digit: number) {
    if (!(digit >= 1 && digit <= countChoices(objective, session.id))) return false
    session.act({ type: 'reply', choice: digit - 1 })
    return true
  }

  private buy(session: Session, { action }: Extract<Target, { kind: 'vending' }>, digit: number) {
    if (digit >= 1 && digit <= goods.length) session.act({ ...action, choice: digit - 1 })
  }

  private perform(command: Command, situation: Situation) {
    const { session, snapshot, self, walker } = situation
    this.lookout.obey(command, snapshot, self)
    if (command === 'jump' && self.status === 'active' && !self.held && !self.taken && self.seat === null) walker.jump()
    if (isShout(command)) session.act({ type: 'shout', call: command })
    if (isEmote(command)) session.act({ type: 'emote', emote: command })
    if (command === 'light' && !self.laden) this.light = !this.light
    if (command === 'next' || command === 'previous') this.tool = nextTool(this.tool, command === 'next' ? 1 : -1, self.bag)
    if (command === 'throw') this.useHeld(situation)
    if (command === 'relay' && canRelay(snapshot, this.aired)) session.act({ type: 'relay' })
    if (command === 'use') this.use(situation)
  }

  private useHeld({ session, self, walker }: Situation) {
    const action = isInPond(walker.body) && !canDrink(self) ? ({ type: 'breathe' } as const) : useTool(this.tool, self, walker)
    if (action) session.act(action)
  }

  private resist(command: Command, session: Session) {
    if (command === 'use' && !this.hud.dismiss()) session.act({ type: 'struggle' })
  }

  private use({ session, snapshot, self, target }: Situation) {
    if (this.hud.dismiss()) {
      this.controls.using = false
      return
    }
    if (snapshot.lookout) return session.act({ type: 'mark', ...this.lookout.place })
    if (self.status === 'hidden') return session.act({ type: 'unhide' })
    if (self.seat !== null) return session.act({ type: 'rise' })
    if (!target || numbered.has(target.kind) || (target.kind === 'site' && !target.usable) || (target.kind === 'locker' && target.isLaden)) return
    session.act(target.action)
    this.isHolding = isHold(target)
  }
}
