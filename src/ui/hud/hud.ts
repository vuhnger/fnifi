import { CODE_DIGITS } from '../../../shared/objectives/code.ts'
import { CONCUSSED_SECONDS, DAWN_HOUR, clockHours, LOW_BATTERY } from '../../../shared/game/rules.ts'
import { hasSecondChances, isBottleNight, nightOn } from '../../../shared/game/nights.ts'
import { type GameEvent, type PlayerView, type Snapshot, canDrink } from '../../../shared/game/state.ts'
import { QUESTIONS_PER_PLANET } from '../../../shared/objectives/voyage.ts'
import { roomById } from '../../../shared/map/building.ts'
import { isInPond } from '../../../shared/map/pond.ts'
import type { Body, World } from '../../../shared/map/world.ts'
import type { Guide, Rescue } from '../../game/player/guide.ts'
import type { EmoteWheel } from '../../game/player/emoteWheel.ts'
import { nameKey } from '../../game/player/bindings.ts'
import type { Settings } from '../../game/session/settings.ts'
import type { Target } from '../../game/player/targets.ts'
import type { Pin } from '../../game/player/marks.ts'
import type { Tool } from '../../game/player/tools.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h, restart, text } from '../dom.ts'
import { Crew } from './crew.ts'
import { EmotePicker } from './emotePicker.ts'
import { FloorPlan } from './floorPlan.ts'
import { HoldMeter } from './holdMeter.ts'
import { LookoutPlan } from './lookoutPlan.ts'
import { MarkPins } from './markPins.ts'
import { listFirstKeys } from '../keys.ts'
import { describeDepth } from './descent.ts'
import { describeFootage, describeTrance } from './lecture.ts'
import { getMessage } from './messages.ts'
import { canUse, describeTarget } from './prompts.ts'
import { BottleCount } from './bottleCount.ts'
import { DeliveryList } from './deliveries.ts'
import { describeTask } from './task.ts'
import { TaskCard } from './taskCard.ts'
import { Plotter } from './plotter.ts'
import { Print } from './print.ts'
import { hudScale } from './scale.ts'
import { Toolbar } from './toolbar.ts'
import { BoardPanel, SheetPanel, findQuestion } from './sheet.ts'
import { Shop } from './shop.ts'
import { QuestionPanel, describeTrace } from './universe.ts'

export type HudState = { world: World; snapshot: Snapshot; self: PlayerView; target: Target | null; guide: Guide | null; body: Body; yaw: number; turn: number; rescue: Rescue | null; rescueTurn: number; digits: string; tool: Tool; emotes: EmoteWheel; relay: boolean; stamina: number; attacked: boolean; spectating: string | null; watched: string; aim: Body; pins: readonly Pin[]; isReconnecting: boolean }
type Condition = Pick<HudState, 'spectating' | 'isReconnecting'> & { snapshot: Pick<Snapshot, 'night' | 'players'>; self: Pick<PlayerView, 'id' | 'status' | 'bleed' | 'recovering' | 'bag'> }

const { hud, prompts } = strings
const WAKING_SECONDS = 3
const LOW_AIR = 0.3

