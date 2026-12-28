import * as THREE from 'three'
import { TAU } from '../../../shared/common/math.ts'
import { heightAt } from '../../../shared/map/building.ts'
import type { ObjectiveView, RollView } from '../../../shared/game/state.ts'
import { registerHeight } from '../../../shared/objectives/registers.ts'
import { strings } from '../../locales/strings.ts'
import { createCanvas, createTexture } from '../engine/canvas.ts'
import { HAND } from '../engine/fonts.ts'
import { nameOnRoll } from './nameOnRoll.ts'

const SHEET = { width: 1024, height: 720 }
const SPREAD = { width: 0.46, depth: 0.32, segments: 28 }
const COVER = { width: 0.24, height: 0.028, depth: 0.33 }
const TOP = 128
const ROW = 38
const FIRST_NAME = 78
const COLUMNS = [34, 70, 300, 336, 372, 408, 444, 480, 544, 580, 616, 652, 688, 724, 760, 796, 990]
const DAYS = COLUMNS.slice(2, -2).filter((x) => x !== 480)
const INK = { blue: '#15224c', red: '#8f120e', rule: 'rgba(96, 58, 52, 0.55)', print: '#2b2320' }

function pageGeometry() {
  const { width, depth, segments } = SPREAD
  const geometry = new THREE.PlaneGeometry(width, depth, segments, 1).rotateX(-Math.PI / 2)
  const { position } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const out = Math.abs(position.getX(i)) / (width / 2)
    position.setY(i, 0.006 + 0.017 * Math.sqrt(Math.sin(Math.PI * Math.min(1, 0.03 + out * 0.9))))
  }
  geometry.computeVertexNormals()
  return geometry
}

function drawPaper(context: CanvasRenderingContext2D) {
  const { width, height } = SHEET
  context.fillStyle = '#cfc2a0'
  context.fillRect(0, 0, width, height)
  for (let i = 0; i < 90; i++) {
    context.fillStyle = `rgba(110, 72, 34, ${0.015 + (i % 5) * 0.008})`
    context.beginPath()
    context.arc((i * 337) % width, (i * 211) % height, 4 + ((i * 53) % 46), 0, TAU)
    context.fill()
  }
  const gutter = context.createLinearGradient(width / 2 - 50, 0, width / 2 + 50, 0)
  gutter.addColorStop(0, 'rgba(40, 24, 12, 0)')
  gutter.addColorStop(0.5, 'rgba(40, 24, 12, 0.7)')
  gutter.addColorStop(1, 'rgba(40, 24, 12, 0)')
  context.fillStyle = gutter
  context.fillRect(width / 2 - 50, 0, 100, height)
}

function drawForm(context: CanvasRenderingContext2D) {
  const { height } = SHEET
  context.fillStyle = INK.print
  context.font = '600 27px Georgia, serif'
  context.fillText(strings.roll.heading, 150, 62)
  context.strokeStyle = INK.rule
  context.lineWidth = 1.5
  context.beginPath()
  for (const x of COLUMNS) {
    context.moveTo(x, TOP - 38)
    context.lineTo(x, height - 40)
  }
  for (let y = TOP; y < height - 40; y += ROW) for (const [from, to] of [[34, 480], [544, 990]]) {
    context.moveTo(from, y)
    context.lineTo(to, y)
  }
  context.stroke()
}

function drawTick(context: CanvasRenderingContext2D, x: number, y: number) {
  context.beginPath()
  context.moveTo(x - 9, y - 12)
  context.lineTo(x - 3, y - 4)
  context.lineTo(x + 10, y - 24)
  context.stroke()
}

const getLineHeight = (index: number) => TOP + (index + 1) * ROW - 8

function writeName(context: CanvasRenderingContext2D, roll: RollView, index: number, ink: string, size: number) {
  context.fillStyle = ink
  context.font = `${size}px ${HAND}`
  context.fillText(`${index + 1}`, 42, getLineHeight(index), 24)
  context.fillText(nameOnRoll(roll, index), FIRST_NAME, getLineHeight(index), 216)
  context.strokeStyle = ink
  context.strokeText(nameOnRoll(roll, index), FIRST_NAME, getLineHeight(index), 216)
}

function drawRoll(context: CanvasRenderingContext2D, roll: RollView) {
  const last = roll.total - 1
  context.lineWidth = 2
  for (let index = 0; index < last; index++) {
    writeName(context, roll, index, INK.blue, 36)
    DAYS.filter((_, day) => (index * 5 + day * 3) % 7 > 1).forEach((x) => drawTick(context, x + 18, getLineHeight(index)))
  }
  context.strokeStyle = INK.red
  for (let index = 0; index < roll.index; index++) drawTick(context, 893, getLineHeight(index))
  if (roll.index >= last) writeName(context, roll, last, INK.red, 44)
}

export class Register {
  readonly root = new THREE.Group()
  private readonly open = new THREE.Group()
  private readonly closed = new THREE.Group()
  private readonly context: CanvasRenderingContext2D
  private readonly page: THREE.CanvasTexture
  private written = ''

  constructor() {
    const { canvas, context } = createCanvas(SHEET.width, SHEET.height)
    this.context = context
    this.page = createTexture(canvas)
    const cloth = new THREE.MeshStandardMaterial({ color: 0x4a1512, roughness: 0.85 })
    const paper = new THREE.MeshStandardMaterial({ map: this.page, color: 0x858585, roughness: 0.95 })
    const block = new THREE.MeshStandardMaterial({ color: 0xb9ab88, roughness: 0.95 })
    const add = (group: THREE.Group, geometry: THREE.BufferGeometry, material: THREE.Material, y: number, x = 0, z = 0) => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.set(x, y, z)
      mesh.receiveShadow = true
      group.add(mesh)
      return mesh
    }
    add(this.open, new THREE.BoxGeometry(SPREAD.width + 0.02, 0.005, SPREAD.depth + 0.014), cloth, 0.0025)
    add(this.open, pageGeometry(), paper, 0)
    const pen = add(this.open, new THREE.CylinderGeometry(0.0042, 0.0042, 0.14, 8), cloth, 0.005, 0.02, SPREAD.depth / 2 + 0.03)
    pen.rotation.set(0, 0.3, Math.PI / 2, 'YXZ')
    add(this.closed, new THREE.BoxGeometry(COVER.width, COVER.height, COVER.depth), cloth, COVER.height / 2)
    add(this.closed, new THREE.BoxGeometry(COVER.width, COVER.height * 0.7, COVER.depth), block, COVER.height / 2, 0.003).scale.z = 0.985
    add(this.closed, new THREE.BoxGeometry(0.12, 0.002, 0.07), block, COVER.height, 0, -0.06)
    this.root.add(this.open, this.closed)
    this.root.visible = false
  }

  show(objective: ObjectiveView | null) {
    const site = objective?.sites.find(({ kind }) => kind === 'register')
    this.root.visible = site !== undefined
    if (!site || !objective?.roll) return
    const { roll } = objective
    this.root.position.set(site.x, heightAt(site.floor, site.x, site.z) + registerHeight(site), site.z)
    this.root.rotation.y = site.yaw
    this.open.visible = roll.isOpen
    this.closed.visible = !roll.isOpen
    const key = `${objective.id} ${roll.index} ${roll.names.join()}`
    if (!roll.isOpen || key === this.written) return
    this.written = key
    drawPaper(this.context)
    drawForm(this.context)
    drawRoll(this.context, roll)
    this.page.needsUpdate = true
  }
}
