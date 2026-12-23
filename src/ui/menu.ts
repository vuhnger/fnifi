import { CODE_LENGTH, NAME_LENGTH } from '../../shared/protocol.ts'
import { MAX_PLAYERS, NIGHTS } from '../../shared/rules.ts'
import type { Snapshot } from '../../shared/state.ts'
import type { Curtain } from '../game/game.ts'
import { type Settings, saveSettings } from '../game/settings.ts'
import { qualityNames } from '../render/quality.ts'
import { fill, strings } from '../locales/strings.ts'
import { h } from './dom.ts'
import { cleanCode, copyInvite, inviteAddress, readInvite } from './invite.ts'

const { menu, options, paused, result, room } = strings

export type MenuActions = {
  solo(night: number): void
  create(name: string): Promise<string | null>
  join(name: string, code: string): Promise<string | null>
  proceed(): void
  resume(): void
  quit(): void
  apply(settings: Settings): void
}

type Seat = { id: string; code: string | null; notes: number[] }
type Part = Node | string | null | false

const row = (label: string, act: () => void, value = '') => h('button', { type: 'button', class: 'row', click: act }, h('span', {}, label), value && h('span', {}, value))
const line = (label: string, value: string) => h('div', { class: 'line' }, h('dt', {}, label), h('dd', {}, value))
const pick = (lines: string[]) => lines[Math.floor(Math.random() * lines.length)]

export class Menu {
  readonly root = h('main', { class: 'menu' })
  private readonly settings: Settings
  private readonly actions: MenuActions
  private readonly paper = h('section', { class: 'receipt' })
  private seatKey = ''

  constructor(settings: Settings, actions: MenuActions) {
    this.settings = settings
    this.actions = actions
    this.root.append(this.paper)
  }

  hide() {
    this.root.hidden = true
    this.seatKey = ''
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
      h('nav', {},
        night > 1 && row(menu.continue, () => this.actions.solo(night), fill(menu.night, { night })),
        row(night > 1 ? menu.restart : menu.solo, () => this.actions.solo(1)),
        row(menu.together, () => this.together(), fill(menu.upTo, { players: MAX_PLAYERS })),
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

  private print(name: string, ...parts: Part[]) {
    this.root.hidden = false
    this.root.dataset.screen = name
    this.paper.className = `receipt ${name}`
    this.paper.replaceChildren(...parts.filter((part): part is Node | string => Boolean(part)))
    this.paper.scrollTop = 0
    this.paper.style.animation = 'none'
    void this.paper.offsetWidth
    this.paper.style.animation = ''
    this.paper.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true })
  }

  invited(code: string, message = '') {
    const entry = this.entry(message)
    this.print('together', h('h1', {}, fill(room.invited, { code })), entry.status,
      h('form', { submit: (event) => { event.preventDefault(); void entry.send((name) => this.actions.join(name, code)) } },
        ...entry.name, h('button', { class: 'row' }, room.join)),
      row(menu.back, this.actions.quit))
  }

  private entry(message = '') {
    const status = h('p', { class: 'stamp', role: 'alert' }, message)
    const input = h('input', { id: 'name', maxlength: NAME_LENGTH, autocomplete: 'nickname', value: this.settings.name })
    const send = async (go: (name: string) => Promise<string | null>) => {
      const chosen = input.value.trim()
      if (!chosen) {
        status.textContent = room.nameMissing
        return input.focus()
      }
      this.settings.name = chosen
      saveSettings(this.settings)
      status.textContent = ''
      this.paper.inert = true
      const failure = await go(chosen)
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
      if (code.value.length === CODE_LENGTH) return void send((chosen) => this.actions.join(chosen, code.value))
      status.textContent = fill(room.codeLength, { length: CODE_LENGTH })
      code.focus()
    }
    const form = h('form', { submit: (event) => { event.preventDefault(); join() } },
      ...name,
      row(room.create, () => void send((chosen) => this.actions.create(chosen))),
      h('label', { for: 'code' }, room.code), code,
      h('button', { class: 'row' }, room.join))
    this.print('together', h('h1', {}, menu.together), status, form, row(menu.back, () => this.home()))
  }

