import { modes } from '../../../shared/game/nights.ts'
import { MAX_PLAYERS } from '../../../shared/game/rules.ts'
import type { Snapshot } from '../../../shared/game/state.ts'
import type { Curtain } from '../../game/game.ts'
import { type Settings, getSavedProgress, saveSettings } from '../../game/session/settings.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h } from '../dom.ts'
import { Frame, type MenuActions, type OwnSeat, createVoiceRow, escapeRow, row, warnAboutCard } from './frame.ts'
import { inviteAddress, readInvite } from './invite.ts'
import { ResultScreens } from './resultScreens.ts'
import { RoomScreens } from './roomScreens.ts'
import { SettingScreens } from './settingScreens.ts'

const { look: looks, menu, paused } = strings

export class Menu {
  private readonly frame = new Frame()
  readonly root = this.frame.root
  private readonly settings: Settings
  private readonly actions: MenuActions
  private readonly settingScreens: SettingScreens
  private readonly roomScreens: RoomScreens
  private readonly resultScreens: ResultScreens

  constructor(settings: Settings, actions: MenuActions) {
    this.settings = settings
    this.actions = actions
    this.settingScreens = new SettingScreens(this.frame, settings, actions)
    this.roomScreens = new RoomScreens(this.frame, settings, actions, (back) => this.settingScreens.look(back))
    this.resultScreens = new ResultScreens(this.frame, actions)
  }

  hide() {
    this.frame.hide()
    this.roomScreens.forget()
    this.resultScreens.forget()
  }

  loading(share: number) {
    if (!this.frame.paper.classList.contains('loading')) {
      this.frame.print('loading', h('h1', {}, strings.title), h('p', { class: 'load', role: 'status' }, h('span', {}, menu.loading), h('output', {})))
    }
    this.frame.paper.querySelector('output')!.textContent = `${Math.round(share * 100)} %`
  }

  broken(message: string) {
    this.frame.print('failed', h('h1', {}, menu.closed), h('p', {}, message), row(menu.reload, () => location.reload()))
  }

  phone() {
    const link = { title: strings.title, url: inviteAddress(location.origin, readInvite(location.search)) }
    this.frame.print('phone', h('h1', {}, strings.title), h('p', {}, menu.computer), h('p', { class: 'address' }, location.host),
      'share' in navigator && row(menu.share, () => void navigator.share(link).catch(() => undefined)))
  }

  home(message = '') {
    const { mode } = this.settings
    const { night } = getSavedProgress(this.settings, mode)
    const modeRow = row(menu.mode, () => this.changeMode(), menu.modes[mode])
    this.frame.print('home',
      h('h1', {}, strings.title),
      message && h('p', { class: 'stamp', role: 'alert' }, message),
      warnAboutCard(),
      h('nav', {},
        night > 1 && row(menu.continue, () => this.actions.solo(night), fill(menu.night, { night })),
        row(night > 1 ? menu.restart : menu.solo, () => this.actions.solo(1)),
        row(menu.together, () => this.roomScreens.together(() => this.home()), fill(menu.upTo, { players: MAX_PLAYERS })),
        modeRow,
        row(looks.title, () => this.settingScreens.look(() => this.home())),
        row(menu.controls, () => this.settingScreens.controls(() => this.home())),
        row(menu.options, () => this.settingScreens.options(() => this.home())),
        row(menu.credits, () => this.credits())),
      h('p', { class: 'warning' }, menu.warning))
    return modeRow
  }

  private changeMode() {
    const { settings } = this
    settings.mode = modes[(modes.indexOf(settings.mode) + 1) % modes.length]
    saveSettings(settings)
    this.home().focus({ preventScroll: true })
  }

  invited(code: string, message = '') {
    this.roomScreens.invited(code, message)
  }

  curtain(curtain: Curtain, snapshot: Snapshot | null, seat: OwnSeat | null) {
    if (curtain === 'playing') return this.hide()
    if (!snapshot || !seat) return this.home()
    if (curtain === 'lobby') return this.roomScreens.lobby(snapshot, seat)
    if (curtain === 'paused') return this.paused(seat)
    if (curtain === 'won') return this.resultScreens.won(snapshot, seat)
    if (curtain === 'lost') return this.resultScreens.lost(snapshot, seat)
    if (curtain === 'ending') this.resultScreens.ending(snapshot, seat)
  }

  refresh(snapshot: Snapshot, seat: OwnSeat) {
    if (snapshot.phase === 'lobby') this.roomScreens.lobby(snapshot, seat)
    else this.resultScreens.refresh(snapshot)
  }

  private paused(seat: OwnSeat) {
    const back = () => this.paused(seat)
    this.frame.print('paused', h('h1', {}, paused.title),
      seat.code !== null && h('p', {}, paused.live),
      h('nav', {},
        escapeRow(paused.resume, this.actions.resume),
        seat.notes.length > 0 && row(paused.notes, () => this.found(seat.notes, back), String(seat.notes.length)),
        seat.code !== null && createVoiceRow(this.actions),
        row(menu.controls, () => this.settingScreens.controls(back)),
        row(menu.options, () => this.settingScreens.options(back)),
        row(paused.quit, this.actions.quit)))
  }

  private found(found: number[], back: () => void) {
    const read = (index: number) => {
      const note = strings.notes[index - 1]
      this.frame.print(note.hand ? 'reading hand' : 'reading', h('h1', {}, note.from), h('p', {}, note.text), escapeRow(menu.back, () => this.found(found, back)))
    }
    this.frame.print('found', h('h1', {}, paused.notes), h('nav', {}, ...found.filter((index) => strings.notes[index - 1]).map((index) => row(strings.notes[index - 1].from, () => read(index)))), escapeRow(menu.back, back))
  }

  private credits() {
    this.frame.print('credits', h('h1', {}, menu.credits), ...strings.credits.map((text) => h('p', {}, text)), escapeRow(menu.back, () => this.home()))
  }
}
