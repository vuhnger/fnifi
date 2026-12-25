import * as THREE from 'three'
import type { Hall } from '../../../shared/objectives/halls.ts'
import { screenFor } from '../oddities/pieces/lecture.ts'
import { Beam, Screen } from '../oddities/pieces/screen.ts'

const GLOW = 22

export class LectureScreen {
  readonly root = new THREE.Group()
  private readonly screen = new Screen()
  private readonly beam = new Beam()
  private readonly glow = new THREE.PointLight(0xa9c6d6, 0, 20)
  private hall: Hall | null = null

  constructor() {
    this.root.add(this.screen.mesh, this.beam.mesh, this.glow)
    this.root.visible = false
  }

  get surface() {
    return this.screen.mesh
  }

  hang(hall: Hall | null) {
    if (hall === this.hall) return
    this.hall = hall
    this.root.visible = hall !== null
    this.glow.intensity = 0
    if (!hall) return
    this.screen.wipe()
    this.glow.position.copy(screenFor(hall, this.screen, this.beam, true)!)
  }

  draw(paint: (context: CanvasRenderingContext2D) => void) {
    this.screen.wipe()
    paint(this.screen.context)
    this.screen.changed()
  }

  shine(power: number, time: number, tear: number) {
    this.screen.shine(power, time, tear)
    this.beam.shine(power, time)
    this.glow.intensity = power * GLOW
  }
}
