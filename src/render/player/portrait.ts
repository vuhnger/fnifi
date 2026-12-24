import * as THREE from 'three'
import type { Look } from '../../../shared/player/look.ts'
import type { Cast } from '../characters/character.ts'
import { followEye } from '../engine/displacement.ts'
import { Wearer } from './wearer.ts'

const WIDTH = 480
const HEIGHT = 640
const framings = { figure: { fov: 32, height: 0.91, from: 1.1 }, face: { fov: 13, height: 1.52, from: 1.56 } }

export type Framing = keyof typeof framings

export class Portraits {
  private readonly cast: Cast
  private renderer: THREE.WebGLRenderer | null = null
  private readonly scene = new THREE.Scene()
  private readonly camera = new THREE.PerspectiveCamera()

  constructor(cast: Cast) {
    this.cast = cast
    const key = new THREE.DirectionalLight(0xfff0d8, 3.2)
    key.position.set(1.6, 2.6, 3)
    const rim = new THREE.DirectionalLight(0xb8d0ff, 1.6)
    rim.position.set(-2.5, 2.2, -1.5)
    this.scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x8a8478, 1.5))
  }

  draw(canvas: HTMLCanvasElement, look: Look, framing: Framing) {
    this.renderer ??= this.open()
    const { fov, height, from } = framings[framing]
    const wearer = new Wearer(this.cast, look)
    wearer.root.rotation.y = 0.35
    wearer.play('idle', 0)
    wearer.update(0.1)
    this.scene.add(wearer.root)
    this.camera.fov = fov
    this.camera.aspect = canvas.width / canvas.height
    this.camera.position.set(0, from, 3.4)
    this.camera.lookAt(0, height, 0)
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(canvas.width, canvas.height, false)
    this.renderer.render(this.scene, this.camera)
    canvas.getContext('2d')!.clearRect(0, 0, canvas.width, canvas.height)
    canvas.getContext('2d')!.drawImage(this.renderer.domElement, 0, 0)
    this.scene.remove(wearer.root)
    wearer.dispose()
  }

  close() {
    this.renderer?.dispose()
    this.renderer?.forceContextLoss()
    this.renderer = null
  }

  private open() {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' })
    followEye(renderer.shadowMap)
    renderer.setSize(WIDTH, HEIGHT, false)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    return renderer
  }
}
