import { CODE_DIGITS } from '../../shared/plays.ts'
import { BAG_SIZE, NIGHTS, DAWN_HOUR, canWakeAgain, clockHours, type ItemKind } from '../../shared/rules.ts'
import type { GameEvent, PlayerStatus, PlayerView, Snapshot } from '../../shared/state.ts'
import { QUESTIONS_PER_PLANET } from '../../shared/voyage.ts'
import type { Body } from '../../shared/world.ts'
import type { Guide } from '../game/guide.ts'
import { nameKey } from '../game/bindings.ts'
import type { Settings } from '../game/settings.ts'
import type { Target } from '../game/targets.ts'
import { fill, strings } from '../locales/strings.ts'
import { h, svg, text } from './dom.ts'
import { FloorPlan } from './floorPlan.ts'
import { HoldMeter } from './holdMeter.ts'
import { listFirstKeys } from './keys.ts'
import { messageFor } from './messages.ts'
import { canUse, describeTarget } from './prompts.ts'
import { describeTask, describeWay } from './task.ts'
import { QuestionPanel, describeTrace } from './universe.ts'

export type HudState = { snapshot: Snapshot; self: PlayerView; target: Target | null; guide: Guide | null; body: Body; yaw: number; turn: number; digits: string; relay: boolean; stamina: number; attacked: boolean; spectating: string | null; isReconnecting: boolean }
type Condition = Pick<HudState, 'spectating' | 'isReconnecting'> & { snapshot: Pick<Snapshot, 'mercy' | 'night' | 'players'>; self: Pick<PlayerView, 'id' | 'status' | 'bleed'> }

const shapes: Record<ItemKind, string> = {
  bottle: 'M10 2h4v5c0 2 3 3 3 7v7a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-7c0-4 3-5 3-7z',
  can: 'M8 5l1-2h6l1 2v15l-1 2H9l-1-2zM8 5h8M8 20h8',
  large: 'M10 1h4v4c0 2 4 3 4 7v9a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-9c0-4 4-5 4-7zM6 13h12M6 17h12',
  last: 'M10 2h4v5c0 2 3 3 3 7v7a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-7c0-4 3-5 3-7zM7 14h10',
  battery: 'M9 4h6v2h2v16H7V6h2z',
  socks: 'M8 2h6v10l5 5a2.5 2.5 0 0 1-3.5 3.5L8 14zM8 5h6M4 5v9l6 6',
  note: 'M6 3h9l3 3v15H6zM9 10h6M9 14h6',
}

const { hud, prompts } = strings
const mates: Partial<Record<PlayerStatus, string>> = { downed: hud.needsHelp, dead: hud.isGone, away: hud.isAway, waiting: hud.isWaiting }
const LOW_BATTERY = 0.15