function formatClock({ night, elapsed }: Snapshot) {
  const hours = isBottleNight(night) ? clockHours(elapsed) % 24 : DAWN_HOUR
  const minutes = Math.floor((hours % 1) * 6) * 10
  return `${String(Math.floor(hours)).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

const findHelper = (players: readonly PlayerView[], fallen: string) => players.find(({ hold }) => hold?.kind === 'revive' && hold.subject === fallen)

function describeDowned(self: Condition['self'], helpKey: string, drinkKey: string) {
  const { bleed, recovering } = self
  if (canDrink(self)) return fill(hud.downedDrink, { seconds: Math.ceil(bleed), key: drinkKey })
  return fill(recovering ? hud.gettingUp : hud.downed, { seconds: Math.ceil(bleed), key: helpKey })
}

function spectatingOn(night: number) {
  if (isBottleNight(night)) return hud.spectating
  if (nightOn(night).kind === 'pond') return hud.spectatingPond
  return hasSecondChances(night) ? hud.spectatingStage : hud.spectatingLast
}

export function describeCondition({ snapshot, self, spectating, isReconnecting }: Condition, helpKey: string, drinkKey: string) {
  const { status, bleed } = self
  if (isReconnecting) return hud.reconnecting
  const helper = findHelper(snapshot.players, self.id)
  if (helper) return fill(hud.helped, { name: helper.name })
  if (status === 'downed') return describeDowned(self, helpKey, drinkKey)
  if (status === 'waiting') return spectating ? fill(hud.waitingWith, { name: spectating }) : hud.waiting
  if (status === 'left') return spectating ? fill(hud.outWith, { name: spectating }) : hud.out
  if (spectating) return fill(spectatingOn(snapshot.night), { name: spectating, seconds: Math.ceil(bleed) })
  return status === 'dead' ? hud.gone : ''
}

const scaleBar = (bar: HTMLElement, share: number) => (bar.style.transform = `scaleX(${share.toFixed(3)})`)

export class Hud {
  readonly root: HTMLElement
  private readonly settings: Settings
  private readonly toolbar = new Toolbar()
  private readonly emotes = new EmotePicker()
  readonly print = new Print()
  private readonly trance = h('div', { class: 'trance' })
  private readonly footage = h('p', { class: 'footage' })
  private readonly lids = h('div', { class: 'lids' })
  private readonly bottles = new BottleCount()
  private readonly deliveries = new DeliveryList()
  private readonly clock = h('p', { class: 'clock' })
  private readonly trace = h('p')
  private readonly depth = h('p')
  private readonly question = new QuestionPanel()
  private readonly sheet = new SheetPanel()
  private readonly board = new BoardPanel()
  private readonly shop = new Shop()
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
  private readonly task = new TaskCard()
  private readonly plan = new FloorPlan()
  private readonly plotter = new Plotter()
  private readonly crew = new Crew()
  private readonly lookout = new LookoutPlan()
  private readonly pins = new MarkPins()
  private readonly card = h('div', { class: 'night' })
  private readonly paper = h('article', { class: 'note' })
  private readonly radio: HTMLElement
  private readonly radioKey = h('kbd')
  private readonly view = h('p', { class: 'spectating' })
  private readonly timers = new Map<HTMLElement, number>()
  private reading = false

  constructor(settings: Settings) {
    this.settings = settings
    this.prompt = h('div', { class: 'prompt' }, this.key, this.label)
    this.progress = h('div', { class: 'progress' }, this.bar)
    this.lungsBox = h('div', { class: 'lungs' }, this.lungs)
    this.radio = h('p', { class: 'radio' }, this.radioKey, h('span', {}, strings.controls.actions.relay))
    this.root = h('div', { class: 'hud' },
      h('div', { class: 'top' }, h('div', {}, this.clock, this.bottles.root, this.deliveries.root, this.trace, this.depth), h('div', {}, this.task.root, this.toast), this.crew.root),
      this.pins.root, this.trance, this.footage, this.dot, this.prompt, this.progress, this.radio, this.emotes.root, this.sheet.root,
      h('div', { class: 'bottom' },
        h('div', { class: 'low' }, h('div', { class: 'cell', role: 'img', 'aria-label': hud.battery }, this.battery), this.lungsBox),
        h('div', { class: 'centre' }, this.caption, this.question.root, this.board.root, this.shop.root, this.plotter.root, this.view, this.lookout.root, this.toolbar.root),
        h('div', { class: 'corner' }, this.print.root, this.plan.root)),
      this.lids,
      this.card, this.paper)
    this.show(false)
    this.fit()
    addEventListener('resize', () => this.fit())
  }

  fit() {
    this.root.style.setProperty('--scale', hudScale(innerWidth, innerHeight, this.settings.hudSize).toFixed(3))
  }

  pause(on: boolean) {
    this.show(!on)
    this.root.classList.toggle('paused', on)
  }

  show(on: boolean) {
    this.root.hidden = !on
    this.root.classList.remove('paused')
    if (on) return
    for (const element of [this.caption, this.toast, this.card]) this.flash(element, 0)
    this.dismiss()
  }

  night({ night, quota, stash, condition, players }: Snapshot) {
    const keys = listFirstKeys(this.settings.bindings, players.length)
    this.card.replaceChildren(
      h('h1', {}, fill(hud.night, { night })), h('p', {}, strings.nights[night - 1].intro), ...(quota > 0 ? [h('p', {}, fill(nightOn(night).kind === 'pantemannen' ? hud.goalLast : hud.goal, { quota }))] : []),
      ...(stash ? [h('p', {}, hud.stash[stash])] : []),
      ...(condition ? [h('p', {}, hud.condition[condition])] : []),
      ...(night === 1 ? [h('dl', {}, ...keys.flatMap(([key, use]) => [h('dt', {}, key), h('dd', {}, use)]))] : []))
    this.flash(this.card, night === 1 ? 8 : stash || condition ? 7 : 5)
  }

  dismiss() {
    if (!this.reading) return false
    this.reading = false
    this.paper.classList.remove('on')
    return true
  }

  hear(event: GameEvent, self: string, snapshot: Snapshot) {
    if (event.type === 'pickup' && event.kind === 'note' && event.player === self) return this.showNote(event.note)
    const message = getMessage(event, { self, snapshot })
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
    this.root.classList.toggle('down', self.status === 'downed' && state.spectating === null)
    this.root.classList.toggle('watching', snapshot.lookout !== null)
    this.root.classList.toggle('wounded', self.wounded)
    this.root.classList.toggle('drugged', self.drugged)
    this.root.classList.toggle('out', self.taken === 'out')
    this.root.classList.toggle('waking', self.concussed > CONCUSSED_SECONDS - WAKING_SECONDS)
    this.root.classList.toggle('seated', self.seat !== null)
    this.root.classList.toggle('entranced', self.taken === 'possessed')
    this.root.classList.toggle('calm', this.settings.calm)
    this.updateFootage(snapshot)
    this.radio.classList.toggle('on', relay)
    this.plan.update(dt, { ...state, night: snapshot.night, sites: snapshot.objective?.sites ?? [] })
    text(this.clock, formatClock(snapshot))
    this.bottles.update(snapshot)
    this.deliveries.update(snapshot, self)
    text(this.view, self.taken === 'possessed' ? describeTrance(snapshot.possession, nameKey(bindings.use)) : describeCondition(state, nameKey(bindings.help), nameKey(bindings.throw)))
    text(this.trace, snapshot.universe.planets.some(({ name, solved }) => name === 'earth' && solved >= QUESTIONS_PER_PLANET) ? describeTrace(snapshot, self) : '')
    text(this.depth, describeDepth(snapshot.descent, self, state.target))
    this.plotter.update(dt, state)
    this.shop.update(state.target?.kind === 'vending', snapshot, self)
    this.question.show(state.target?.kind === 'station' ? state.target.planet : null)
    this.sheet.show(snapshot.objective?.assignment ?? null, snapshot.players)
    this.board.show(findQuestion(snapshot.objective, self.id))
    this.updateBars(state, dt)
    this.toolbar.update(self, state.tool, nameKey(bindings.throw))
    this.toolbar.root.hidden = state.spectating !== null
    this.updatePrompt(state)
    this.emotes.update(state.emotes)
    this.task.update(describeTask(snapshot, self.id, state.guide), state, nameKey(bindings.use))
    this.crew.update(state)
    this.lookout.update(dt, state, bindings)
    this.pins.update(state.pins, snapshot.players, state.body)
    for (const [element, left] of this.timers) {
      if (left > dt) this.timers.set(element, left - dt)
      else this.flash(element, 0)
    }
  }

  private updateFootage(snapshot: Snapshot) {
    const lecture = snapshot.objective?.lecture
    const isFilmed = lecture?.stage === 'cut'
    this.root.classList.toggle('filmed', isFilmed)
    if (isFilmed) text(this.footage, describeFootage(roomById(lecture.floor, lecture.room).name, formatClock(snapshot), snapshot.time))
  }

  private updateBars({ self, stamina }: HudState, dt: number) {
    scaleBar(this.battery, self.battery)
    this.battery.parentElement!.classList.toggle('empty', self.battery < LOW_BATTERY)
    const isDiving = isInPond(self)
    scaleBar(this.lungs, isDiving ? self.air : stamina)
    this.lungsBox.classList.toggle('on', isDiving || stamina < 0.98)
    this.lungsBox.classList.toggle('air', isDiving)
    this.lungsBox.classList.toggle('empty', isDiving && self.air < LOW_AIR)
    this.progress.classList.toggle('on', self.hold !== null)
    this.progress.classList.toggle('shared', self.hold?.isShared ?? false)
    scaleBar(this.bar, this.meter.update(self.hold, dt))
  }

  private updatePrompt({ self, target, digits, isReconnecting }: HudState) {
    const isHidden = self.status === 'hidden'
    const isTyping = target?.kind === 'keypad'
    const label = isHidden ? prompts.lockerLeave : self.seat !== null ? prompts.seatLeave : target ? describeTarget(target, self) : ''
    this.prompt.classList.toggle('on', Boolean(label) && !self.hold && !isReconnecting)
    this.key.hidden = !isHidden && self.seat === null && (!target || !canUse(target))
    text(this.label, isTyping ? `${label}  ${digits.padEnd(CODE_DIGITS, '_')}` : label)
    this.dot.classList.toggle('near', target !== null)
  }

  private showNote(index: number) {
    const note = strings.notes[index - 1]
    if (!note) return
    this.paper.className = `note ${note.hand ? 'hand' : 'typed'}`
    this.paper.replaceChildren(h('h1', {}, note.from), h('p', {}, note.text))
    restart(this.paper, 'on')
    this.reading = true
  }

  blink() {
    restart(this.lids, 'on')
  }

  private flash(element: HTMLElement, seconds: number) {
    element.classList.toggle('on', seconds > 0)
    if (seconds > 0) this.timers.set(element, seconds)
    else this.timers.delete(element)
  }
}
