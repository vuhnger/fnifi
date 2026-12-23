import { robotLines } from '../../shared/oddities.ts'
import { NIGHTS, clockHours, type ItemKind } from '../../shared/rules.ts'
import type { GameEvent, PlayerView, Snapshot } from '../../shared/state.ts'
import type { Settings } from '../game/settings.ts'
import type { Target } from '../game/targets.ts'
import { h, svg, text } from './dom.ts'
import { objectiveBrief, objectiveText, siteText, waitingText } from './objectives.ts'
import { captions, kindName, nightLine, notes } from './strings.ts'

export type HudState = { snapshot: Snapshot; self: PlayerView; target: Target | null; digits: string; relay: boolean; stamina: number; attacked: boolean; spectating: string | null }

const shapes: Record<ItemKind, string> = {
  bottle: 'M10 2h4v5c0 2 3 3 3 7v7a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-7c0-4 3-5 3-7z',
  can: 'M8 5l1-2h6l1 2v15l-1 2H9l-1-2zM8 5h8M8 20h8',
  large: 'M10 1h4v4c0 2 4 3 4 7v9a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-9c0-4 4-5 4-7zM6 13h12M6 17h12',
  last: 'M10 2h4v5c0 2 3 3 3 7v7a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1v-7c0-4 3-5 3-7zM7 14h10',
  battery: 'M9 4h6v2h2v16H7V6h2z',
  note: 'M6 3h9l3 3v15H6zM9 10h6M9 14h6',
}

const holdPrompt = (rest: string) => ['Hold', rest] as const
const press = (rest: string) => ['', rest] as const

function describe(target: Target, bag: number): readonly [string, string] {
  switch (target.kind) {
    case 'item': return target.item.kind === 'note' ? press('Les lappen') : target.item.kind === 'battery' ? press('Ta batteriet') : press(`Ta ${kindName[target.item.kind]}`)
    case 'door': return target.locked ? press('Døra er låst') : press(target.open ? 'Lukk døra' : 'Åpne døra')
    case 'locker': return press('Gjem deg i skapet')
    case 'machine': return target.ready === 'feed' ? holdPrompt(`Pant ${bag} stykker`) : press(target.ready === 'dark' ? 'Automaten har ikke strøm' : 'Automaten venter på pant')
    case 'breaker': return holdPrompt('Slå på strømmen')
    case 'revive': return holdPrompt(`Hjelp ${target.name} opp`)
    case 'exit': return press(target.open ? 'Gå hjem' : 'Utgangen er låst')
    case 'nest': return press('Sett fra deg flaska')
    case 'site': return target.usable ? holdPrompt(siteText[target.site.kind].prompt) : press((target.site.state === 'waiting' && waitingText[target.site.kind]) || siteText[target.site.kind].busy)
    case 'keypad': return press(siteText.keypad.prompt)
  }
}

const inert = (target: Target) =>
  (target.kind === 'door' && target.locked) || (target.kind === 'machine' && target.ready !== 'feed') || (target.kind === 'exit' && !target.open) || (target.kind === 'site' && !target.usable) || target.kind === 'keypad'

