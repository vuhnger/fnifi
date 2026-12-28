import * as THREE from 'three'
import { type Floor, heightAt } from '../../../../shared/map/building.ts'
import { strings } from '../../../locales/strings.ts'
import { TAU, approach, clamp, distance } from '../../../../shared/common/math.ts'
import { type OddityView, ROBOT_SCARF, ROBOT_TRAIL } from '../../../../shared/oddities/oddity.ts'
import { smear } from '../../map/decor/art.ts'
import type { Assets } from '../../engine/assets.ts'
import { createCanvas, createTexture } from '../../engine/canvas.ts'
import { DOTS } from '../../engine/fonts.ts'
import { Portrait } from './portrait.ts'
import type { Act } from './act.ts'
import { at, ease, flicker, merged, painted, rod, slab, getTurn } from '../../engine/shapes.ts'

const SHELL = 0x8f948e
const RUBBER = 0x141414
const STEEL = 0x5d6062
const WIDE = 320
const TALL = 200
const MARKS = 140
const MARK_STEP = 0.22
const LINKS = 13
const LINK = 0.12
const LAMP = at(0, 0.74, 0.31)

function shellGeometry() {
  const side = new THREE.Shape()
  side.moveTo(-0.36, 0.2)
  side.lineTo(-0.36, 0.72)
  side.quadraticCurveTo(-0.35, 0.8, -0.26, 0.8)
  side.lineTo(-0.06, 0.78)
  side.quadraticCurveTo(0.14, 0.72, 0.3, 0.46)
  side.quadraticCurveTo(0.37, 0.4, 0.37, 0.32)
  side.lineTo(0.37, 0.2)
  side.closePath()
  const geometry = new THREE.ExtrudeGeometry(side, { depth: 0.46, bevelSize: 0.03, bevelThickness: 0.035, bevelSegments: 3, curveSegments: 6 })
  return painted(geometry.rotateY(-Math.PI / 2).translate(0.23, 0, 0), SHELL)
}

function soil(geometry: THREE.BufferGeometry) {
  const { position, color } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
    const blotch = 0.5 + 0.5 * Math.sin(x * 23 + z * 9) * Math.sin(y * 17 - z * 13)
    const low = 1 - ease((y - 0.12) / 0.55)
    const dirt = Math.min(0.85, low * (0.45 + blotch * 0.5) + blotch * 0.14)
    color.setXYZ(i, color.getX(i) * (1 - dirt * 0.78), color.getY(i) * (1 - dirt * 0.93), color.getZ(i) * (1 - dirt * 0.95))
  }
  return geometry
}

function bodyGeometry() {
  const parts = [
    shellGeometry(),
    slab(RUBBER, -0.31, 0.07, -0.39, 0.31, 0.2, 0.4),
    slab(RUBBER, -0.2, 0.8, -0.34, 0.2, 0.815, -0.08),
    slab(STEEL, -0.268, 0.44, -0.22, -0.262, 0.47, 0.12),
    slab(STEEL, 0.262, 0.44, -0.22, 0.268, 0.47, 0.12),
    rod(STEEL, at(-0.17, 0.78, -0.3), at(-0.17, 1.06, -0.24), 0.013),
    rod(STEEL, at(0.17, 0.78, -0.3), at(0.17, 1.06, -0.24), 0.013),
    rod(STEEL, at(-0.29, 0.9, -0.4), at(0.29, 0.9, -0.4), 0.014),
    rod(STEEL, at(-0.29, 0.9, -0.4), at(-0.2, 0.74, -0.34), 0.012),
    rod(STEEL, at(0.29, 0.9, -0.4), at(0.2, 0.74, -0.34), 0.012),
    rod(STEEL, at(0, 0.58, 0.2), at(0, 0.72, 0.24), 0.011),
    rod(RUBBER, at(0, 0.74, 0.19), LAMP.clone().setZ(0.3), 0.03, 0.045, 16),
    rod(RUBBER, at(0.24, 0.62, -0.38), at(0.27, 0.12, -0.46), 0.022),
    slab(RUBBER, -0.37, 0.005, -0.5, 0.37, 0.06, -0.465),
    slab(STEEL, -0.34, 0.06, -0.5, 0.34, 0.085, -0.46),
  ]
  for (const side of [-1, 1]) parts.push(rod(RUBBER, at(side * 0.24, 0.1, -0.18), at(side * 0.315, 0.1, -0.18), 0.1, 0.1, 18))
  for (let strand = 0; strand < 14; strand++) {
    const x = -0.26 + strand * 0.037
    parts.push(rod(0x0c0806, at(x, 0.12, 0.36), at(x + Math.sin(strand * 7) * 0.09, 0.006, 0.5 + Math.sin(strand * 3.3) * 0.08), 0.0035, 0.001, 4))
  }
  return soil(merged(parts))
}

