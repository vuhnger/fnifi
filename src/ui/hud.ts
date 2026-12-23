import { BAG_SIZE, NIGHTS, clockHours, isBottle, type ItemKind } from '../../shared/rules.ts'
import type { GameEvent, PlayerView, Snapshot } from '../../shared/state.ts'
import type { Guide } from '../game/guide.ts'
import type { Settings } from '../game/settings.ts'
import type { Target } from '../game/targets.ts'
import { fill, strings } from '../locales/strings.ts'
import { h, svg, text } from './dom.ts'
import { objectiveBrief, siteText } from './objectives.ts'

export type HudState = { snapshot: Snapshot; self: PlayerView; target: Target | null; guide: Guide | null; turn: number; digits: string; relay: boolean; stamina: number; attacked: boolean; spectating: string | null }

const shapes: Record<ItemKind, string> = {
  bottle: 'M10 2h4v5c0 2 3 3 3 7v7a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-7c0-4 3-5 3-7z',
  can: 'M8 5l1-2h6l1 2v15l-1 2H9l-1-2zM8 5h8M8 20h8',
  large: 'M10 1h4v4c0 2 4 3 4 7v9a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-9c0-4 4-5 4-7zM6 13h12M6 17h12',
  last: 'M10 2h4v5c0 2 3 3 3 7v7a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-7c0-4 3-5 3-7zM7 14h10',
  battery: 'M9 4h6v2h2v16H7V6h2z',
  note: 'M6 3h9l3 3v15H6zM9 10h6M9 14h6',
}

const { hud, prompts, toasts } = strings
const KEYS_SHOWN = 7

const holding = (action: string) => fill(hud.holding, { action })

function describe(target: Target, bag: number): string {
  switch (target.kind) {
    case 'item': return prompts.items[target.item.kind]
    case 'door': return target.locked ? prompts.doorLocked : target.open ? prompts.doorClose : prompts.doorOpen
    case 'locker': return prompts.lockerEnter
    case 'machine': return target.ready === 'feed' ? holding(fill(prompts.machineFeed, { count: bag })) : target.ready === 'dark' ? prompts.machineDark : prompts.machineIdle
    case 'breaker': return holding(prompts.breaker)
    case 'revive': return holding(fill(prompts.revive, { name: target.name }))
    case 'exit': return target.open ? prompts.exitOpen : prompts.exitLocked
    case 'nest': return prompts.nest
    case 'site': return target.usable ? holding(siteText[target.site.kind].prompt) : (target.site.state === 'waiting' && siteText[target.site.kind].waiting) || siteText[target.site.kind].busy
    case 'keypad': return siteText.keypad.prompt
  }
}

const inert = (target: Target) =>
  (target.kind === 'door' && target.locked) || (target.kind === 'machine' && target.ready !== 'feed') || (target.kind === 'exit' && !target.open) || (target.kind === 'site' && !target.usable) || target.kind === 'keypad'

export class Hud {
  readonly root: HTMLElement
  onDigit: (digit: string) => void = () => undefined
  onRelay: () => void = () => undefined
  private readonly settings: Settings
  private readonly touch: boolean
  private readonly bag = h('div', { class: 'bag', role: 'img' })
  private readonly slots: HTMLElement[]
  private readonly quota = h('p', { class: 'quota' })
  private readonly clock = h('p', { class: 'clock' })
  private readonly battery = h('i')
  private readonly lungs = h('i')
  private readonly lungsBox: HTMLElement
  private readonly key = h('kbd', {}, 'E')
  private readonly label = h('span')
  private readonly prompt: HTMLElement
  private readonly dot = h('div', { class: 'dot' })
  private readonly bar = h('i')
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
  private readonly crew = h('ul', { class: 'crew' })
  private readonly card = h('div', { class: 'night' })
  private readonly paper = h('article', { class: 'note' })
  private readonly pad: HTMLElement
  private readonly radio: HTMLElement
  private readonly view = h('p', { class: 'spectating' })
  private readonly timers = new Map<HTMLElement, number>()
  private bagKey = ''
  private crewKey = ''
  private reading = false

