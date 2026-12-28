import * as THREE from 'three'
import { type Grade, grades } from '../../../shared/game/state.ts'
import { createCanvas, createTexture } from '../engine/canvas.ts'
import { writeLetter } from '../engine/fonts.ts'
import type { Wearer } from './wearer.ts'

const SHEET = { width: 0.24, height: 0.32, pixels: 192, tilt: 0.07, glow: 0.1 }
const CELLS = grades.length + 1
const INK = '#a3120d'

function drawPaper(context: CanvasRenderingContext2D, width: number, height: number) {
  context.fillStyle = '#d3cfc0'
  context.fillRect(0, 0, width, height)
  context.fillStyle = 'rgba(70, 72, 84, 0.4)'
  for (let y = 26; y < height - 14; y += 15) context.fillRect(20, y, width - 40 - ((y * 7) % 50), 2)
}

function drawGrade(context: CanvasRenderingContext2D, grade: Grade, width: number, height: number) {
  context.strokeStyle = context.fillStyle = INK
  context.lineWidth = 9
  context.beginPath()
  context.ellipse(width / 2, height / 2, width * 0.42, height * 0.36, -0.12, 0.2, Math.PI * 2 + 0.5)
  context.stroke()
  writeLetter(context, grade, width / 2, height * 0.72, height * 0.92)
}

function drawStrokes(context: CanvasRenderingContext2D, width: number, height: number) {
  context.strokeStyle = INK
  context.lineWidth = 13
  context.lineJoin = 'round'
  context.beginPath()
  for (let turn = 0; turn < 22; turn++) context.lineTo(width * (turn % 2 ? 0.88 : 0.1) + ((turn * 13) % 9), height * (0.14 + turn * 0.034) + ((turn * 29) % 21))
  context.stroke()
}

function createPrints() {
  const { canvas, context } = createCanvas(SHEET.pixels * CELLS, (SHEET.pixels * SHEET.height) / SHEET.width)
  for (let cell = 0; cell < CELLS; cell++) {
    context.save()
    context.translate(cell * SHEET.pixels, 0)
    drawPaper(context, SHEET.pixels, canvas.height)
    if (cell < grades.length) drawGrade(context, grades[cell], SHEET.pixels, canvas.height)
    else drawStrokes(context, SHEET.pixels, canvas.height)
    context.restore()
  }
  const map = createTexture(canvas)
  return new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: SHEET.glow, roughness: 0.95 })
}

function createPaper(cell: number) {
  const paper = new THREE.PlaneGeometry(SHEET.width, SHEET.height, 6, 1)
  const { uv, position } = paper.attributes
  for (let i = 0; i < uv.count; i++) {
    uv.setX(i, (cell + uv.getX(i)) / CELLS)
    position.setZ(i, -((position.getX(i) / SHEET.width) ** 2) * 0.07)
  }
  paper.computeVertexNormals()
  return paper
}

export class GradeSheet {
  readonly mesh: THREE.Mesh
  private static prints: THREE.Material | null = null
  private static papers: THREE.BufferGeometry[] = []
  private wearer: Wearer | null = null

  constructor() {
    GradeSheet.prints ??= createPrints()
    if (GradeSheet.papers.length === 0) GradeSheet.papers = Array.from({ length: CELLS }, (_, cell) => createPaper(cell))
    this.mesh = new THREE.Mesh(GradeSheet.papers[0], GradeSheet.prints)
    this.mesh.rotation.set(0, Math.PI, SHEET.tilt)
    this.mesh.visible = false
  }

  show(wearer: Wearer | null, grade: Grade | null | undefined) {
    this.mesh.visible = wearer !== null && grade !== undefined
    if (!wearer || grade === undefined) return
    this.mesh.geometry = GradeSheet.papers[grade === null ? grades.length : grades.indexOf(grade)]
    if (wearer !== this.wearer) this.pin(wearer)
  }

  private pin(wearer: Wearer) {
    this.wearer = wearer
    wearer.pinOnBack(this.mesh)
  }
}
