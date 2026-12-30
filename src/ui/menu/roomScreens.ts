import { CODE_LENGTH, NAME_LENGTH } from '../../../shared/game/protocol.ts'
import type { PlayerView, Snapshot } from '../../../shared/game/state.ts'
import { type Settings, saveSettings } from '../../game/session/settings.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h } from '../dom.ts'
import { type Frame, type MenuActions, type OwnSeat, createStep, createVoiceRow, escapeRow, row, warnAboutCard } from './frame.ts'
import { cleanCode, copyInvite, inviteAddress } from './invite.ts'

const { look: looks, menu, room } = strings

export class RoomScreens {
  private readonly frame: Frame
  private readonly settings: Settings
  private readonly actions: MenuActions
  private readonly dress: (back: () => void) => void
  private seatKey = ''
  private readonly faces = new Map<string, HTMLCanvasElement>()

  constructor(frame: Frame, settings: Settings, actions: MenuActions, dress: (back: () => void) => void) {
    this.frame = frame
    this.settings = settings
    this.actions = actions
    this.dress = dress
  }

  forget() {
    this.seatKey = ''
    this.faces.clear()
  }

  invited(code: string, message = '') {
    const entry = this.entry(message)
    this.frame.print('together', h('h1', {}, fill(room.invited, { code })), warnAboutCard(), entry.status,
      h('form', { submit: (event) => { event.preventDefault(); void entry.send(() => this.actions.join(code)) } },
        ...entry.name, h('button', { class: 'row' }, room.join)),
      escapeRow(menu.back, this.actions.quit))
  }

  together(back: () => void) {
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
    this.frame.print('together', h('h1', {}, menu.together), status, form, escapeRow(menu.back, back))
  }

  lobby(snapshot: Snapshot, seat: OwnSeat) {
    if (this.frame.root.dataset.screen === 'look') return
    const { players } = snapshot
    const key = JSON.stringify([this.actions.voice(), ...players.map(({ id, name, host, status, look }) => [id, name, host, status, look])])
    if (key === this.seatKey) return
    this.seatKey = key
    const host = players.find((player) => player.host)
    this.frame.print('lobby',
      h('h1', { class: 'code', 'aria-label': room.code }, seat.code ?? ''),
      snapshot.mode !== 'nights' && h('p', {}, menu.modes[snapshot.mode]),
      h('p', {}, room.share),
      seat.code && this.copier(seat.code),
      h('ol', {}, ...players.map((player) => h('li', { class: player.id === seat.id ? 'self' : '' }, this.face(player), player.status === 'away' ? fill(strings.hud.isAway, { name: player.name }) : player.name))),
      createStep(host, seat.id, room.start, this.actions.proceed),
      createVoiceRow(this.actions),
      row(looks.title, () => this.dress(() => {
        this.frame.root.dataset.screen = this.seatKey = ''
      })),
      row(room.leave, this.actions.quit))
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
      this.frame.paper.inert = true
      const failure = await go()
      this.frame.paper.inert = false
      if (failure) status.textContent = failure
    }
    return { status, send, name: [h('label', { for: 'name' }, room.name), input] }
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

  private copier(code: string) {
    const button = row(room.copy, () => void copyInvite(code).then((isCopied) => {
      if (isCopied) button.textContent = room.copied
      else button.replaceWith(h('p', { class: 'address' }, inviteAddress(location.origin, code)))
    }))
    return button
  }
}
