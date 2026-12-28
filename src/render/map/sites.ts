import * as THREE from 'three'
import { CEILING_HEIGHT, FLOOR_HEIGHT } from '../../../shared/map/building.ts'
import type { ObjectiveView, SiteKind, SiteState, SiteView } from '../../../shared/game/state.ts'
import type { Shutter } from '../../../shared/map/world.ts'
import { createTerminalDesk } from '../objects/terminal.ts'
import { createCanvas, createTexture, createTilingTexture } from '../engine/canvas.ts'
import { Coursework } from '../objectives/coursework.ts'
import { Register } from './register.ts'

const loose = ['load', 'register', 'seat', 'glass', 'page', 'tray', 'protocol'] as const
type StandingKind = Exclude<SiteKind, (typeof loose)[number]>
type StandingSite = SiteView & { kind: StandingKind }

const isStanding = (site: SiteView): site is StandingSite => !loose.some((kind) => kind === site.kind)

const lights: Record<SiteState, number> = { idle: 0xffa63d, held: 0xfff0c8, engaged: 0x7ce08a, waiting: 0x8a2a1c, denied: 0xff3420, done: 0x2c5a34 }

type Part = [width: number, height: number, depth: number, x: number, y: number, z: number, tone: 'steel' | 'dark' | 'red' | 'cream']
const bodies: Record<Exclude<StandingKind, 'desk'>, Part[]> = {
  switch: [[0.34, 0.46, 0.13, 0, 1.35, 0.065, 'steel'], [0.09, 0.2, 0.12, 0, 1.33, 0.17, 'red']],
  clock: [[0.3, 0.42, 0.16, 0, 1.45, 0.08, 'cream'], [0.18, 0.02, 0.05, 0, 1.31, 0.17, 'dark']],
  terminal: [[0.56, 0.4, 0.08, 0, 1.5, 0.04, 'dark'], [0.46, 0.03, 0.17, 0, 1.2, 0.09, 'steel']],
  keypad: [[0.17, 0.26, 0.045, 0, 1.4, 0.022, 'steel'], ...Array.from({ length: 12 }, (_, key): Part => [0.032, 0.026, 0.014, (key % 3) * 0.042 - 0.042, 1.41 - Math.floor(key / 3) * 0.036, 0.05, 'dark'])],
  release: [[0.15, 0.22, 0.06, 0, 1.3, 0.03, 'cream'], [0.07, 0.07, 0.03, 0, 1.28, 0.072, 'red']],
  safe: [[0.62, 0.7, 0.42, 0, 0.35, 0.21, 'dark'], [0.55, 0.62, 0.02, 0, 0.35, 0.43, 'steel'], [0.03, 0.2, 0.05, 0.19, 0.36, 0.46, 'cream']],
  crank: [[0.26, 0.34, 0.16, 0, 1.15, 0.08, 'steel'], [0.05, 0.05, 0.12, 0, 1.15, 0.2, 'dark'], [0.05, 0.26, 0.04, 0, 1.05, 0.26, 'steel'], [0.05, 0.05, 0.14, 0, 0.94, 0.33, 'red']],
  phone: [[0.24, 0.32, 0.1, 0, 1.4, 0.05, 'dark'], [0.07, 0.27, 0.07, -0.07, 1.41, 0.13, 'dark'], [0.11, 0.12, 0.02, 0.05, 1.36, 0.105, 'cream']],
}

class Device {
  readonly root = new THREE.Group()
  private readonly lamp = new THREE.MeshBasicMaterial()
  private readonly screen: THREE.CanvasTexture | null = null
  private written = ''

