import type { Emote } from '../../../shared/player/emotes.ts'
import { type KeyAction, findAction, readKey } from './bindings.ts'
import { EmoteWheel } from './emoteWheel.ts'
import type { Settings } from '../session/settings.ts'
import type { Intent } from './walker.ts'

export type Command = Exclude<KeyAction, 'emote'> | Emote | 'pause' | 'next' | 'previous'

export const RADIANS_PER_PIXEL = 0.0021
const WHEEL_STEP = 80

export class Controls {
  digits = ''
  using = false
  readonly emotes = new EmoteWheel()
  private readonly held = new Set<string>()
  private readonly surface: HTMLElement
  private readonly settings: Settings
  private readonly keyboard = document.createElement('textarea')
  private queue: Command[] = []
  private turn = { x: 0, y: 0 }
  private wheel = 0
  private enabled = false
  private wasLocked = false

  constructor(surface: HTMLElement, settings: Settings) {
    this.surface = surface
    this.settings = settings
    this.keyboard.className = 'keyboard'
    this.keyboard.tabIndex = -1
    this.keyboard.setAttribute('aria-hidden', 'true')
    document.body.append(this.keyboard)
    addEventListener('keydown', this.press)
    addEventListener('keyup', (event) => {
      const key = readKey(event)
      this.held.delete(key)
      if (key === settings.bindings.use) this.using = false
      if (key === settings.bindings.emote) this.pickEmote()
    })
    addEventListener('blur', () => this.reset())
    surface.addEventListener('contextmenu', (event) => event.preventDefault())
    surface.addEventListener('mousedown', (event) => {
      if (!this.enabled) return
      this.listen(event)
      if (!this.locked) return this.lock()
      if (this.emotes.pointer) return this.pickEmote()
      if (event.button === 0) this.use()
      if (event.button === 2) this.queue.push('throw')
    })
    addEventListener('mouseup', (event) => event.button === 0 && (this.using = false))
    addEventListener('mousemove', (event) => {
      if (!this.locked || Math.abs(event.movementX) > 400) return
      if (this.emotes.pointer) return this.emotes.move(event.movementX, event.movementY)
      this.turn.x += event.movementX * RADIANS_PER_PIXEL
      this.turn.y += event.movementY * RADIANS_PER_PIXEL
    })
    surface.addEventListener('wheel', (event) => this.locked && this.scroll(event), { passive: true })
    document.addEventListener('pointerlockchange', () => {
      if (this.enabled && this.wasLocked && !this.locked) this.queue.push('pause')
      this.wasLocked = this.locked
    })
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

  private pickEmote() {
    const emote = this.emotes.close()
    if (emote) this.queue.push(emote)
  }

  private scroll({ deltaY, deltaMode }: WheelEvent) {
    this.wheel += deltaMode === WheelEvent.DOM_DELTA_PIXEL ? deltaY : Math.sign(deltaY) * WHEEL_STEP
    if (Math.abs(this.wheel) < WHEEL_STEP) return
    this.queue.push(this.wheel > 0 ? 'next' : 'previous')
    this.wheel = 0
  }

  commands() {
    const queue = this.queue
    this.queue = []
    if (this.isHeld('jump')) queue.push('jump')
    return queue
  }

  look() {
    const { x, y } = this.turn
    this.turn = { x: 0, y: 0 }
    const { sensitivity } = this.settings
    return { x: x * sensitivity, y: y * sensitivity }
  }

  intent(): Intent {
    return {
      forward: Number(this.isHeld('forward', 'ArrowUp')) - Number(this.isHeld('back', 'ArrowDown')),
      strafe: Number(this.isHeld('right', 'ArrowRight')) - Number(this.isHeld('left', 'ArrowLeft')),
      sprint: this.isHeld('sprint'),
      crouch: this.isHeld('crouch'),
    }
  }

  private isHeld(action: KeyAction, arrow = '') {
    return this.held.has(this.settings.bindings[action]) || this.held.has(arrow)
  }

  private reset() {
    this.held.clear()
    this.queue = []
    this.using = false
    this.digits = ''
    this.emotes.close()
  }

  private readonly press = (event: KeyboardEvent) => {
    if (!this.enabled || event.target instanceof HTMLInputElement) return
    if (!event.ctrlKey && !event.metaKey && !/^F\d/.test(event.key)) event.preventDefault()
    if (event.repeat) return
    const key = readKey(event)
    if (key === 'Escape') return void this.queue.push('pause')
    this.lock()
    this.held.add(key)
    if (/^\d$/.test(event.key)) this.digits += event.key
    if (event.key === 'Backspace') this.digits = this.digits.slice(0, -1)
    const action = findAction(this.settings.bindings, key)
    if (action === 'use') this.use()
    else if (action === 'emote') this.emotes.open()
    else if (action) this.queue.push(action)
  }
}
