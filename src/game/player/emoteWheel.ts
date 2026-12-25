import { TAU } from '../../../shared/common/math.ts'
import { type Emote, emotes } from '../../../shared/player/emotes.ts'

export const WHEEL_RADIUS = 90
export const WHEEL_SLICE = TAU / emotes.length
const REST_RADIUS = 30

export class EmoteWheel {
  pointer: { x: number; y: number } | null = null

  get pointed(): Emote | null {
    if (!this.pointer) return null
    const { x, y } = this.pointer
    if (Math.hypot(x, y) < REST_RADIUS) return null
    return emotes[Math.round((Math.atan2(y, x) + Math.PI) / WHEEL_SLICE) % emotes.length]
  }

  open() {
    this.pointer = { x: 0, y: 0 }
  }

  move(dx: number, dy: number) {
    if (!this.pointer) return
    const [x, y] = [this.pointer.x + dx, this.pointer.y + dy]
    const scale = Math.min(1, WHEEL_RADIUS / Math.hypot(x, y))
    this.pointer = { x: x * scale, y: y * scale }
  }

  close() {
    const { pointed } = this
    this.pointer = null
    return pointed
  }
}