function brushGeometry() {
  const parts = [rod(STEEL, at(0, 0.05, 0), at(0, 0.09, 0), 0.05, 0.05, 12)]
  for (let i = 0; i < 40; i++) {
    const angle = (i / 40) * TAU
    parts.push(rod(i % 5 ? 0x2a1712 : 0x4a1510, at(Math.cos(angle) * 0.04, 0.06, Math.sin(angle) * 0.04), at(Math.cos(angle + 0.3) * 0.17, 0.006, Math.sin(angle + 0.3) * 0.17), 0.006, 0.009, 4))
  }
  return merged(parts)
}

function halo() {
  const { canvas, context } = createCanvas(64, 64)
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, 'rgba(255,238,205,1)')
  gradient.addColorStop(0.12, 'rgba(255,214,150,0.55)')
  gradient.addColorStop(0.4, 'rgba(255,190,110,0.12)')
  gradient.addColorStop(1, 'rgba(255,180,100,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 64, 64)
  return createTexture(canvas)
}

class Display {
  readonly mesh: THREE.Mesh
  private readonly context: CanvasRenderingContext2D
  private readonly texture: THREE.Texture
  private readonly material: THREE.MeshBasicMaterial
  private drawn = ''

  constructor() {
    const { canvas, context } = createCanvas(WIDE, TALL)
    this.context = context
    this.texture = createTexture(canvas)
    this.material = new THREE.MeshBasicMaterial({ map: this.texture })
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.25), this.material)
  }

  draw(view: OddityView, time: number) {
    const beat = view.phase === 'speak' ? Math.floor(time * 7) : 0
    const key = `${view.id} ${view.phase} ${beat} ${view.line ?? ''}`
    this.material.color.setScalar(view.phase === 'off' ? 0.04 : view.phase === 'roll' ? 0.5 : 0.85 * (0.85 + flicker(time) * 0.15))
    if (key === this.drawn) return
    this.drawn = key
    const { context } = this
    context.fillStyle = '#0b0f10'
    context.fillRect(0, 0, WIDE, TALL)
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    if (view.phase === 'speak') this.speak(strings.robot.lines[view.line ?? 0], beat)
    else if (view.phase !== 'off') this.idle()
    context.fillStyle = 'rgba(0,0,0,0.28)'
    for (let y = 0; y < TALL; y += 4) context.fillRect(0, y, WIDE, 1.6)
    this.texture.needsUpdate = true
  }

  private idle() {
    const { context } = this
    context.fillStyle = '#a9b7b4'
    context.font = `900 46px ${DOTS}`
    strings.robot.idle.forEach((line, index) => context.fillText(line, WIDE / 2, 74 + index * 50, 290))
  }

  private speak(text: string, beat: number) {
    const { context } = this
    const words = text.split(' ')
    const rows = words.reduce<string[]>((lines, word) => {
      const last = lines.at(-1)
      if (last !== undefined && `${last} ${word}`.length <= 13) lines[lines.length - 1] = `${last} ${word}`
      else lines.push(word)
      return lines
    }, [])
    context.font = `900 44px ${DOTS}`
    rows.forEach((row, index) => {
      const y = TALL / 2 + (index - (rows.length - 1) / 2) * 46
      const slip = Math.sin(beat * 12.9 + index * 4) > 0.55 ? Math.sin(beat * 78) * 16 : 0
      context.fillStyle = 'rgba(190,40,28,0.75)'
      context.fillText(row, WIDE / 2 + slip + 4, y + 2, 300)
      context.fillStyle = '#e4e8e0'
      context.fillText(row, WIDE / 2 - slip * 0.4, y, 300)
    })
  }
}

class Ribbon {
  readonly mesh: THREE.Mesh
  private readonly position: THREE.BufferAttribute
  private readonly along: THREE.BufferAttribute

