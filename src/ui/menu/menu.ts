import { CODE_LENGTH, NAME_LENGTH } from '../../../shared/game/protocol.ts'
import { type Look, lookParts, withNext } from '../../../shared/player/look.ts'
import { MAX_PLAYERS, lastKnownNight } from '../../../shared/game/rules.ts'
import type { PlayerView, Snapshot } from '../../../shared/game/state.ts'
import { frameLimits } from '../../game/cadence.ts'
import type { Curtain } from '../../game/game.ts'
import { type KeyAction, type Bindings, actions as keyActions, defaultBindings, isBindable, readKey, rebind } from '../../game/player/bindings.ts'
import { type Settings, saveSettings } from '../../game/session/settings.ts'
import type { Framing } from '../../render/player/portrait.ts'
import { detectCard, qualityNames } from '../../render/engine/quality.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h } from '../dom.ts'
import { cleanCode, copyInvite, inviteAddress, readInvite } from './invite.ts'
import { describeKey } from '../keys.ts'

const { controls, look: looks, menu, options, paused, result, room } = strings

export type MenuActions = {
  solo(night: number): void
  create(): Promise<string | null>
  join(code: string): Promise<string | null>
  proceed(): void
  resume(): void
  quit(): void
  dress(look: Look): void
  portray(canvas: HTMLCanvasElement, look: Look, framing: Framing): void
  apply(settings: Settings): void
  countFrames(): number
}

type Seat = { id: string; code: string | null; notes: number[] }
type Part = Node | string | null | false

const row = (label: string, act: () => void, value = '') => h('button', { type: 'button', class: 'row', click: act }, h('span', {}, label), value && h('span', {}, value))
function escapeRow(label: string, act: () => void) {
  const button = row(label, act)
  button.dataset.escape = ''
  return button
}

const line = (label: string, value: string) => h('div', { class: 'line' }, h('dt', {}, label), h('dd', {}, value))
const verdict = (text: string) => h('h1', { tabindex: -1 }, text)
const pick = (lines: string[]) => lines[Math.floor(Math.random() * lines.length)]

const warnAboutCard = () => !detectCard() && h('p', { class: 'stamp', role: 'alert' }, menu.software)

export class Menu {
  readonly root = h('main', { class: 'menu' })
  private readonly settings: Settings
  private readonly actions: MenuActions
  private readonly paper = h('section', { class: 'receipt' })
  private seatKey = ''
  private passOn: ((snapshot: Snapshot) => void) | null = null
  private onKey: ((key: string) => void) | null = null
  private readonly faces = new Map<string, HTMLCanvasElement>()

  constructor(settings: Settings, actions: MenuActions) {
    this.settings = settings
    this.actions = actions
    this.root.append(this.paper)
    addEventListener('keydown', this.press)
  }

  hide() {
    this.root.hidden = true
    this.root.dataset.screen = this.seatKey = ''
    this.faces.clear()
    this.passOn = null
  }

  loading(share: number) {
    if (!this.paper.classList.contains('loading')) {
      this.print('loading', h('h1', {}, strings.title), h('p', { class: 'load', role: 'status' }, h('span', {}, menu.loading), h('output', {})))
    }
    this.paper.querySelector('output')!.textContent = `${Math.round(share * 100)} %`
  }

  broken(message: string) {
    this.print('failed', h('h1', {}, menu.closed), h('p', {}, message), row(menu.reload, () => location.reload()))
  }

  phone() {
    const link = { title: strings.title, url: inviteAddress(location.origin, readInvite(location.search)) }
    this.print('phone', h('h1', {}, strings.title), h('p', {}, menu.computer), h('p', { class: 'address' }, location.host),
      'share' in navigator && row(menu.share, () => void navigator.share(link).catch(() => undefined)))
  }

  home(message = '') {
    const { night } = this.settings
    this.print('home',
      h('h1', {}, strings.title),
      message && h('p', { class: 'stamp', role: 'alert' }, message),
      warnAboutCard(),
      h('nav', {},
        night > 1 && row(menu.continue, () => this.actions.solo(night), fill(menu.night, { night })),
        row(night > 1 ? menu.restart : menu.solo, () => this.actions.solo(1)),
        row(menu.together, () => this.together(), fill(menu.upTo, { players: MAX_PLAYERS })),
        row(looks.title, () => this.look(() => this.home())),
        row(menu.controls, () => this.controls(() => this.home())),
        row(menu.options, () => this.options(() => this.home())),
        row(menu.credits, () => this.credits())),
      h('p', { class: 'warning' }, menu.warning))
  }

