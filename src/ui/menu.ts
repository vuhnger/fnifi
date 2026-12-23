import { CODE_ALPHABET, CODE_LENGTH, NAME_LENGTH } from '../../shared/protocol.ts'
import { MAX_PLAYERS, NIGHTS } from '../../shared/rules.ts'
import type { Snapshot } from '../../shared/state.ts'
import type { Curtain } from '../game/game.ts'
import { type Settings, saveSettings } from '../game/settings.ts'
import { qualityNames } from '../render/quality.ts'
import { h } from './dom.ts'
import { caughtLines, dawnLine, endings, notes, qualityName, wonLine } from './strings.ts'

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

const keys: [string, string][] = [
  ['W A S D', 'Gå'],
  ['Shift', 'Løp'],
  ['C', 'Huk deg'],
  ['E / venstreklikk', 'Bruk, hold inne'],
  ['F', 'Lykt'],
  ['Q / høyreklikk', 'Kast en flaske'],
  ['R', 'Si koden på radioen'],
  ['Esc', 'Pause'],
]

const touchKeys: [string, string][] = [
  ['Venstre halvdel', 'Dra for å gå'],
  ['Høyre halvdel', 'Dra for å se'],
  ['Dra langt fram', 'Løp'],
]

const thanks = ['Kart: OJD-Map, Joe Bayer og Magnus Li', 'Figurer: Microsoft Rocketbox', 'Teksturer og modeller: Poly Haven', 'Pantemannen er oppdiktet.']

const row = (label: string, act: () => void, value = '') => h('button', { type: 'button', class: 'row', click: act }, h('span', {}, label), value && h('span', {}, value))
const line = (label: string, value: string) => h('div', { class: 'line' }, h('dt', {}, label), h('dd', {}, value))
const pick = (lines: string[]) => lines[Math.floor(Math.random() * lines.length)]

export class Menu {
  readonly root = h('main', { class: 'menu' })
  private readonly settings: Settings
  private readonly actions: MenuActions
  private readonly paper = h('section', { class: 'receipt' })
  private readonly touch: boolean
  private seatKey = ''

  constructor(settings: Settings, actions: MenuActions, touch: boolean) {
    this.settings = settings
    this.actions = actions
    this.touch = touch
    this.root.append(this.paper)
  }

  hide() {
    this.root.hidden = true
    this.seatKey = ''
  }

  loading(share: number) {
    if (!this.paper.classList.contains('loading')) {
      this.print('loading', h('h1', {}, 'Fem netter på Ifi'), h('p', { class: 'load', role: 'status' }, h('span', {}, 'Låser opp'), h('output', {})))
    }
    this.paper.querySelector('output')!.textContent = `${Math.round(share * 100)} %`
  }

  broken(message: string) {
    this.print('failed', h('h1', {}, 'Stengt'), h('p', {}, message), row('Prøv igjen', () => location.reload()))
  }

  home(message = '') {
    const { night } = this.settings
    this.print('home',
      h('h1', {}, 'Fem netter på Ifi'),
      message && h('p', { class: 'stamp', role: 'alert' }, message),
      h('nav', {},
        night > 1 && row('Fortsett', () => this.actions.solo(night), `natt ${night}`),
        row(night > 1 ? 'Begynn på nytt' : 'Spill alene', () => this.actions.solo(1)),
        row('Spill sammen', () => this.together(), `opptil ${MAX_PLAYERS}`),
        row('Styring', () => this.controls(() => this.home())),
        row('Innstillinger', () => this.options(() => this.home())),
        row('Takk til', () => this.credits())),
      h('p', { class: 'warning' }, 'Spillet har brå, høye lyder og blinkende lys.'))
  }

  curtain(curtain: Curtain, snapshot: Snapshot | null, seat: Seat | null) {
    if (curtain === 'playing') return this.hide()
    if (!snapshot || !seat) return this.home(curtain === 'disconnected' ? 'Forbindelsen ble brutt.' : '')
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
    if (!this.touch) this.paper.querySelector<HTMLElement>('input, button')?.focus({ preventScroll: true })
  }