  constructor(points: number, material: THREE.Material) {
    const geometry = new THREE.BufferGeometry()
    this.position = new THREE.BufferAttribute(new Float32Array(points * 6), 3)
    this.along = new THREE.BufferAttribute(new Float32Array(points * 4), 2)
    const index: number[] = []
    for (let i = 0; i < points - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3)
    geometry.setAttribute('position', this.position)
    geometry.setAttribute('uv', this.along)
    geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(points * 6).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
    geometry.setIndex(index)
    this.mesh = new THREE.Mesh(geometry, material)
    this.mesh.frustumCulled = false
  }

  lay(points: THREE.Vector3[], widthOf: (index: number) => number, start = 0) {
    points.forEach((point, index) => {
      const before = points[Math.max(0, index - 1)]
      const after = points[Math.min(points.length - 1, index + 1)]
      const length = distance(before, after) || 1
      const across = widthOf(index) / 2
      const [sideX, sideZ] = [((after.z - before.z) / length) * across, (-(after.x - before.x) / length) * across]
      this.position.setXYZ(index * 2, point.x + sideX, point.y, point.z + sideZ)
      this.position.setXYZ(index * 2 + 1, point.x - sideX, point.y, point.z - sideZ)
      this.along.setXY(index * 2, (start + index) * 0.14, 0)
      this.along.setXY(index * 2 + 1, (start + index) * 0.14, 1)
    })
    this.position.needsUpdate = this.along.needsUpdate = true
    this.mesh.geometry.setDrawRange(0, Math.max(0, points.length - 1) * 6)
  }
}

export class Robot implements Act {
  readonly root = new THREE.Group()
  private readonly beam = new THREE.Group()
  readonly lamp = new THREE.SpotLight(0xffd49a, 0, 13, 0.5, 0.75, 1.5)
  private readonly machine = new THREE.Group()
  private readonly brushes: THREE.Mesh[]
  private readonly display = new Display()
  private readonly portrait = new Portrait(0.4, 0.25)
  private stared = 0
  private readonly glass: THREE.MeshBasicMaterial
  private readonly halo: THREE.Sprite
  private readonly wet: Ribbon
  private readonly scarf: Ribbon
  private readonly links = Array.from({ length: LINKS }, () => at(0, 0, 0))
  private marks: THREE.Vector3[] = []
  private laid = 0
  private view: OddityView | null = null
  private floor: Floor = 0