  constructor(settings: Settings, touch: boolean) {
    this.settings = settings
    this.touch = touch
    this.slots = Array.from({ length: BAG_SIZE }, () => h('span'))
    this.bag.append(...this.slots)
    this.prompt = h('div', { class: 'prompt' }, touch ? null : this.key, this.label)
    this.progress = h('div', { class: 'progress' }, this.bar)
    this.lungsBox = h('div', { class: 'lungs' }, this.lungs)
    this.way = h('p', { class: 'way' }, this.arrow, this.wayText)
    this.task = h('div', { class: 'task' }, this.taskTitle, this.taskText, this.taskTime, this.way)
    this.pad = h('div', { class: 'pad' }, ...'123456789 0'.split('').map((digit) => (digit === ' ' ? h('span') : h('button', { type: 'button', click: () => this.onDigit(digit) }, digit))))
    this.radio = h('button', { type: 'button', class: 'radio', tabindex: '-1', click: () => this.onRelay() }, touch ? null : h('kbd', {}, 'R'), h('span', {}, hud.relay))
    this.root = h('div', { class: 'hud' },
      h('div', { class: 'top' }, h('div', {}, this.clock, this.quota), this.task, this.crew),
      this.dot, this.prompt, this.progress, this.radio, this.pad, this.caption, this.toast, this.view,
      h('div', { class: 'low' }, this.bag, h('div', { class: 'cell', role: 'img', 'aria-label': hud.battery }, this.battery), this.lungsBox),
      this.card, this.paper)
    this.show(false)
  }

  show(on: boolean) {
    this.root.hidden = !on
    if (on) return
    for (const element of [this.caption, this.toast, this.card]) this.flash(element, 0)
    this.reading = false
    this.paper.classList.remove('on')
  }