  curtain(curtain: Curtain, snapshot: Snapshot | null, seat: Seat | null) {
    if (curtain === 'playing') return this.hide()
    if (!snapshot || !seat) return this.home()
    if (curtain === 'lobby') return this.lobby(snapshot, seat)
    if (curtain === 'paused') return this.paused(seat)
    if (curtain === 'won') return this.won(snapshot, seat)
    if (curtain === 'lost') return this.lost(snapshot, seat)
    if (curtain === 'ending') this.ending(snapshot, seat)
  }

  refresh(snapshot: Snapshot, seat: Seat) {
    if (snapshot.phase === 'lobby') this.lobby(snapshot, seat)
    else this.passOn?.(snapshot)
  }

  private readonly press = (event: KeyboardEvent) => {
    if (this.root.hidden || this.paper.inert || event.repeat) return
    const isEscape = event.key === 'Escape'
    if (!isEscape && !this.onKey) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (this.onKey) this.onKey(readKey(event))
    else this.paper.querySelector<HTMLElement>('[data-escape]')?.click()
  }

  private print(name: string, ...parts: Part[]) {
    this.onKey = null
    const isNew = this.root.dataset.screen !== name
    const focusable = 'input, button, [tabindex]'
    const chosen = isNew ? 0 : Math.max(0, [...this.paper.querySelectorAll(focusable)].indexOf(document.activeElement!))
    this.root.hidden = false
    this.root.dataset.screen = name
    this.root.replaceChildren(this.paper)
    this.paper.className = `receipt ${name}`
    this.paper.replaceChildren(...parts.filter((part): part is Node | string => Boolean(part)))
    const fields = this.paper.querySelectorAll<HTMLElement>(focusable)
    ;(fields[chosen] ?? fields[0])?.focus({ preventScroll: true })
    if (!isNew) return
    this.paper.scrollTop = 0
    this.paper.style.animation = 'none'
    void this.paper.offsetWidth
    this.paper.style.animation = ''
  }

  invited(code: string, message = '') {
    const entry = this.entry(message)
    this.print('together', h('h1', {}, fill(room.invited, { code })), warnAboutCard(), entry.status,
      h('form', { submit: (event) => { event.preventDefault(); void entry.send(() => this.actions.join(code)) } },
        ...entry.name, h('button', { class: 'row' }, room.join)),
      escapeRow(menu.back, this.actions.quit))
  }

  private entry(message = '') {
    const status = h('p', { class: 'stamp', role: 'alert' }, message)
    const input = h('input', { id: 'name', maxlength: NAME_LENGTH, autocomplete: 'nickname', value: this.settings.name })
    const send = async (go: () => Promise<string | null>) => {
      const chosen = input.value.trim()
      if (!chosen) {
        status.textContent = room.nameMissing
        return input.focus()
      }
      this.settings.name = chosen
      saveSettings(this.settings)
      status.textContent = ''
      this.paper.inert = true
      const failure = await go()
      this.paper.inert = false
      if (failure) status.textContent = failure
    }
    return { status, send, name: [h('label', { for: 'name' }, room.name), input] }
  }