export class Hud {
  readonly root: HTMLElement
  onDigit: (digit: string) => void = () => undefined
  onRelay: () => void = () => undefined
  private readonly settings: Settings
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
    this.slots = Array.from({ length: 6 }, () => h('span'))
    this.bag.append(...this.slots)
    this.prompt = h('div', { class: 'prompt' }, touch ? null : this.key, this.label)
    this.progress = h('div', { class: 'progress' }, this.bar)
    this.lungsBox = h('div', { class: 'lungs' }, this.lungs)
    this.task = h('div', { class: 'task' }, this.taskTitle, this.taskText, this.taskTime)
    this.pad = h('div', { class: 'pad' }, ...'123456789 0'.split('').map((digit) => (digit === ' ' ? h('span') : h('button', { type: 'button', click: () => this.onDigit(digit) }, digit))))
    this.radio = h('button', { type: 'button', class: 'radio', tabindex: '-1', click: () => this.onRelay() }, touch ? null : h('kbd', {}, 'R'), h('span', {}, 'Si koden på radioen'))
    this.root = h('div', { class: 'hud' },
      h('div', { class: 'top' }, h('div', {}, this.clock, this.quota), this.task, this.crew),
      this.dot, this.prompt, this.progress, this.radio, this.pad, this.caption, this.toast, this.view,
      h('div', { class: 'low' }, this.bag, h('div', { class: 'cell', role: 'img', 'aria-label': 'Batteri' }, this.battery), this.lungsBox),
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

  night(night: number) {
    this.card.replaceChildren(h('h1', {}, `Natt ${night}`), h('p', {}, nightLine[night - 1]))
    this.flash(this.card, 4.2)
  }

  dismiss() {
    if (!this.reading) return false
    this.reading = false
    this.paper.classList.remove('on')
    return true
  }

  hear(event: GameEvent, self: string, snapshot: Snapshot) {
    const name = (id: string) => snapshot.players.find((player) => player.id === id)?.name ?? 'Noen'
    if (event.type === 'voice' && this.settings.captions) {
      const lines = captions[event.line]
      this.say(this.caption, lines[Math.floor(Math.random() * lines.length)], 3)
    } else if (event.type === 'pickup' && event.kind === 'note' && event.player === self) this.read(event.note)
    else if (event.type === 'pickup' && event.kind === 'last' && event.player === self) this.say(this.toast, 'Den er varm. Han vil ha den tilbake. Automaten også.', 7)
    else if (event.type === 'full' && event.player === self) this.say(this.toast, 'Posen er full. Pant den i kantina.', 3)
    else if (event.type === 'arrival') this.say(this.toast, 'Noen låste seg inn.', 4)
    else if (event.type === 'quota') this.say(this.toast, snapshot.night === NIGHTS ? 'Automaten skranglet. Den ga noe tilbake.' : 'Nok pant. Kom deg ut hovedinngangen.', 6)
    else if (event.type === 'returned') this.say(this.toast, 'Automaten ga tilbake en flaske.', 6)
    else if (event.type === 'power') this.say(this.toast, event.on ? 'Strømmen er tilbake.' : 'Strømmen gikk. Sikringsskapet er ved garderoben.', 5)
    else if (event.type === 'escaped' && snapshot.players.length > 1) this.say(this.toast, 'Han mistet sporet.', 3)
    else if (event.type === 'caught' && event.player !== self) this.say(this.toast, event.fatal ? `${name(event.player)} er borte.` : `${name(event.player)} ligger nede.`, 5)
    else if (event.type === 'revived' && event.player === self && snapshot.mercy) this.say(this.toast, 'Han lot deg gå. Det gjør han bare én gang.', 6)
    else if (event.type === 'radio') this.say(this.toast, `${name(event.player)} på radioen: ${[...event.digits].join(' ')}`, 7)
    else if (event.type === 'oddity' && event.cue === 'robot-speak' && event.line !== undefined && this.settings.captions) this.say(this.caption, `«${robotLines[event.line]}»`, 3.4)
    else if (event.type === 'left') this.say(this.toast, `${name(event.player)} forlot bygget.`, 4)
    else if (event.type === 'objective' && event.state !== 'started') this.say(this.toast, objectiveText[event.kind][event.state], 6)
  }

  update(dt: number, { snapshot, self, target, digits, relay, stamina, attacked, spectating }: HudState) {
    this.root.classList.toggle('attacked', attacked)
    this.root.classList.toggle('hiding', self.status === 'hidden')
    this.root.classList.toggle('down', self.status === 'downed')
    text(this.clock, `0${Math.min(6, Math.floor(clockHours(snapshot.elapsed)))}:${String(Math.floor((clockHours(snapshot.elapsed) % 1) * 6) * 10).padStart(2, '0')}`)
    text(this.quota, snapshot.exitOpen ? 'Utgangen er åpen' : `${snapshot.deposited} av ${snapshot.quota} pantet`)
    this.pack(self.bag)
    this.battery.style.transform = `scaleX(${self.battery.toFixed(2)})`
    this.battery.parentElement!.classList.toggle('empty', self.battery < 0.15)
    this.lungs.style.transform = `scaleX(${stamina.toFixed(2)})`
    this.lungsBox.classList.toggle('on', stamina < 0.98)

    const hidden = self.status === 'hidden'
    const [verb, label] = hidden ? ['', 'Gå ut av skapet'] : target ? describe(target, self.bag.filter((kind) => kind !== 'battery' && kind !== 'note').length) : ['', '']
    const typing = target?.kind === 'keypad'
    this.prompt.classList.toggle('on', Boolean(label) && !self.hold)
    this.key.hidden = !hidden && (!target || inert(target))
    text(this.label, typing ? `${label}  ${digits.padEnd(4, '_')}` : verb ? `${verb}: ${label}` : label)
    this.pad.classList.toggle('on', typing)
    this.dot.classList.toggle('near', target !== null)
    this.progress.classList.toggle('on', self.hold !== null)
    if (self.hold) this.bar.style.transform = `scaleX(${Math.min(1, self.hold.progress).toFixed(3)})`

    this.radio.classList.toggle('on', relay)

    const { objective } = snapshot
    this.task.classList.toggle('on', objective !== null)
    if (objective) {
      text(this.taskTitle, objectiveText[objective.kind].title)
      text(this.taskText, objectiveBrief(objective, snapshot.players, self.id))
      text(this.taskTime, `${Math.ceil(objective.left)} s`)
    }
    this.gather(snapshot, self.id)
    text(this.view, self.status === 'downed' ? `${snapshot.mercy ? 'Du reiser deg om' : 'Du ligger nede.'} ${Math.ceil(self.bleed)} s` : spectating && spectating !== self.name ? `Du ser gjennom ${spectating}` : self.status === 'dead' ? 'Du er borte' : '')
    for (const [element, left] of this.timers) {
      if (left > dt) this.timers.set(element, left - dt)
      else this.flash(element, 0)
    }
  }

  private pack(bag: ItemKind[]) {
    const key = bag.join()
    if (key === this.bagKey) return
    this.bagKey = key
    this.bag.setAttribute('aria-label', `Pose, ${bag.length} av ${this.slots.length}`)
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
    this.crew.replaceChildren(...others.map(({ name, status }) => h('li', { class: status }, status === 'downed' ? `${name} trenger hjelp` : status === 'dead' ? `${name} er borte` : name)))
  }

  private read(index: number) {
    const note = notes[index - 1]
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