  night({ night, quota }: Snapshot) {
    const keys = strings.controls[this.touch ? 'touch' : 'keys'].slice(0, KEYS_SHOWN)
    this.card.replaceChildren(
      h('h1', {}, fill(hud.night, { night })), h('p', {}, strings.nights[night - 1].intro), h('p', {}, fill(night === NIGHTS ? hud.goalLast : hud.goal, { quota })),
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
    const name = (id: string) => snapshot.players.find((player) => player.id === id)?.name ?? strings.room.someone
    if (event.type === 'voice' && this.settings.captions) {
      const lines = strings.captions[event.line]
      this.say(this.caption, lines[Math.floor(Math.random() * lines.length)], 3)
    } else if (event.type === 'pickup' && event.kind === 'note' && event.player === self) this.read(event.note)
    else if (event.type === 'pickup' && event.kind === 'last' && event.player === self) this.say(this.toast, toasts.last, 7)
    else if (event.type === 'full' && event.player === self) this.say(this.toast, toasts.full, 3)
    else if (event.type === 'arrival') this.say(this.toast, toasts.arrival, 4)
    else if (event.type === 'quota') this.say(this.toast, snapshot.night === NIGHTS ? toasts.quotaLast : toasts.quota, 6)
    else if (event.type === 'returned') this.say(this.toast, toasts.returned, 6)
    else if (event.type === 'power') this.say(this.toast, event.on ? toasts.powerOn : toasts.powerOff, 5)
    else if (event.type === 'escaped' && snapshot.players.length > 1) this.say(this.toast, toasts.escaped, 3)
    else if (event.type === 'caught' && event.player !== self) this.say(this.toast, fill(event.fatal ? toasts.fatal : toasts.downed, { name: name(event.player) }), 5)
    else if (event.type === 'revived' && event.player === self && snapshot.mercy) this.say(this.toast, toasts.mercy, 6)
    else if (event.type === 'radio') this.say(this.toast, fill(toasts.radio, { name: name(event.player), digits: [...event.digits].join(' ') }), 7)
    else if (event.type === 'oddity' && event.cue === 'robot-speak' && event.line !== undefined && this.settings.captions) this.say(this.caption, `“${strings.robot.lines[event.line]}”`, 3.4)
    else if (event.type === 'left') this.say(this.toast, fill(toasts.left, { name: name(event.player) }), 4)
    else if (event.type === 'objective' && event.state !== 'started') this.say(this.toast, strings.objectives[event.kind][event.state], 6)
  }

  update(dt: number, { snapshot, self, target, guide, turn, digits, relay, stamina, attacked, spectating }: HudState) {
    this.root.classList.toggle('attacked', attacked)
    this.root.classList.toggle('hiding', self.status === 'hidden')
    this.root.classList.toggle('down', self.status === 'downed')
    text(this.clock, `0${Math.min(6, Math.floor(clockHours(snapshot.elapsed)))}:${String(Math.floor((clockHours(snapshot.elapsed) % 1) * 6) * 10).padStart(2, '0')}`)
    text(this.quota, snapshot.exitOpen ? hud.exitOpen : fill(hud.quota, { count: snapshot.deposited, quota: snapshot.quota }))
    this.pack(self.bag)
    this.battery.style.transform = `scaleX(${self.battery.toFixed(2)})`
    this.battery.parentElement!.classList.toggle('empty', self.battery < 0.15)
    this.lungs.style.transform = `scaleX(${stamina.toFixed(2)})`
    this.lungsBox.classList.toggle('on', stamina < 0.98)

    const hidden = self.status === 'hidden'
    const label = hidden ? prompts.lockerLeave : target ? describe(target, self.bag.filter(isBottle).length) : ''
    const typing = target?.kind === 'keypad'
    this.prompt.classList.toggle('on', Boolean(label) && !self.hold)
    this.key.hidden = !hidden && (!target || inert(target))
    text(this.label, typing ? `${label}  ${digits.padEnd(4, '_')}` : label)
    this.pad.classList.toggle('on', typing)
    this.dot.classList.toggle('near', target !== null)
    this.progress.classList.toggle('on', self.hold !== null)
    if (self.hold) this.bar.style.transform = `scaleX(${Math.min(1, self.hold.progress).toFixed(3)})`

    this.radio.classList.toggle('on', relay)

    this.direct(snapshot, self, guide, turn)
    this.gather(snapshot, self.id)
    text(this.view, self.status === 'downed' ? fill(snapshot.mercy ? hud.gettingUp : hud.downed, { seconds: Math.ceil(self.bleed) }) : spectating && spectating !== self.name ? fill(hud.spectating, { name: spectating }) : self.status === 'dead' ? hud.gone : '')
    for (const [element, left] of this.timers) {
      if (left > dt) this.timers.set(element, left - dt)
      else this.flash(element, 0)
    }
  }

  private direct({ objective, players }: Snapshot, self: PlayerView, guide: Guide | null, turn: number) {
    const goal = guide && guide.kind !== 'objective' ? strings.guide[guide.kind] : null
    this.task.classList.toggle('on', goal !== null || objective !== null)
    if (goal) {
      text(this.taskTitle, goal.title)
      text(this.taskText, goal.text)
    } else if (objective) {
      text(this.taskTitle, strings.objectives[objective.kind].title)
      text(this.taskText, objectiveBrief(objective, players, self.id))
    }
    text(this.taskTime, objective && !goal ? fill(hud.seconds, { seconds: Math.ceil(objective.left) }) : '')
    this.way.hidden = guide === null
    if (!guide) return
    const { way, above, below } = strings.guide
    text(this.wayText, fill(guide.floor === self.floor ? way : guide.floor > self.floor ? above : below, { room: guide.room, distance: Math.ceil(guide.distance) }))
    this.arrow.style.rotate = `${turn.toFixed(2)}rad`
  }

  private pack(bag: ItemKind[]) {
    const key = bag.join()
    if (key === this.bagKey) return
    this.bagKey = key
    this.bag.setAttribute('aria-label', fill(hud.bag, { count: bag.length, size: BAG_SIZE }))
    this.slots.forEach((slot, index) => {
      slot.replaceChildren(...(bag[index] ? [svg('0 0 24 24', shapes[bag[index]])] : []))
      slot.classList.toggle('last', bag[index] === 'last')
    })
  }

  private gather({ players }: Snapshot, self: string) {
    const others = players.filter(({ id, status }) => id !== self && status !== 'left')
    const key = others.map(({ id, status }) => id + status).join()
    if (key === this.crewKey) return
    this.crewKey = key
    this.crew.replaceChildren(...others.map(({ name, status }) => h('li', { class: status }, status === 'downed' ? fill(hud.needsHelp, { name }) : status === 'dead' ? fill(hud.isGone, { name }) : name)))
  }

  private read(index: number) {
    const note = strings.notes[index - 1]
    if (!note) return
    this.paper.className = `note ${note.hand ? 'hand' : 'typed'}`
    this.paper.replaceChildren(h('h1', {}, note.from), h('p', {}, note.text))
    void this.paper.offsetWidth
    this.paper.classList.add('on')
    this.reading = true
  }

  private say(element: HTMLElement, line: string, seconds: number) {
    text(element, line)
    this.flash(element, seconds)
  }

  private flash(element: HTMLElement, seconds: number) {
    element.classList.toggle('on', seconds > 0)
    if (seconds > 0) this.timers.set(element, seconds)
    else this.timers.delete(element)
  }
}