  private together() {
    const { status, send, name } = this.entry()
    const code = h('input', { id: 'code', maxlength: CODE_LENGTH, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' })
    code.addEventListener('input', () => {
      code.value = cleanCode(code.value)
    })
    const join = () => {
      if (code.value.length === CODE_LENGTH) return void send(() => this.actions.join(code.value))
      status.textContent = fill(room.codeLength, { length: CODE_LENGTH })
      code.focus()
    }
    const form = h('form', { submit: (event) => { event.preventDefault(); join() } },
      ...name,
      row(room.create, () => void send(this.actions.create)),
      h('label', { for: 'code' }, room.code), code,
      h('button', { class: 'row' }, room.join))
    this.print('together', h('h1', {}, menu.together), status, form, escapeRow(menu.back, () => this.home()))
  }

  private lobby(snapshot: Snapshot, seat: Seat) {
    if (this.root.dataset.screen === 'look') return
    const { players } = snapshot
    const key = JSON.stringify(players.map(({ id, name, host, status, look }) => [id, name, host, status, look]))
    if (key === this.seatKey) return
    this.seatKey = key
    const host = players.find((player) => player.host)
    this.print('lobby',
      h('h1', { class: 'code', 'aria-label': room.code }, seat.code ?? ''),
      h('p', {}, room.share),
      seat.code && this.copier(seat.code),
      h('ol', {}, ...players.map((player) => h('li', { class: player.id === seat.id ? 'self' : '' }, this.face(player), player.status === 'away' ? fill(strings.hud.isAway, { name: player.name }) : player.name))),
      host?.id === seat.id ? row(room.start, this.actions.proceed) : h('p', { role: 'status' }, fill(room.waiting, { name: host?.name ?? room.host })),
      row(looks.title, () => this.look(() => {
        this.root.dataset.screen = this.seatKey = ''
      })),
      row(room.leave, this.actions.quit))
  }

  private face({ id, look }: PlayerView) {
    const key = JSON.stringify([id, look])
    const known = this.faces.get(key)
    if (known) return known
    const canvas = h('canvas', { width: 96, height: 96, 'aria-hidden': 'true' })
    this.actions.portray(canvas, look, 'face')
    this.faces.set(key, canvas)
    return canvas
  }

  private look(back: () => void) {
    const { settings } = this
    const canvas = h('canvas', { class: 'figure', width: 600, height: 960, 'aria-hidden': 'true' })
    const choices = lookParts.map((part) => {
      const choice = row(looks.parts[part], () => {
        settings.look = withNext(settings.look, part)
        saveSettings(settings)
        this.actions.dress(settings.look)
        choice.lastChild!.textContent = looks.choices[part][settings.look[part]]
        this.actions.portray(canvas, settings.look, 'figure')
      }, looks.choices[part][settings.look[part]])
      return choice
    })
    this.print('look', h('h1', {}, looks.title), h('nav', {}, ...choices), escapeRow(menu.back, back))
    this.root.append(canvas)
    this.actions.portray(canvas, settings.look, 'figure')
  }

  private copier(code: string) {
    const button = row(room.copy, () => void copyInvite(code).then((isCopied) => {
      if (isCopied) button.textContent = room.copied
      else button.replaceWith(h('p', { class: 'address' }, inviteAddress(location.origin, code)))
    }))
    return button
  }

  private paused(seat: Seat) {
    const back = () => this.paused(seat)
    this.print('paused', h('h1', {}, paused.title),
      seat.code !== null && h('p', {}, paused.live),
      h('nav', {},
        escapeRow(paused.resume, this.actions.resume),
        seat.notes.length > 0 && row(paused.notes, () => this.found(seat.notes, back), String(seat.notes.length)),
        row(menu.controls, () => this.controls(back)),
        row(menu.options, () => this.options(back)),
        row(paused.quit, this.actions.quit)))
  }

  private won(snapshot: Snapshot, seat: Seat) {
    this.print('won', verdict(fill(result.won, { night: snapshot.night })),
      h('dl', {}, line(result.nightsLeft, String(lastKnownNight(snapshot.night) - snapshot.night)), line(result.returned, String(snapshot.deposited)), line(result.payout, fill(result.money, { money: snapshot.money }))),
      h('p', {}, strings.nights[snapshot.night - 1].won),
      this.onward(snapshot, seat, fill(result.next, { night: snapshot.night + 1 })), row(result.giveUp, this.actions.quit))
  }

  private lost(snapshot: Snapshot, seat: Seat) {
    this.print('lost', verdict(result[snapshot.loss ?? 'caught']),
      h('p', {}, snapshot.loss === 'fainted' ? result.faintedLine : pick(strings.caught)),
      h('dl', {}, line(result.night, fill(result.outOf, { count: snapshot.night, total: lastKnownNight(snapshot.night) })), ...(snapshot.quota > 0 ? [line(result.returned, fill(result.outOf, { count: snapshot.deposited, total: snapshot.quota }))] : [])),
      this.onward(snapshot, seat, result.retry), row(result.giveUp, this.actions.quit))
  }

  private ending(snapshot: Snapshot, seat: Seat) {
    const ending = strings.endings[snapshot.ending ?? 'heir']
    this.print(snapshot.ending === 'morning' ? 'ending' : 'ending false', verdict(ending.title), ...ending.lines.map((text) => h('p', {}, text)),
      h('dl', {}, line(result.payout, fill(result.money, { money: snapshot.money }))),
      seat.code !== null && this.onward(snapshot, seat, result.toRoom), row(result.toMenu, this.actions.quit))
  }

  private onward(snapshot: Snapshot, seat: Seat, label: string): HTMLElement {
    const host = snapshot.players.find((player) => player.host)
    const step = host?.id === seat.id ? row(label, this.actions.proceed) : h('p', { role: 'status' }, fill(room.waiting, { name: host?.name ?? room.host }))
    this.passOn = (later) => {
      if (!later.players.some(({ id, host: isHost }) => isHost && id === host?.id)) step.replaceWith(this.onward(later, seat, label))
    }
    return step
  }

  private found(found: number[], back: () => void) {
    const read = (index: number) => {
      const note = strings.notes[index - 1]
      this.print(note.hand ? 'reading hand' : 'reading', h('h1', {}, note.from), h('p', {}, note.text), escapeRow(menu.back, () => this.found(found, back)))
    }
    this.print('found', h('h1', {}, paused.notes), h('nav', {}, ...found.filter((index) => strings.notes[index - 1]).map((index) => row(strings.notes[index - 1].from, () => read(index)))), escapeRow(menu.back, back))
  }

  private controls(back: () => void, waiting: KeyAction | null = null) {
    const { settings } = this
    const change = (bindings: Bindings) => {
      settings.bindings = bindings
      saveSettings(settings)
      this.controls(back)
    }
    const rows = keyActions.map((action) => row(controls.actions[action], () => this.controls(back, action), action === waiting ? controls.listening : describeKey(settings.bindings, action)))
    this.print('controls', h('h1', {}, menu.controls), h('p', {}, controls.hiding), h('nav', {}, ...rows, row(controls.reset, () => change({ ...defaultBindings }))), escapeRow(menu.back, back))
    if (!waiting) return
    this.onKey = (key) => {
      if (key === 'Escape') this.controls(back)
      else if (isBindable(key)) change(rebind(settings.bindings, waiting, key))
    }
  }

  private credits() {
    this.print('credits', h('h1', {}, menu.credits), ...strings.credits.map((text) => h('p', {}, text)), escapeRow(menu.back, () => this.home()))
  }

  private speed() {
    const shown = line(options.speed, '')
    const value = shown.querySelector('dd')!
    const update = () => (value.textContent = String(this.actions.countFrames()))
    const timer = setInterval(() => (shown.isConnected ? update() : clearInterval(timer)), 500)
    update()
    return shown
  }

  private options(back: () => void) {
    const { settings } = this
    const changed = () => {
      saveSettings(settings)
      this.actions.apply(settings)
    }
    const slider = (key: 'volume' | 'sensitivity', label: string, min: number, max: number) =>
      h('label', { class: 'field' }, label, h('input', { type: 'range', min, max, step: 0.05, value: settings[key], input: (event) => {
        settings[key] = Number((event.target as HTMLInputElement).value)
        changed()
      } }))
    const check = (key: 'calm' | 'captions', label: string) =>
      h('label', { class: 'field' }, label, h('input', { type: 'checkbox', checked: settings[key], change: (event) => {
        settings[key] = (event.target as HTMLInputElement).checked
        changed()
      } }))
    const choose = <Key extends 'quality' | 'frames'>(key: Key, values: readonly Settings[Key][], nameOf: (value: Settings[Key]) => string) =>
      h('fieldset', {}, h('legend', {}, options[key]), ...values.map((value) =>
        h('label', {}, h('input', { type: 'radio', name: key, value, checked: value === settings[key], change: () => {
          settings[key] = value
          changed()
        } }), nameOf(value))))
    const quality = choose('quality', ['auto', ...qualityNames], (name) => options.qualities[name])
    const frames = choose('frames', frameLimits, String)
    this.print('options', h('h1', {}, menu.options), slider('volume', options.volume, 0, 1), slider('sensitivity', options.sensitivity, 0.2, 3), quality, frames, check('calm', options.calm), check('captions', options.captions),
      h('dl', {}, line(options.card, detectCard() ?? options.noCard), this.speed()), escapeRow(menu.back, back))
  }
}
