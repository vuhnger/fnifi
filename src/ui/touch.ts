import type { Controls } from '../game/controls.ts'
import { h, svg } from './dom.ts'

const icons = {
  use: 'M8 12V5a1.5 1.5 0 0 1 3 0v6V3.5a1.5 1.5 0 0 1 3 0V11V5a1.5 1.5 0 0 1 3 0v9c0 4-2 7-6 7-3 0-5-2-7-6l-1-2c0-2 2-2 3-1z',
  light: 'M8 2h8v4l-2 3v13h-4V9L8 6zM8 6h8',
  duck: 'M12 3v11M7 10l5 5 5-5M5 20h14',
  throw: 'M4 18c2-9 8-12 14-10M14 4l5 4-4 5',
  pause: 'M8 5v14M16 5v14',
}

export class TouchPad {
  readonly root: HTMLElement

  constructor(controls: Controls) {
    const button = (name: keyof typeof icons, label: string, down: (element: HTMLElement) => void, up: () => void = () => undefined) => {
      const element = h('button', { type: 'button', class: name, 'aria-label': label }, svg('0 0 24 24', icons[name]))
      element.addEventListener('pointerdown', (event) => {
        event.preventDefault()
        element.setPointerCapture(event.pointerId)
        down(element)
      })
      for (const type of ['pointerup', 'pointercancel']) element.addEventListener(type, up)
      return element
    }
    this.root = h('div', { class: 'touch' },
      button('pause', 'Pause', () => controls.send('pause')),
      button('throw', 'Kast en flaske', () => controls.send('throw')),
      button('light', 'Lykt', () => controls.send('light')),
      button('duck', 'Huk deg', (element) => element.classList.toggle('on', controls.duck())),
      button('use', 'Bruk', () => controls.use(), () => { controls.using = false }))
  }
}
