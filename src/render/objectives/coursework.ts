import * as THREE from 'three'
import { FLOOR_HEIGHT, heightAt } from '../../../shared/map/building.ts'
import type { AssignmentView, ObjectiveView, SiteView } from '../../../shared/game/state.ts'
import { MAX_PLAYERS } from '../../../shared/game/rules.ts'
import { registerHeight } from '../../../shared/objectives/registers.ts'
import { fill, strings } from '../../locales/strings.ts'
import { createCanvas, createTexture } from '../engine/canvas.ts'

const SHEET = { width: 0.21, height: 0.15, y: 1.5, pixels: 384 }
const TRAY = { width: 0.34, depth: 0.26, wall: 0.06, thickness: 0.008, tilt: 0.08 }
const TILTS = [0.05, -0.04, 0.02, -0.07, 0.06, -0.02, 0.03]
const { assignment: words } = strings

function drawSheet(context: CanvasRenderingContext2D, { topic, number }: AssignmentView, part: number) {
  const { width, height } = context.canvas
  context.fillStyle = '#d8d6cc'
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#1b1b1d'
  context.textAlign = 'center'
  context.font = '22px Georgia, serif'
  context.fillText(words.courses[topic], width / 2, 62)
  context.font = '34px Georgia, serif'
  context.fillText(fill(words.title, { number }), width / 2, 122, width - 40)
  context.font = 'bold 30px Georgia, serif'
  context.fillText(fill(words.part, { part }), width / 2, 196)
  const fold = context.createLinearGradient(0, height - 26, 0, height)
  fold.addColorStop(0, 'rgba(60, 56, 44, 0)')
  fold.addColorStop(1, 'rgba(60, 56, 44, 0.55)')
  context.fillStyle = fold
  context.fillRect(0, height - 26, width, 26)
}

class Sheet {
  readonly root = new THREE.Group()
  private readonly context: CanvasRenderingContext2D
  private readonly print: THREE.CanvasTexture

  constructor(tilt: number, pin: THREE.Material) {
    const { canvas, context } = createCanvas(SHEET.pixels, Math.round((SHEET.pixels * SHEET.height) / SHEET.width))
    this.context = context
    this.print = createTexture(canvas)
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(SHEET.width, SHEET.height), new THREE.MeshStandardMaterial({ map: this.print, roughness: 0.95, side: THREE.DoubleSide }))
    paper.rotation.set(-0.06, 0, tilt)
    paper.position.set(0, SHEET.y, 0.016)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.007, 10, 8), pin)
    head.position.set(0, SHEET.y + SHEET.height * 0.42, 0.02)
    this.root.add(paper, head)
    this.root.visible = false
  }

  write(view: AssignmentView, part: number) {
    drawSheet(this.context, view, part)
    this.print.needsUpdate = true
  }

  show({ floor, x, z, yaw, state }: SiteView) {
    this.root.visible = state !== 'done'
    this.root.position.set(x, floor * FLOOR_HEIGHT, z)
    this.root.rotation.y = yaw
  }
}

function createTray(material: THREE.Material) {
  const root = new THREE.Group()
  const { width, depth, wall, thickness } = TRAY
  const boards = [[width, thickness, depth, 0, 0, 0], [thickness, wall, depth, -width / 2, wall / 2, 0], [thickness, wall, depth, width / 2, wall / 2, 0], [width, wall, thickness, 0, wall / 2, -depth / 2]]
  for (const [w, h, d, x, y, z] of boards) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)
    board.position.set(x, y + thickness / 2, z)
    root.add(board)
  }
  root.visible = false
  return root
}

export class Coursework {
  readonly root = new THREE.Group()
  private readonly pin = new THREE.MeshStandardMaterial({ color: 0x8e1d14, roughness: 0.4 })
  private readonly sheets = Array.from({ length: MAX_PLAYERS }, (_, index) => new Sheet(TILTS[index % TILTS.length], this.pin))
  private readonly tray = createTray(new THREE.MeshStandardMaterial({ color: 0x23262a, roughness: 0.5 }))
  private readonly pile = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.012, 0.15), new THREE.MeshStandardMaterial({ color: 0xbdbab0, roughness: 0.95 }))
  private objective = -1

  constructor() {
    this.pile.position.y = 0.016
    this.pile.rotation.y = TRAY.tilt
    this.tray.add(this.pile)
    this.root.add(this.tray, ...this.sheets.map(({ root }) => root))
  }

  show(objective: ObjectiveView | null) {
    const view = objective?.assignment
    const tray = objective?.sites.find(({ kind }) => kind === 'tray')
    const pages = objective?.sites.filter(({ kind }) => kind === 'page') ?? []
    this.tray.visible = tray !== undefined
    this.sheets.forEach((sheet, index) => {
      if (pages[index]) sheet.show(pages[index])
      else sheet.root.visible = false
    })
    if (!objective || !view || !tray) return
    this.tray.position.set(tray.x, heightAt(tray.floor, tray.x, tray.z) + registerHeight(tray), tray.z)
    this.tray.rotation.y = tray.yaw
    this.pile.visible = tray.state === 'done'
    if (objective.id === this.objective) return
    this.objective = objective.id
    pages.forEach((_, index) => this.sheets[index].write(view, index + 1))
  }
}
