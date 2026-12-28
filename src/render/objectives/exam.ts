import * as THREE from 'three'
import type { Point } from '../../../shared/common/math.ts'
import { clamp } from '../../../shared/common/math.ts'
import { FLOOR_HEIGHT } from '../../../shared/map/building.ts'
import { type Grade, type ObjectiveView, grades } from '../../../shared/game/state.ts'
import { GRADING_HALL, blackboard, marks, protocolSite, teacherDesk } from '../../../shared/objectives/grades.ts'
import { strings } from '../../locales/strings.ts'
import { createDrawing } from '../engine/canvas.ts'
import { HAND, writeLetter } from '../engine/fonts.ts'

const MARKS = { pixels: 192, size: 0.62, lift: 0.012, glow: 0.1 }
const PROTOCOL = { width: 0.44, depth: 0.31, pixels: 512, tilt: 0.09 }
const SHADOW = { width: 1.5, height: 1.85, pixels: 256, before: 0.075, edge: 2.7, fade: 2.5 }
const FLOOR = GRADING_HALL.floor * FLOOR_HEIGHT

function drawChalk(context: CanvasRenderingContext2D, grade: string, x: number, size: number) {
  context.save()
  context.translate(x, 0)
  context.strokeStyle = context.fillStyle = '#e6e3d8'
  context.lineWidth = size * 0.035
  context.strokeRect(size * 0.1, size * 0.1, size * 0.8, size * 0.8)
  writeLetter(context, grade, size / 2, size * 0.76, size)
  context.globalCompositeOperation = 'destination-out'
  for (let speck = 0; speck < 900; speck++) context.fillRect((speck * 97.3) % size, (speck * 41.7 + speck ** 2 * 0.13) % size, 1.5 + (speck % 3), 1)
  context.restore()
}

function createMarks() {
  const { context, texture } = createDrawing(MARKS.pixels * grades.length, MARKS.pixels)
  grades.forEach((grade, index) => drawChalk(context, grade, index * MARKS.pixels, MARKS.pixels))
  const material = new THREE.MeshStandardMaterial({ map: texture, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: MARKS.glow, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  return marks.map(({ x, z }, index) => {
    const print = new THREE.PlaneGeometry(MARKS.size, MARKS.size).rotateX(-Math.PI / 2)
    const { uv } = print.attributes
    for (let i = 0; i < uv.count; i++) uv.setX(i, (index + uv.getX(i)) / grades.length)
    const mark = new THREE.Mesh(print, material)
    mark.position.set(x, FLOOR + MARKS.lift, z)
    mark.rotation.y = blackboard.yaw
    return mark
  })
}

class Protocol {
  readonly root = new THREE.Group()
  private readonly page = createDrawing(PROTOCOL.pixels, Math.round((PROTOCOL.pixels * PROTOCOL.depth) / PROTOCOL.width))
  private signed = -1

  constructor() {
    const book = new THREE.Mesh(new THREE.BoxGeometry(PROTOCOL.width + 0.02, 0.016, PROTOCOL.depth + 0.02), new THREE.MeshStandardMaterial({ color: 0x2a1210, roughness: 0.8 }))
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(PROTOCOL.width, PROTOCOL.depth).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: this.page.texture, roughness: 0.95 }))
    const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.14, 8).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8e1d14, roughness: 0.4 }))
    book.position.y = 0.008
    paper.position.y = 0.018
    pen.position.set(0.1, 0.023, 0.09)
    pen.rotation.y = 0.5
    this.root.add(book, paper, pen)
    this.root.position.set(protocolSite.x, FLOOR + teacherDesk.height, teacherDesk.z)
    this.root.rotation.y = protocolSite.yaw + PROTOCOL.tilt
  }

  write(signed: number, rounds: number) {
    if (signed === this.signed) return
    this.signed = signed
    const { context, texture } = this.page
    const { width, height } = context.canvas
    context.fillStyle = '#d5d1c2'
    context.fillRect(0, 0, width, height)
    context.fillStyle = '#1b1b1d'
    context.font = `52px ${HAND}`
    context.textAlign = 'center'
    context.fillText(strings.grades.protocol, width / 2, 54)
    const gap = (height - 110) / Math.max(rounds, 1)
    for (let row = 0; row < rounds; row++) this.rule(110 + gap * (row + 0.6), row < signed)
    texture.needsUpdate = true
  }

  private rule(y: number, isSigned: boolean) {
    const { context } = this.page
    context.fillStyle = 'rgba(30, 30, 34, 0.7)'
    context.fillRect(60, y, 392, 2)
    if (!isSigned) return
    context.strokeStyle = '#8e1d14'
    context.lineWidth = 5
    context.beginPath()
    for (let x = 90; x < 400; x += 6) context.lineTo(x, y - 14 + Math.sin(x * 0.19) * 15 + Math.sin(x * 0.071) * 9)
    context.stroke()
  }
}

