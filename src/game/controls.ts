import type { Shout } from '../../shared/shouts.ts'
import type { Intent } from './walker.ts'

export type Command = 'use' | 'throw' | 'light' | 'relay' | 'pause' | 'jump' | Shout

const moves: Record<string, [forward: number, strafe: number]> = {
  KeyW: [1, 0], ArrowUp: [1, 0], KeyS: [-1, 0], ArrowDown: [-1, 0], KeyA: [0, -1], ArrowLeft: [0, -1], KeyD: [0, 1], ArrowRight: [0, 1],
}
const commands: Record<string, Command> = { KeyE: 'use', KeyQ: 'throw', KeyG: 'throw', KeyF: 'light', KeyR: 'relay', Escape: 'pause', Space: 'jump', KeyZ: 'come', KeyX: 'danger', KeyV: 'help', KeyB: 'quiet' }

export const RADIANS_PER_PIXEL = 0.0021

export class Controls {
  sensitivity = 1
  digits = ''
  using = false
  private readonly held = new Set<string>()
  private readonly surface: HTMLElement
  private readonly keyboard = document.createElement('textarea')
  private readonly abort = new AbortController()
  private queue: Command[] = []
  private turn = { x: 0, y: 0 }
  private enabled = false

  constructor(surface: HTMLElement) {
    this.surface = surface
    this.keyboard.className = 'keyboard'
    this.keyboard.tabIndex = -1
    this.keyboard.setAttribute('aria-hidden', 'true')
    document.body.append(this.keyboard)
    const { signal } = this.abort
    addEventListener('keydown', this.press, { signal })
    addEventListener('keyup', (event) => {
      this.held.delete(event.code)
      if (event.code === 'KeyE') this.using = false
    }, { signal })
    addEventListener('blur', () => this.reset(), { signal })
    surface.addEventListener('contextmenu', (event) => event.preventDefault(), { signal })
    surface.addEventListener('mousedown', (event) => {
      if (!this.enabled) return
      this.listen(event)
      if (!this.locked) return this.lock()
      if (event.button === 0) this.use()
      if (event.button === 2) this.queue.push('throw')
    }, { signal })
    addEventListener('mouseup', (event) => event.button === 0 && (this.using = false), { signal })
    addEventListener('mousemove', (event) => {
      if (!this.locked || Math.abs(event.movementX) > 400) return
      this.turn.x += event.movementX * RADIANS_PER_PIXEL
      this.turn.y += event.movementY * RADIANS_PER_PIXEL
    }, { signal })
    document.addEventListener('pointerlockchange', () => {
      if (this.enabled && !this.locked) this.queue.push('pause')
    }, { signal })
  }

  get locked() {
    return document.pointerLockElement === this.surface
  }

  lock() {
    if (this.locked) return
    const request = this.surface.requestPointerLock() as Promise<void> | undefined
    request?.catch(() => undefined)
  }

  enable(on: boolean) {
    this.enabled = on
    this.reset()
    if (on) {
      this.listen()
      this.lock()
      return
    }
    this.keyboard.blur()
    if (this.locked) document.exitPointerLock()
  }

  private listen(event?: MouseEvent) {
    event?.preventDefault()
    this.keyboard.focus({ preventScroll: true })
  }

  use() {
    this.using = true
    this.queue.push('use')
  }

  commands() {
    const queue = this.queue
    this.queue = []
    return queue
  }

  look() {
    const { x, y } = this.turn
    this.turn = { x: 0, y: 0 }
    return { x: x * this.sensitivity, y: y * this.sensitivity }
  }

  intent(): Intent {
    let forward = 0
    let strafe = 0
    for (const code of this.held) {
      const move = moves[code]
      if (!move) continue
      forward += move[0]
      strafe += move[1]
    }
    return { forward, strafe, sprint: this.held.has('ShiftLeft') || this.held.has('ShiftRight'), crouch: this.held.has('KeyC') }
  }

  dispose() {
    this.abort.abort()
    this.keyboard.remove()
    if (this.locked) document.exitPointerLock()
  }

  private reset() {
    this.held.clear()
    this.queue = []
    this.using = false
    this.digits = ''
  }

  private readonly press = (event: KeyboardEvent) => {
    if (!this.enabled || event.target instanceof HTMLInputElement) return
    if (!event.ctrlKey && !event.metaKey && !/^F\d/.test(event.key)) event.preventDefault()
    if (event.repeat) return
    this.held.add(event.code)
    if (/^\d$/.test(event.key)) this.digits += event.key
    if (event.key === 'Backspace') this.digits = this.digits.slice(0, -1)
    const command = commands[event.code]
    if (command === 'use') this.use()
    else if (command) this.queue.push(command)
  }
}