  constructor(kind: StandingKind, tones: Record<Part[6], THREE.Material>) {
    if (kind === 'desk') this.root.add(createTerminalDesk())
    const parts = kind === 'desk' ? [] : bodies[kind]
    for (const [width, height, depth, x, y, z, tone] of parts) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), tones[tone])
      mesh.position.set(x, y, z)
      this.root.add(mesh)
    }
    const top = kind === 'desk' ? 1 : Math.max(...parts.map((part) => part[4] + part[1] / 2))
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), this.lamp)
    bulb.position.set(0, top + 0.035, 0.05)
    this.root.add(bulb)
    if (kind === 'terminal') {
      this.screen = createTexture(createCanvas(256, 176).canvas)
      const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.34), new THREE.MeshBasicMaterial({ map: this.screen }))
      glass.position.set(0, 1.5, 0.082)
      this.root.add(glass)
    }
  }

  show({ state }: SiteView, code: string | null, time: number) {
    const blink = state === 'idle' ? 0.45 + 0.55 * Math.max(0, Math.sin(time * 3)) : 1
    this.lamp.color.setHex(lights[state]).multiplyScalar(blink)
    const text = (state === 'engaged' && code) || '????'
    if (!this.screen || text === this.written) return
    this.written = text
    const canvas = this.screen.image as HTMLCanvasElement
    const context = canvas.getContext('2d')!
    context.fillStyle = '#07110b'
    context.fillRect(0, 0, 256, 176)
    context.fillStyle = '#a6e0b2'
    context.font = '900 76px "Doto Variable", monospace'
    context.textAlign = 'center'
    context.fillText(text, 128, 112)
    this.screen.needsUpdate = true
  }
}

function slats() {
  const { canvas, context } = createCanvas(64, 64)
  context.fillStyle = '#7d8084'
  context.fillRect(0, 0, 64, 12)
  context.fillRect(0, 32, 64, 12)
  context.fillStyle = '#4c4f53'
  context.fillRect(0, 9, 64, 4)
  context.fillRect(0, 41, 64, 4)
  context.fillRect(0, 0, 5, 64)
  context.fillRect(32, 0, 5, 64)
  return createTilingTexture(canvas)
}

export class Sites {
  readonly root = new THREE.Group()
  private readonly devices = new Map<string, Device>()
  private readonly grilles = new THREE.Group()
  private readonly register = new Register()
  private readonly coursework = new Coursework()
  private readonly tones = {
    steel: new THREE.MeshStandardMaterial({ color: 0x74787c, roughness: 0.45, metalness: 0.7 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.6 }),
    red: new THREE.MeshStandardMaterial({ color: 0x8e1d14, roughness: 0.5 }),
    cream: new THREE.MeshStandardMaterial({ color: 0xb9b09a, roughness: 0.7 }),
  }
  private readonly grille = new THREE.MeshStandardMaterial({ map: slats(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.6 })
  private shutters = ''
  private objective = -1

  constructor() {
    const sample = new THREE.Mesh(new THREE.PlaneGeometry(), this.grille)
    sample.visible = false
    const desk = createTerminalDesk()
    desk.visible = false
    this.root.add(this.grilles, sample, desk, this.register.root, this.coursework.root)
  }

  private deviceAt({ id, kind, floor, x, z, yaw }: StandingSite) {
    const key = `${kind}${id}`
    const known = this.devices.get(key)
    if (known) return known
    const device = new Device(kind, this.tones)
    device.root.position.set(x, floor * FLOOR_HEIGHT, z)
    device.root.rotation.y = yaw
    this.devices.set(key, device)
    this.root.add(device.root)
    return device
  }

  sync(objective: ObjectiveView | null, shutters: Shutter[], time: number) {
    if ((objective?.id ?? -1) !== this.objective) {
      this.objective = objective?.id ?? -1
      for (const { root } of this.devices.values()) this.root.remove(root)
      this.devices.clear()
    }
    this.register.show(objective)
    this.coursework.show(objective)
    for (const site of objective?.sites.filter(isStanding) ?? []) {
      this.deviceAt(site).show(site, objective!.code, time)
    }
    const key = JSON.stringify(shutters)
    if (key === this.shutters) return
    this.shutters = key
    for (const mesh of this.grilles.children) (mesh as THREE.Mesh).geometry.dispose()
    this.grilles.clear()
    for (const { floor, x1, z1, x2, z2 } of shutters) {
      const width = Math.hypot(x2 - x1, z2 - z1)
      const geometry = new THREE.PlaneGeometry(width, CEILING_HEIGHT)
      const uv = geometry.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * width * 4, uv.getY(i) * CEILING_HEIGHT * 4)
      const mesh = new THREE.Mesh(geometry, this.grille)
      mesh.position.set((x1 + x2) / 2, floor * FLOOR_HEIGHT + CEILING_HEIGHT / 2, (z1 + z2) / 2)
      mesh.rotation.y = -Math.atan2(z2 - z1, x2 - x1)
      this.grilles.add(mesh)
    }
  }
}