  constructor() {
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.12 })
    this.glass = new THREE.MeshBasicMaterial({ color: 0xfff1cf })
    const glass = new THREE.Mesh(new THREE.CircleGeometry(0.04, 20), this.glass)
    glass.position.copy(LAMP).setZ(0.302)
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
    this.halo.position.copy(LAMP).setZ(0.36)
    const brush = brushGeometry()
    this.brushes = [-0.17, 0.17].map((x) => {
      const mesh = new THREE.Mesh(brush, paint)
      mesh.position.set(x, 0, 0.36)
      return mesh
    })
    const frame = new THREE.Mesh(merged([slab(RUBBER, -0.225, -0.15, -0.035, 0.225, 0.15, -0.003)]), paint)
    const face = new THREE.Group()
    this.portrait.mesh.position.z = 0.002
    face.add(frame, this.display.mesh, this.portrait.mesh)
    face.position.set(0, 1.12, -0.2)
    face.rotation.x = -0.24
    this.machine.add(new THREE.Mesh(bodyGeometry(), paint), glass, this.halo, face, ...this.brushes)
    this.beam.add(this.lamp, this.lamp.target)
    this.lamp.position.copy(LAMP).setZ(0.34)
    this.lamp.target.position.set(0, 0.1, 4.6)
    const streaks = smear()
    streaks.wrapS = THREE.RepeatWrapping
    this.wet = new Ribbon(MARKS, new THREE.MeshStandardMaterial({ map: streaks, color: new THREE.Color(3.4, 1.15, 0.95), roughness: 0.5, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
    this.scarf = new Ribbon(LINKS, new THREE.MeshStandardMaterial({ color: 0x3f0e0c, roughness: 0.96, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }))
    this.root.add(this.machine, this.beam, this.wet.mesh, this.scarf.mesh)
    this.machine.visible = this.wet.mesh.visible = this.scarf.mesh.visible = false
  }

  prepare(renderer: THREE.WebGLRenderer, assets: Assets) {
    this.portrait.take(renderer, assets)
  }

  show(view: OddityView | null) {
    if (view && view.id !== this.view?.id) this.arrive(view)
    if (view?.id !== this.view?.id || view?.phase !== this.view?.phase) this.stared = 0
    this.view = view
    this.machine.visible = view !== null
    this.wet.mesh.visible = this.marks.length > 1
    this.scarf.mesh.visible = view !== null && (view.variant & ROBOT_SCARF) > 0
    if (!view) this.lamp.intensity = 0
  }

  private arrive(view: OddityView) {
    this.floor = view.floor
    this.machine.position.set(view.x, heightAt(view.floor, view.x, view.z), view.z)
    this.machine.rotation.y = view.yaw
    this.marks = []
    this.wet.lay([], () => 0)
    this.links.forEach((link, index) => link.copy(this.behind(0.5 + index * LINK)))
  }

  private behind(distance: number) {
    const { position, rotation } = this.machine
    return at(position.x - Math.sin(rotation.y) * distance, position.y + 0.014, position.z - Math.cos(rotation.y) * distance)
  }

  private follow(view: OddityView, dt: number) {
    const { position, rotation } = this.machine
    if (view.floor !== this.floor || distance(view, position) > 3) this.arrive(view)
    const blend = approach(dt, 11)
    position.x += (view.x - position.x) * blend
    position.z += (view.z - position.z) * blend
    position.y = heightAt(view.floor, position.x, position.z)
    rotation.y += getTurn(rotation.y, view.yaw) * blend
  }

  private drip() {
    const tail = this.behind(0.48)
    const last = this.marks.at(-1)
    if (last && last.distanceTo(tail) < MARK_STEP) return
    this.marks.push(tail)
    this.laid++
    if (this.marks.length > MARKS) this.marks.shift()
    this.wet.lay(this.marks, (index) => 0.58 * Math.min(1, index / 6) * (0.86 + Math.sin((this.laid + index - this.marks.length) * 1.3) * 0.12), this.laid - this.marks.length)
  }

  private drag() {
    this.links[0].copy(this.behind(0.47)).y += 0.045
    for (let i = 1; i < LINKS; i++) {
      const [leader, link] = [this.links[i - 1], this.links[i]]
      const pull = Math.min(1, LINK / (distance(leader, link) || LINK))
      link.set(leader.x + (link.x - leader.x) * pull, this.machine.position.y + 0.022 + Math.max(0, 0.03 - i * 0.012), leader.z + (link.z - leader.z) * pull)
    }
    const folded = this.links.map((link, index) => link.clone().setY(link.y + (0.5 + 0.5 * Math.sin(index * 2.4)) * 0.022))
    this.scarf.lay(folded, (index) => 0.17 + Math.sin(index * 1.9) * 0.035 + (index > LINKS - 3 ? 0.04 : 0))
  }

  update(dt: number, time: number, eye: THREE.Vector3) {
    const { view, machine } = this
    if (!view) return
    this.follow(view, dt)
    const dead = view.phase === 'off'
    const rolling = view.phase === 'roll'
    const power = dead ? 0 : (0.72 + 0.28 * flicker(time * 0.6, 4)) * (view.phase === 'speak' ? 0.35 + 0.65 * flicker(time * 2, 1) : 1)
    this.brushes.forEach((brush, index) => (brush.rotation.y += dt * (rolling ? 9 : view.phase === 'speak' ? 1.4 : 0) * (index ? -1 : 1)))
    machine.rotation.z = rolling ? Math.sin(time * 27) * 0.003 : 0
    this.lamp.intensity = power * 16
    this.beam.position.copy(machine.position)
    this.beam.rotation.copy(machine.rotation)
    this.glass.color.setRGB(2.4, 1.95, 1.3).multiplyScalar(power + 0.02)
    const local = machine.worldToLocal(eye.clone())
    const facing = Math.max(0, local.clone().sub(this.halo.position).normalize().z)
    const reach = local.length()
    this.halo.scale.setScalar(0.34 + Math.min(0.9, reach * 0.04))
    this.halo.material.opacity = power * facing ** 1.5 * 0.85 * Math.exp(-reach * 0.012)
    this.display.draw(view, time)
    this.stared += dt
    const flash = view.phase === 'speak' && Math.sin(this.stared * 5.1) > 0.94
    const seen = view.phase === 'notice' ? ease(this.stared * 0.9) : flash ? 1.3 : 0
    this.portrait.shine(seen, time, flash ? 1 : ease(this.stared / 6), clamp(local.x / Math.max(0.5, local.z), -1, 1))
    if (view.variant & ROBOT_TRAIL) this.drip()
    if (view.variant & ROBOT_SCARF) this.drag()
  }
}
