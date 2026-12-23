import type { Intent } from './walker.ts'

export type Command = 'use' | 'throw' | 'light' | 'relay' | 'pause' | 'jump'

const moves: Record<string, [forward: number, strafe: number]> = {
  KeyW: [1, 0], ArrowUp: [1, 0], KeyS: [-1, 0], ArrowDown: [-1, 0], KeyA: [0, -1], ArrowLeft: [0, -1], KeyD: [0, 1], ArrowRight: [0, 1],
}
const commands: Record<string, Command> = { KeyE: 'use', KeyQ: 'throw', KeyG: 'throw', KeyF: 'light', KeyR: 'relay', Escape: 'pause', Space: 'jump' }
const STICK = 52
const SPRINT_EDGE = 0.92

export class Controls {
  sensitivity = 1
  digits = ''
  using = false
  readonly touch = matchMedia('(pointer: coarse)').matches
  private readonly held = new Set<string>()
  private readonly surface: HTMLElement
  private readonly keyboard = document.createElement('textarea')
  private readonly abort = new AbortController()
  private queue: Command[] = []
  private turn = { x: 0, y: 0 }
  private stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0 }
  private gaze = { id: -1, x: 0, y: 0 }
  private ducking = false
  private enabled = false

  constructor(surface: HTMLElement) {
    this.surface = surface
    this.keyboard.className = 'keyboard'
    this.keyboard.tabIndex = -1
    this.keyboard.setAttribute('aria-hidden', 'true')
    if (!this.touch) document.body.append(this.keyboard)
    const { signal } = this.abort
    addEventListener('keydown', this.press, { signal })
    addEventListener('keyup', (event) => {
      this.held.delete(event.code)
      if (event.code === 'KeyE') this.using = false
    }, { signal })
    addEventListener('blur', () => this.reset(), { signal })
    surface.addEventListener('contextmenu', (event) => event.preventDefault(), { signal })
    surface.addEventListener('mousedown', (event) => {
      if (!this.enabled || this.touch) return
      this.listen(event)
      if (!this.locked) return this.lock()
      if (event.button === 0) this.use()
      if (event.button === 2) this.queue.push('throw')
    }, { signal })
    addEventListener('mouseup', (event) => event.button === 0 && !this.touch && (this.using = false), { signal })
    addEventListener('mousemove', (event) => {
      if (!this.locked || Math.abs(event.movementX) > 400) return
      this.turn.x += event.movementX * 0.0021
      this.turn.y += event.movementY * 0.0021
    }, { signal })
    document.addEventListener('pointerlockchange', () => {
      if (this.enabled && !this.locked) this.queue.push('pause')
    }, { signal })
    if (!this.touch) return
    surface.addEventListener('pointerdown', this.touchStart, { signal })
    surface.addEventListener('pointermove', this.touchMove, { signal })
    for (const type of ['pointerup', 'pointercancel'] as const) surface.addEventListener(type, this.touchEnd, { signal })
  }

  get locked() {
    return document.pointerLockElement === this.surface
  }

  lock() {
    if (this.touch || this.locked) return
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
    if (!this.touch) this.keyboard.focus({ preventScroll: true })
  }

  use() {
    this.using = true
    this.queue.push('use')
  }

  send(command: Command) {
    this.queue.push(command)
  }

  duck() {
    this.ducking = !this.ducking
    return this.ducking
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
    let forward = -this.stick.dy
    let strafe = this.stick.dx
    for (const code of this.held) {
      const move = moves[code]
      if (!move) continue
      forward += move[0]
      strafe += move[1]
    }
    const pushed = this.stick.dy < -SPRINT_EDGE
    return { forward, strafe, sprint: pushed || this.held.has('ShiftLeft') || this.held.has('ShiftRight'), crouch: this.ducking || this.held.has('KeyC') }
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
    this.stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0 }
    this.gaze.id = -1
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

  private readonly touchStart = (event: PointerEvent) => {
    if (!this.enabled) return
    this.surface.setPointerCapture(event.pointerId)
    if (event.clientX < innerWidth * 0.42 && this.stick.id < 0) this.stick = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, dy: 0 }
    else if (this.gaze.id < 0) this.gaze = { id: event.pointerId, x: event.clientX, y: event.clientY }
  }

  private readonly touchMove = (event: PointerEvent) => {
    if (event.pointerId === this.stick.id) {
      const dx = (event.clientX - this.stick.x) / STICK
      const dy = (event.clientY - this.stick.y) / STICK
      const length = Math.max(1, Math.hypot(dx, dy))
      this.stick.dx = dx / length
      this.stick.dy = dy / length
    } else if (event.pointerId === this.gaze.id) {
      this.turn.x += (event.clientX - this.gaze.x) * 0.0062
      this.turn.y += (event.clientY - this.gaze.y) * 0.0062
      this.gaze.x = event.clientX
      this.gaze.y = event.clientY
    }
  }

  private readonly touchEnd = (event: PointerEvent) => {
    if (event.pointerId === this.stick.id) this.stick = { id: -1, x: 0, y: 0, dx: 0, dy: 0 }
    if (event.pointerId === this.gaze.id) this.gaze.id = -1
  }
}
