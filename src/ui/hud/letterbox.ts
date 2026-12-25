import { nameKey } from '../../game/player/bindings.ts'
import type { Screen } from '../../game/intro/intro.ts'
import { type ShotName, shots } from '../../game/intro/shots.ts'
import { strings } from '../../locales/strings.ts'
import { h, text } from '../dom.ts'

const { intro } = strings
const CAPTION = { from: 0.5, margin: 0.4 }
const SKIP_KEYS = ['Space', 'Enter', 'Escape']

export class Letterbox implements Screen {
  private readonly caption = h('p', { 'aria-live': 'polite' })
  readonly root = h('div', { class: 'film', hidden: true }, this.caption, h('div', { class: 'skip' }, h('kbd', {}, nameKey('Space')), h('span', {}, intro.skip)))
  private skip = () => {}

  open(skip: () => void) {
    this.skip = skip
    this.root.hidden = false
    this.root.className = 'film black'
    addEventListener('keydown', this.press, true)
    document.addEventListener('pointerlockchange', this.release)
  }

  show(shot: ShotName, age: number, isBlack: boolean) {
    const { seconds } = shots.find(({ name }) => name === shot)!
    text(this.caption, intro.captions[shot])
    this.caption.classList.toggle('on', age > CAPTION.from && age < seconds - CAPTION.margin)
    this.root.classList.toggle('black', isBlack)
    this.root.classList.toggle('hiding', shot === 'locker')
    this.root.classList.toggle('last', shot === 'end')
  }

  close() {
    this.root.hidden = true
    removeEventListener('keydown', this.press, true)
    document.removeEventListener('pointerlockchange', this.release)
  }

  private readonly press = (event: KeyboardEvent) => {
    if (!SKIP_KEYS.includes(event.code)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (!event.repeat) this.skip()
  }

  private readonly release = () => {
    if (!document.pointerLockElement) this.skip()
  }
}