function formatClock({ night, elapsed }: Snapshot) {
  const hours = night > NIGHTS ? DAWN_HOUR : clockHours(elapsed) % 24
  const minutes = Math.floor((hours % 1) * 6) * 10
  return `${String(Math.floor(hours)).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

function describeDowned({ snapshot: { mercy, players }, self: { id, bleed } }: Pick<Condition, 'snapshot' | 'self'>, helpKey: string) {
  const helper = players.find(({ hold }) => hold?.kind === 'revive' && hold.subject === id)
  if (helper) return fill(hud.helped, { name: helper.name })
  return fill(mercy ? hud.gettingUp : hud.downed, { seconds: Math.ceil(bleed), key: helpKey })
}

export function describeCondition({ snapshot, self, spectating, isReconnecting }: Condition, helpKey: string) {
  const { status, bleed } = self
  if (isReconnecting) return hud.reconnecting
  if (status === 'downed') return describeDowned({ snapshot, self }, helpKey)
  if (status === 'waiting') return spectating ? fill(hud.waitingWith, { name: spectating }) : hud.waiting
  if (status === 'left') return spectating ? fill(hud.outWith, { name: spectating }) : hud.out
  if (spectating) return fill(canWakeAgain(snapshot.night) ? hud.spectating : hud.spectatingLast, { name: spectating, seconds: Math.ceil(bleed) })
  return status === 'dead' ? hud.gone : ''
}

function describeMate({ name, status }: PlayerView) {
  const text = mates[status]
  return text ? fill(text, { name }) : name
}

export function describeQuota({ exitOpen, deposited, quota }: Pick<Snapshot, 'exitOpen' | 'deposited' | 'quota'>) {
  if (quota > 0) return fill(hud.quota, { count: deposited, quota })
  return exitOpen ? hud.exitOpen : ''
}

const scaleTo = (bar: HTMLElement, share: number) => (bar.style.transform = `scaleX(${share.toFixed(3)})`)

export class Hud {
  readonly root: HTMLElement
  private readonly settings: Settings
  private readonly bag = h('div', { class: 'bag', role: 'img' })
  private readonly slots: HTMLElement[]
  private readonly quota = h('p', { class: 'quota' })
  private readonly clock = h('p', { class: 'clock' })
  private readonly trace = h('p')
  private readonly question = new QuestionPanel()
  private readonly battery = h('i')
  private readonly lungs = h('i')
  private readonly lungsBox: HTMLElement
  private readonly key = h('kbd')
  private readonly label = h('span')
  private readonly prompt: HTMLElement
  private readonly dot = h('div', { class: 'dot' })
  private readonly bar = h('i')
  private readonly meter = new HoldMeter()
  private readonly progress: HTMLElement
  private readonly caption = h('p', { class: 'caption', 'aria-live': 'polite' })
  private readonly toast = h('p', { class: 'toast', role: 'status' })
  private readonly task: HTMLElement
  private readonly taskTitle = h('strong')
  private readonly taskText = h('span')
  private readonly taskTime = h('time')
  private readonly way: HTMLElement
  private readonly wayText = h('span')
  private readonly arrow = svg('0 0 24 24', 'M12 3v18M5 10l7-7 7 7')
  private readonly plan = new FloorPlan()
  private readonly crew = h('ul', { class: 'crew' })
  private readonly card = h('div', { class: 'night' })
  private readonly paper = h('article', { class: 'note' })
  private readonly radio: HTMLElement
  private readonly radioKey = h('kbd')
  private readonly view = h('p', { class: 'spectating' })
  private readonly timers = new Map<HTMLElement, number>()
  private bagKey = ''
  private crewKey = ''
  private reading = false

  constructor(settings: Settings) {
    this.settings = settings
    this.slots = Array.from({ length: BAG_SIZE }, () => h('span'))
    this.bag.append(...this.slots)
    this.prompt = h('div', { class: 'prompt' }, this.key, this.label)
    this.progress = h('div', { class: 'progress' }, this.bar)
    this.lungsBox = h('div', { class: 'lungs' }, this.lungs)
    this.way = h('p', { class: 'way' }, this.arrow, this.wayText)
    this.task = h('div', { class: 'task' }, this.taskTitle, this.taskText, this.taskTime, this.way)
    this.radio = h('p', { class: 'radio' }, this.radioKey, h('span', {}, strings.controls.actions.relay))
    this.root = h('div', { class: 'hud' },
      h('div', { class: 'top' }, h('div', {}, this.clock, this.quota, this.trace), h('div', {}, this.task, this.toast), this.crew),
      this.dot, this.prompt, this.progress, this.radio, this.caption, this.view,
      h('div', { class: 'low' }, this.bag, h('div', { class: 'cell', role: 'img', 'aria-label': hud.battery }, this.battery), this.lungsBox),
      this.plan.root,
      this.question.root, this.card, this.paper)
    this.show(false)
  }

  show(on: boolean) {
    this.root.hidden = !on
    if (on) return
    for (const element of [this.caption, this.toast, this.card]) this.flash(element, 0)
    this.reading = false
    this.paper.classList.remove('on')
  }

  night({ night, quota, players }: Snapshot) {
    const keys = listFirstKeys(this.settings.bindings, players.length)
    this.card.replaceChildren(
      h('h1', {}, fill(hud.night, { night })), h('p', {}, strings.nights[night - 1].intro), ...(quota > 0 ? [h('p', {}, fill(night === NIGHTS ? hud.goalLast : hud.goal, { quota }))] : []),
      ...(night === 1 ? [h('dl', {}, ...keys.flatMap(([key, use]) => [h('dt', {}, key), h('dd', {}, use)]))] : []))
    this.flash(this.card, night === 1 ? 8 : 5)
  }

  dismiss() {
    if (!this.reading) return false
    this.reading = false
    this.paper.classList.remove('on')
    return true
  }

  hear(event: GameEvent, self: string, snapshot: Snapshot) {
    if (event.type === 'pickup' && event.kind === 'note' && event.player === self) return this.showNote(event.note)
    const message = messageFor(event, { self, snapshot })
    if (!message || (message.isCaption && !this.settings.captions)) return
    const element = message.isCaption ? this.caption : this.toast
    text(element, message.text)
    this.flash(element, message.seconds)
  }

  update(dt: number, state: HudState) {
    const { snapshot, self, relay, attacked } = state
    const { bindings } = this.settings
    text(this.key, nameKey(bindings.use))
    text(this.radioKey, nameKey(bindings.relay))
    this.root.classList.toggle('attacked', attacked)
    this.root.classList.toggle('hiding', self.status === 'hidden')
    this.root.classList.toggle('reeking', self.stench > 0)
    this.root.style.setProperty('--stench', self.stench.toFixed(2))
    this.root.classList.toggle('down', self.status === 'downed')
    this.root.classList.toggle('wounded', self.wounded)
    this.root.classList.toggle('drugged', self.drugged)
    this.radio.classList.toggle('on', relay)
    this.plan.update(dt, { ...state, sites: snapshot.objective?.sites ?? [] })
    text(this.clock, formatClock(snapshot))
    text(this.quota, describeQuota(snapshot))
    text(this.view, describeCondition(state, nameKey(bindings.help)))
    text(this.trace, snapshot.universe.planets.some(({ name, solved }) => name === 'earth' && solved >= QUESTIONS_PER_PLANET) ? describeTrace(snapshot, self) : '')
    this.question.show(state.target?.kind === 'station' ? state.target.planet : null)
    this.updateBars(state, dt)
    this.updateBag(self.bag)
    this.updatePrompt(state)
    this.updateTask(state)
    this.updateCrew(snapshot, self.id)
    for (const [element, left] of this.timers) {
      if (left > dt) this.timers.set(element, left - dt)
      else this.flash(element, 0)
    }
  }

  private updateBars({ self, stamina }: HudState, dt: number) {
    scaleTo(this.battery, self.battery)
    this.battery.parentElement!.classList.toggle('empty', self.battery < LOW_BATTERY)
    scaleTo(this.lungs, stamina)
    this.lungsBox.classList.toggle('on', stamina < 0.98)
    this.progress.classList.toggle('on', self.hold !== null)
    scaleTo(this.bar, this.meter.update(self.hold, dt))
  }

  private updatePrompt({ self, target, digits }: HudState) {
    const isHidden = self.status === 'hidden'
    const isTyping = target?.kind === 'keypad'
    const label = isHidden ? prompts.lockerLeave : target ? describeTarget(target, self.bag) : ''
    this.prompt.classList.toggle('on', Boolean(label) && !self.hold)
    this.key.hidden = !isHidden && (!target || !canUse(target))
    text(this.label, isTyping ? `${label}  ${digits.padEnd(CODE_DIGITS, '_')}` : label)
    this.dot.classList.toggle('near', target !== null)
  }

  private updateTask({ snapshot, self, guide, turn }: HudState) {
    const task = describeTask(snapshot, self.id, guide)
    this.task.classList.toggle('on', task !== null)
    text(this.taskTitle, task?.title ?? '')
    text(this.taskText, fill(task?.text ?? '', { key: nameKey(this.settings.bindings.use) }))
    text(this.taskTime, task?.status ?? '')
    this.way.hidden = guide === null || guide.kind === 'trapped'
    if (!guide) return
    text(this.wayText, describeWay(guide, self.floor, snapshot.objective))
    this.way.classList.toggle('goal', guide.kind === 'objective')
    this.arrow.style.rotate = `${turn.toFixed(2)}rad`
  }

  private updateBag(bag: ItemKind[]) {
    const key = bag.join()
    if (key === this.bagKey) return
    this.bagKey = key
    this.bag.setAttribute('aria-label', fill(hud.bag, { count: bag.length, size: BAG_SIZE }))
    this.slots.forEach((slot, index) => {
      slot.replaceChildren(...(bag[index] ? [svg('0 0 24 24', shapes[bag[index]])] : []))
      slot.classList.toggle('last', bag[index] === 'last')
    })
  }

  private updateCrew({ players }: Snapshot, self: string) {
    const others = players.filter(({ id, status }) => id !== self && status !== 'left')
    const key = others.map(({ id, status }) => id + status).join()
    if (key === this.crewKey) return
    this.crewKey = key
    this.crew.replaceChildren(...others.map((mate) => h('li', { class: mate.status }, describeMate(mate))))
  }

  private showNote(index: number) {
    const note = strings.notes[index - 1]
    if (!note) return
    this.paper.className = `note ${note.hand ? 'hand' : 'typed'}`
    this.paper.replaceChildren(h('h1', {}, note.from), h('p', {}, note.text))
    void this.paper.offsetWidth
    this.paper.classList.add('on')
    this.reading = true
  }

  private flash(element: HTMLElement, seconds: number) {
    element.classList.toggle('on', seconds > 0)
    if (seconds > 0) this.timers.set(element, seconds)
    else this.timers.delete(element)
  }
}
