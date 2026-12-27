import type { Look } from '../../../shared/player/look.ts'
import type { PlayerView } from '../../../shared/game/state.ts'
import type { Settings } from '../../game/session/settings.ts'
import { readKey } from '../../game/player/bindings.ts'
import type { Framing } from '../../render/player/portrait.ts'
import { detectCard } from '../../render/engine/quality.ts'
import { fill, strings } from '../../locales/strings.ts'
import { h } from '../dom.ts'

const { menu, room } = strings

export type MenuActions = {
  solo(night: number): void
  create(): Promise<string | null>
  join(code: string): Promise<string | null>
  proceed(): void
  resume(): void
  quit(): void
  lendVoice(isLent: boolean): Promise<void>
  dress(look: Look): void
  portray(canvas: HTMLCanvasElement, look: Look, framing: Framing): void
  apply(settings: Settings): void
  countFrames(): number
}

export type OwnSeat = { id: string; code: string | null; notes: number[] }
type Part = Node | string | null | false

export const row = (label: string, act: () => void, value = '') => h('button', { type: 'button', class: 'row', click: act }, h('span', {}, label), value && h('span', {}, value))
export function escapeRow(label: string, act: () => void) {
  const button = row(label, act)
  button.dataset.escape = ''
  return button
}

export const line = (label: string, value: string) => h('div', { class: 'line' }, h('dt', {}, label), h('dd', {}, value))
export const warnAboutCard = () => !detectCard() && h('p', { class: 'stamp', role: 'alert' }, menu.software)

export const createStep = (host: PlayerView | undefined, self: string, label: string, proceed: () => void) =>
  host?.id === self ? row(label, proceed) : h('p', { role: 'status' }, fill(room.waiting, { name: host?.name ?? room.host }))

export function createVoiceRow(settings: Settings, actions: MenuActions) {
  const describe = () => (settings.voice ? room.voice.on : room.voice.off)
  const button = row(room.voice.title, () => {
    const isLent = !settings.voice
    void actions.lendVoice(isLent).then(() => {
      button.lastChild!.textContent = isLent && !settings.voice ? room.voice.blocked : describe()
    })
  }, describe())
  return button
}

export class Frame {
  readonly root = h('main', { class: 'menu' })
  readonly paper = h('section', { class: 'receipt' })
  onKey: ((key: string) => void) | null = null

  constructor() {
    this.root.append(this.paper)
    addEventListener('keydown', this.press)
  }

  hide() {
    this.root.hidden = true
    this.root.dataset.screen = ''
  }

  print(name: string, ...parts: Part[]) {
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

  private readonly press = (event: KeyboardEvent) => {
    if (this.root.hidden || this.paper.inert || event.repeat) return
    const isEscape = event.key === 'Escape'
    if (!isEscape && !this.onKey) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (this.onKey) this.onKey(readKey(event))
    else this.paper.querySelector<HTMLElement>('[data-escape]')?.click()
  }
}