  private together() {
    const status = h('p', { class: 'stamp', role: 'alert' })
    const name = h('input', { id: 'name', maxlength: NAME_LENGTH, autocomplete: 'nickname', value: this.settings.name })
    const code = h('input', { id: 'code', maxlength: CODE_LENGTH, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' })
    code.addEventListener('input', () => {
      code.value = [...code.value.toUpperCase()].filter((letter) => CODE_ALPHABET.includes(letter)).join('')
    })
    const send = async (go: (name: string) => Promise<string | null>) => {
      const chosen = name.value.trim()
      if (!chosen) {
        status.textContent = 'Skriv et navn først.'
        return name.focus()
      }
      this.settings.name = chosen
      saveSettings(this.settings)
      status.textContent = ''
      this.paper.inert = true
      const failure = await go(chosen)
      this.paper.inert = false
      if (failure) status.textContent = failure
    }
    const join = () => {
      if (code.value.length === CODE_LENGTH) return void send((chosen) => this.actions.join(chosen, code.value))
      status.textContent = `Romkoden har ${CODE_LENGTH} tegn.`
      code.focus()
    }
    const form = h('form', { submit: (event) => { event.preventDefault(); join() } },
      h('label', { for: 'name' }, 'Navn'), name,
      row('Lag et rom', () => void send((chosen) => this.actions.create(chosen))),
      h('label', { for: 'code' }, 'Romkode'), code,
      h('button', { class: 'row' }, 'Bli med'))
    this.print('together', h('h1', {}, 'Spill sammen'), status, form, row('Tilbake', () => this.home()))
  }

  private lobby(snapshot: Snapshot, seat: Seat) {
    const players = snapshot.players.filter(({ status }) => status !== 'left')
    const key = players.map(({ id, name, host }) => `${id}${name}${host}`).join()
    if (key === this.seatKey) return
    this.seatKey = key
    const host = players.find((player) => player.host)
    this.print('lobby',
      h('h1', { class: 'code', 'aria-label': 'Romkode' }, seat.code ?? ''),
      h('p', {}, 'Del koden, og snakk sammen om dere kan. Bruker dere radioen i bygget, hører han det.'),
      h('ol', {}, ...players.map(({ id, name }) => h('li', { class: id === seat.id ? 'self' : '' }, name))),
      host?.id === seat.id ? row('Lås dere inn', this.actions.proceed) : h('p', { role: 'status' }, `Venter på ${host?.name ?? 'verten'}`),
      row('Forlat rommet', this.actions.quit))
  }

  private paused(seat: Seat) {
    const back = () => this.paused(seat)
    this.print('paused', h('h1', {}, 'Pause'),
      seat.code !== null && h('p', {}, 'Han venter ikke på deg.'),
      h('nav', {},
        row('Fortsett', this.actions.resume),
        seat.notes.length > 0 && row('Lapper', () => this.found(seat.notes, back), String(seat.notes.length)),
        row('Styring', () => this.controls(back)),
        row('Innstillinger', () => this.options(back)),
        row('Gå hjem', this.actions.quit)))
  }

  private won(snapshot: Snapshot, seat: Seat) {
    this.print('won', h('h1', {}, 'Pantekvittering'),
      h('dl', {}, line('Natt', `${snapshot.night} av ${NIGHTS}`), line('Pantet', `${snapshot.deposited} stk`), line('Å betale ut', `${snapshot.money},00`)),
      h('p', {}, wonLine[snapshot.night - 1]),
      this.onward(snapshot, seat, `Natt ${snapshot.night + 1}`), row('Gi deg', this.actions.quit))
  }

  private lost(snapshot: Snapshot, seat: Seat) {
    this.print('lost', h('h1', {}, snapshot.loss === 'dawn' ? 'For lite pant' : 'Tatt'),
      h('p', {}, snapshot.loss === 'dawn' ? dawnLine : pick(caughtLines)),
      h('dl', {}, line('Natt', `${snapshot.night} av ${NIGHTS}`), line('Pantet', `${snapshot.deposited} av ${snapshot.quota}`)),
      this.onward(snapshot, seat, 'Prøv igjen'), row('Gi deg', this.actions.quit))
  }

  private ending(snapshot: Snapshot, seat: Seat) {
    const ending = endings[snapshot.ending ?? 'heir']
    this.print('ending', h('h1', {}, ending.title), ...ending.lines.map((text) => h('p', {}, text)),
      h('dl', {}, line('Å betale ut', `${snapshot.money},00`)),
      seat.code !== null && this.onward(snapshot, seat, 'Tilbake til rommet'), row('Til menyen', this.actions.quit))
  }

  private onward(snapshot: Snapshot, seat: Seat, label: string) {
    const host = snapshot.players.find((player) => player.host)
    return host?.id === seat.id ? row(label, this.actions.proceed) : h('p', { role: 'status' }, `Venter på ${host?.name ?? 'verten'}`)
  }

  private found(found: number[], back: () => void) {
    const read = (index: number) => {
      const note = notes[index - 1]
      this.print(note.hand ? 'reading hand' : 'reading', h('h1', {}, note.from), h('p', {}, note.text), row('Tilbake', () => this.found(found, back)))
    }
    this.print('found', h('h1', {}, 'Lapper'), h('nav', {}, ...found.filter((index) => notes[index - 1]).map((index) => row(notes[index - 1].from, () => read(index)))), row('Tilbake', back))
  }

  private controls(back: () => void) {
    this.print('controls', h('h1', {}, 'Styring'), h('dl', {}, ...(this.touch ? touchKeys : keys).map(([key, use]) => line(key, use))),
      h('p', {}, 'Slukk lykta og gå inn i et skap når du hører sykkelen. Det virker hvis han ikke så deg gå inn.'), row('Tilbake', back))
  }

  private credits() {
    this.print('credits', h('h1', {}, 'Takk til'), ...thanks.map((text) => h('p', {}, text)), row('Tilbake', () => this.home()))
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
    const quality = h('fieldset', {}, h('legend', {}, 'Grafikk'), ...qualityNames.map((name) =>
      h('label', {}, h('input', { type: 'radio', name: 'quality', value: name, checked: name === settings.quality, change: () => {
        settings.quality = name
        changed()
      } }), qualityName[name])))
    this.print('options', h('h1', {}, 'Innstillinger'), slider('volume', 'Lyd', 0, 1), slider('sensitivity', 'Musefart', 0.2, 3), quality, check('calm', 'Mindre blinking og risting'), check('captions', 'Tekst når han snakker'), row('Tilbake', back))
  }
}
