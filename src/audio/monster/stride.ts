import { distance } from '../../../shared/common/math.ts'
import type { Listener } from '../engine/places.ts'

export class Stride {
  private readonly length: number
  private walked = 0

  constructor(length: number) {
    this.length = length
  }

  complete(from: Listener | null, to: Listener) {
    if (from?.floor !== to.floor) return false
    this.walked += Math.min(this.length, distance(to, from))
    if (this.walked < this.length) return false
    this.walked -= this.length
    return true
  }
}