function drawFigure(context: CanvasRenderingContext2D, width: number, height: number) {
  context.clearRect(0, 0, width, height)
  const light = context.createRadialGradient(width / 2, height * 0.45, width * 0.2, width / 2, height * 0.45, width * 0.5)
  light.addColorStop(0, 'rgba(168, 160, 138, 0.62)')
  light.addColorStop(1, 'rgba(168, 160, 138, 0)')
  context.fillStyle = light
  context.fillRect(0, 0, width, height)
  context.filter = 'blur(6px)'
  context.fillStyle = '#050403'
  context.beginPath()
  context.ellipse(width / 2, height * 0.24, width * 0.09, height * 0.1, 0, 0, Math.PI * 2)
  context.roundRect(width * 0.24, height * 0.36, width * 0.52, height * 0.8, width * 0.14)
  context.fill()
  context.filter = 'none'
}

class Shadow {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private readonly drawing = createDrawing(SHADOW.pixels, Math.round((SHADOW.pixels * SHADOW.height) / SHADOW.width))
  private grade: Grade | null = null

  constructor() {
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(SHADOW.width, SHADOW.height), new THREE.MeshBasicMaterial({ map: this.drawing.texture, transparent: true, depthWrite: false, opacity: 0 }))
    this.mesh.rotation.y = blackboard.yaw
    this.mesh.visible = false
  }

  show(dt: number, grade: Grade | null, caster: Point | undefined) {
    const { material, position } = this.mesh
    material.opacity = clamp(material.opacity + (grade ? dt : -dt) * SHADOW.fade, 0, 1)
    this.mesh.visible = material.opacity > 0
    if (!grade || !caster) return
    if (grade !== this.grade) this.draw(grade)
    const across = { x: Math.cos(blackboard.yaw), z: -Math.sin(blackboard.yaw) }
    const aside = clamp((caster.x - blackboard.x) * across.x + (caster.z - blackboard.z) * across.z, -SHADOW.edge, SHADOW.edge)
    position.set(blackboard.x + across.x * aside + Math.sin(blackboard.yaw) * SHADOW.before, FLOOR + blackboard.y + SHADOW.height / 2, blackboard.z + across.z * aside + Math.cos(blackboard.yaw) * SHADOW.before)
  }

  private draw(grade: Grade) {
    this.grade = grade
    const { context, texture } = this.drawing
    const { width, height } = context.canvas
    drawFigure(context, width, height)
    context.fillStyle = context.strokeStyle = '#c21a10'
    writeLetter(context, grade, width / 2, height * 0.78, width * 0.72)
    texture.needsUpdate = true
  }
}

export class Exam {
  readonly root = new THREE.Group()
  private readonly marks = createMarks()
  private readonly protocol = new Protocol()
  private readonly shadow = new Shadow()

  constructor() {
    this.root.add(...this.marks, this.protocol.root, this.shadow.mesh)
    this.show(0, null, undefined)
  }

  show(dt: number, objective: ObjectiveView | null, self: Point | undefined) {
    const view = objective?.grades ?? null
    this.protocol.root.visible = view !== null
    for (const mark of this.marks) mark.visible = view?.isOpen ?? false
    if (view) this.protocol.write(view.round, view.rounds)
    this.shadow.show(dt, view?.shadow ?? null, self)
  }
}
