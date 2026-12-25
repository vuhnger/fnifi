import * as THREE from 'three'
import { strings } from '../../../locales/strings.ts'
import { TAU } from '../../../../shared/common/math.ts'
import type { OddityView } from '../../../../shared/oddities/oddity.ts'
import { DOTS, HAND, MONO } from '../../engine/fonts.ts'
import { Screen } from './screen.ts'
import type { Act, Glow } from './act.ts'
import { at, ease, flicker } from '../../engine/shapes.ts'

export class Projector implements Act {
  readonly root = new THREE.Group()
  readonly glow: Glow = { position: at(0, 0, 0), color: 0xa9c6d6, intensity: 0, distance: 12 }
  private readonly screen = new Screen()
  private view: OddityView | null = null
  private since = 0

  constructor() {
    this.root.add(...this.screen.meshes)
    this.root.visible = false
  }

  show(view: OddityView | null) {
    if (view && view.id !== this.view?.id) {
      const spot = this.screen.hang(view)
      if (spot) this.glow.position.copy(spot)
      this.draw(view.variant)
      this.since = 0
    }
    this.view = view
    this.root.visible = view !== null
    if (!view) this.glow.intensity = 0
  }

  private draw(variant: number) {
    const { context } = this.screen
    this.screen.wipe()
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    if (variant === 0) {
      context.font = `600 78px ${MONO}`
      context.fillText(strings.projector.task, 512, 130)
      context.font = `110px ${HAND}`
      context.fillText(strings.projector.question, 512, 262, 900)
    } else if (variant === 1) {
      context.font = `900 104px ${DOTS}`
      context.fillText(strings.projector.signal, 512, 205)
    } else {
      context.beginPath()
      context.ellipse(512, 92, 26, 37, 0.12, 0, TAU)
      context.fill()
      context.beginPath()
      context.moveTo(494, 122)
      context.bezierCurveTo(440, 134, 448, 210, 432, 330)
      context.lineTo(446, 332)
      context.lineTo(472, 214)
      context.lineTo(476, 410)
      context.lineTo(552, 410)
      context.lineTo(552, 214)
      context.lineTo(592, 268)
      context.lineTo(604, 258)
      context.bezierCurveTo(576, 160, 576, 136, 530, 122)
      context.fill()
      context.lineWidth = 6
      for (const x of [612, 780]) {
        context.beginPath()
        context.arc(x, 340, 62, 0, TAU)
        context.stroke()
      }
      context.beginPath()
      context.moveTo(612, 340)
      context.lineTo(642, 262)
      context.lineTo(748, 256)
      context.lineTo(682, 340)
      context.lineTo(642, 262)
      context.moveTo(780, 340)
      context.lineTo(742, 232)
      context.lineTo(716, 232)
      context.stroke()
    }
    context.textAlign = 'left'
    this.screen.changed()
  }

  update(dt: number, time: number) {
    if (!this.view) return
    this.since += dt
    const power = flicker(time, this.view.id * 3) * ease(this.since / 0.6)
    this.screen.shine(power, time, this.view.variant === 1 ? 0.3 : 0.05, power * 0.8)
    this.glow.intensity = power * 7
  }
}