  private lobby(snapshot: Snapshot, seat: Seat) {
    const players = snapshot.players.filter(({ status }) => status !== 'left')
    const key = players.map(({ id, name, host, status }) => `${id}${name}${host}${status}`).join()
    if (key === this.seatKey) return
    this.seatKey = key
    const host = players.find((player) => player.host)
    this.print('lobby',
      h('h1', { class: 'code', 'aria-label': room.code }, seat.code ?? ''),
      h('p', {}, room.share),
      seat.code && this.copier(seat.code),
      h('ol', {}, ...players.map(({ id, name, status }) => h('li', { class: id === seat.id ? 'self' : '' }, status === 'away' ? fill(strings.hud.isAway, { name }) : name))),
      host?.id === seat.id ? row(room.start, this.actions.proceed) : h('p', { role: 'status' }, fill(room.waiting, { name: host?.name ?? room.host })),
      row(room.leave, this.actions.quit))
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
        row(paused.resume, this.actions.resume),
        seat.notes.length > 0 && row(paused.notes, () => this.found(seat.notes, back), String(seat.notes.length)),
        row(menu.controls, () => this.controls(back)),
        row(menu.options, () => this.options(back)),
        row(paused.quit, this.actions.quit)))
  }

  private won(snapshot: Snapshot, seat: Seat) {
    this.print('won', h('h1', {}, fill(result.won, { night: snapshot.night })),
      h('dl', {}, line(result.nightsLeft, String(NIGHTS - snapshot.night)), line(result.returned, String(snapshot.deposited)), line(result.payout, fill(result.money, { money: snapshot.money }))),
      h('p', {}, strings.nights[snapshot.night - 1].won),
      this.onward(snapshot, seat, fill(result.next, { night: snapshot.night + 1 })), row(result.giveUp, this.actions.quit))
  }

  private lost(snapshot: Snapshot, seat: Seat) {
    this.print('lost', h('h1', {}, result[snapshot.loss ?? 'caught']),
      h('p', {}, snapshot.loss === 'dawn' ? result.dawnLine : snapshot.loss === 'fainted' ? result.faintedLine : pick(strings.caught)),
      h('dl', {}, line(result.night, fill(result.outOf, { count: snapshot.night, total: Math.max(NIGHTS, snapshot.night) })), ...(snapshot.quota > 0 ? [line(result.returned, fill(result.outOf, { count: snapshot.deposited, total: snapshot.quota }))] : [])),
      this.onward(snapshot, seat, result.retry), row(result.giveUp, this.actions.quit))
  }

  private ending(snapshot: Snapshot, seat: Seat) {
    const ending = strings.endings[snapshot.ending ?? 'heir']
    this.print(snapshot.ending === 'morning' ? 'ending' : 'ending false', h('h1', {}, ending.title), ...ending.lines.map((text) => h('p', {}, text)),
      h('dl', {}, line(result.payout, fill(result.money, { money: snapshot.money }))),
      seat.code !== null && this.onward(snapshot, seat, result.toRoom), row(result.toMenu, this.actions.quit))
  }

  private onward(snapshot: Snapshot, seat: Seat, label: string) {
    const host = snapshot.players.find((player) => player.host)
    return host?.id === seat.id ? row(label, this.actions.proceed) : h('p', { role: 'status' }, fill(room.waiting, { name: host?.name ?? room.host }))
  }

  private found(found: number[], back: () => void) {
    const read = (index: number) => {
      const note = strings.notes[index - 1]
      this.print(note.hand ? 'reading hand' : 'reading', h('h1', {}, note.from), h('p', {}, note.text), row(menu.back, () => this.found(found, back)))
    }
    this.print('found', h('h1', {}, paused.notes), h('nav', {}, ...found.filter((index) => strings.notes[index - 1]).map((index) => row(strings.notes[index - 1].from, () => read(index)))), row(menu.back, back))
  }

  private controls(back: () => void) {
    this.print('controls', h('h1', {}, menu.controls), h('dl', {}, ...strings.controls.keys.map(([key, use]) => line(key, use))),
      h('p', {}, strings.controls.hiding), row(menu.back, back))
  }

  private credits() {
    this.print('credits', h('h1', {}, menu.credits), ...strings.credits.map((text) => h('p', {}, text)), row(menu.back, () => this.home()))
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
    const quality = h('fieldset', {}, h('legend', {}, options.quality), ...qualityNames.map((name) =>
      h('label', {}, h('input', { type: 'radio', name: 'quality', value: name, checked: name === settings.quality, change: () => {
        settings.quality = name
        changed()
      } }), options.qualities[name])))
    this.print('options', h('h1', {}, menu.options), slider('volume', options.volume, 0, 1), slider('sensitivity', options.sensitivity, 0.2, 3), quality, check('calm', options.calm), check('captions', options.captions), row(menu.back, back))
  }
}
