import * as THREE from 'three'
import { strings } from '../../../locales/strings.ts'
import { clamp, distance } from '../../../../shared/common/math.ts'
import { type Prop, props } from '../../../../shared/map/furniture/furniture.ts'
import type { OddityView } from '../../../../shared/oddities/oddity.ts'
import { createCanvas, createTexture } from '../../engine/canvas.ts'
import { DOTS, MONO, typefaces } from '../../engine/fonts.ts'
import type { Act, Glow } from './act.ts'
import { at, getFloorLevel } from '../../engine/shapes.ts'

const PAGES = 44
const PAGE_RATE = 2.6
const OUTLET = at(0.18, 1.035, 0.36)

const near = (view: OddityView, model: Prop['model']) =>
  props.filter((prop) => prop.model === model && prop.floor === view.floor).sort((a, b) => distance(a, view) - distance(b, view))[0]

function pageTexture() {
  const { canvas, context } = createCanvas(256, 362)
  const texture = createTexture(canvas)
  const print = () => {
    context.fillStyle = '#cfccc0'
    context.fillRect(0, 0, 256, 362)
    context.fillStyle = '#15120f'
    context.textAlign = 'center'
    context.font = `900 62px ${DOTS}`
    strings.printer.title.forEach((line, index) => context.fillText(line, 128, 84 + index * 58, 220))
    context.font = `13px ${MONO}`
    for (let row = 0; row < 9; row++) context.fillText(strings.printer.body, 128 + Math.sin(row * 9) * 5, 190 + row * 17, 226)
    context.fillStyle = 'rgba(10,8,8,0.35)'
    for (let x = 0; x < 256; x += 37) context.fillRect(x, 0, 2 + (x % 5), 362)
    texture.needsUpdate = true
  }
  void typefaces.then(print)
  return texture
}

export class Printer implements Act {
  readonly root = new THREE.Group()
  readonly glow: Glow = { position: at(0, 0, 0), color: 0xdfe8d8, intensity: 0, distance: 6 }
  private readonly pages: THREE.InstancedMesh
  private readonly bar: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private view: OddityView | null = null
  private since = 0

  constructor() {
    const sheet = new THREE.PlaneGeometry(0.21, 0.297, 1, 4).rotateX(-Math.PI / 2)
    const { position } = sheet.attributes
    for (let i = 0; i < position.count; i++) position.setY(i, (position.getZ(i) * 2.4) ** 2 * 0.09)
    sheet.computeVertexNormals()
    this.pages = new THREE.InstancedMesh(sheet, new THREE.MeshStandardMaterial({ map: pageTexture(), roughness: 0.95, side: THREE.DoubleSide }), PAGES)
    this.pages.frustumCulled = false
    this.bar = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe8fff0 }))
    this.root.add(this.pages, this.bar)
    this.root.visible = false
  }

  show(view: OddityView | null) {
    if (view && view.id !== this.view?.id) {
      const prop = near(view, 'printer')
      this.root.position.set(prop.x, getFloorLevel(prop.floor) + prop.y, prop.z)
      this.root.rotation.y = prop.yaw
      this.root.updateMatrixWorld()
      this.glow.position.copy(this.root.localToWorld(at(0, 1.45, 0.3)))
      this.since = 0
    }
    if (view?.phase === 'run' && this.view?.phase !== 'run') this.since = 0
    this.view = view
    this.root.visible = view !== null
    if (!view) this.glow.intensity = 0
  }

  update(dt: number) {
    const { view } = this
    if (!view) return
    const running = view.phase === 'run'
    if (view.phase !== 'wake' && (running || !this.since)) this.since += running ? dt : 30
    const printed = view.phase === 'wake' ? 0 : Math.min(PAGES, this.since * PAGE_RATE)
    const matrix = new THREE.Matrix4()
    const turn = new THREE.Quaternion()
    const angle = new THREE.Euler(0, 0, 0, 'YXZ')
    const spot = at(0, 0, 0)
    this.pages.count = Math.ceil(printed)
    for (let i = 0; i < this.pages.count; i++) {
      const age = (printed - i) / PAGE_RATE
      const fall = clamp((age - 0.38) / 0.85, 0, 1)
      const [spread, aside, spin] = [Math.sin(i * 12.99), Math.sin(i * 78.23), Math.sin(i * 37.7)]
      const slide = Math.min(1, age / 0.38)
      spot.set(OUTLET.x + spread * 0.75 * fall, (OUTLET.y - 0.02) * (1 - fall * fall) + 0.012 + i * 0.0011, OUTLET.z - 0.12 + slide * 0.2 + (0.2 + (aside + 1) * 0.42) * fall)
      const flutter = Math.sin(fall * Math.PI)
      angle.set(flutter * (0.9 + spin * 0.6), spin * 2.8 * fall, flutter * aside * 0.8)
      this.pages.setMatrixAt(i, matrix.compose(spot, turn.setFromEuler(angle), at(1, 1, 1)))
    }
    this.pages.instanceMatrix.needsUpdate = true
    const lit = running || view.phase === 'wake'
    const sweep = (this.since * 1.3 + view.progress) % 1
    this.bar.visible = lit
    this.bar.position.set(-0.3 + sweep * 0.6, 1.124, -0.04)
    this.glow.intensity = lit ? 1.1 + Math.sin(sweep * Math.PI) * 1.3 : 0
  }
}
