import * as THREE from 'three'
import { TAU } from '../../../../shared/common/math.ts'
import { type Floor, FLOOR_HEIGHT, WALL_THICKNESS } from '../../../../shared/map/building.ts'
import { LIFT_PANEL, liftButtons, liftDoorOn, liftFloors } from '../../../../shared/objects/lift.ts'
import { DOOR_HEIGHT, nameFloor } from '../../../../shared/map/shapes.ts'
import type { LiftView } from '../../../../shared/game/state.ts'
import { createCanvas, createTexture } from '../../engine/canvas.ts'
import { mergeGeometries } from '../../engine/geometry.ts'

const PIXELS_PER_METRE = 600
const [WIDTH, HEIGHT] = [LIFT_PANEL.width * PIXELS_PER_METRE, LIFT_PANEL.height * PIXELS_PER_METRE]
const CALL_SIZE = 72
const PANEL = { x: 0, y: 0, width: WIDTH, height: HEIGHT }
const READOUT = { x: 24, y: 20, width: WIDTH - 48, height: 104 }
const CALL = { x: 0, y: HEIGHT, width: CALL_SIZE, height: CALL_SIZE * 2 }
const BUTTON_RADIUS = 31
const SIGHT = 16
const GROUND_DOOR = liftDoorOn(0)!

function createPlate({ x, y, width, height }: typeof PANEL, yaw: number, at: [number, number, number]) {
  const geometry = new THREE.PlaneGeometry(width / PIXELS_PER_METRE, height / PIXELS_PER_METRE)
  const uv = geometry.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * width) / WIDTH, 1 - (y + (1 - uv.getY(i)) * height) / (HEIGHT + CALL.height))
  return { geometry, matrix: new THREE.Matrix4().makeRotationY(yaw).setPosition(...at) }
}

function createPlates() {
  const landing = GROUND_DOOR.x + WALL_THICKNESS / 2 + 0.01
  return mergeGeometries([
    createPlate(PANEL, Math.PI, [LIFT_PANEL.x, LIFT_PANEL.y, LIFT_PANEL.z - 0.01]),
    createPlate(READOUT, Math.PI / 2, [landing, DOOR_HEIGHT + 0.3, GROUND_DOOR.z]),
    createPlate(CALL, Math.PI / 2, [landing, 1.1, GROUND_DOOR.z - GROUND_DOOR.width / 2 - 0.25]),
  ])
}

export class LiftPanels {
  readonly root: THREE.Mesh
  private readonly context: CanvasRenderingContext2D
  private readonly texture: THREE.CanvasTexture
  private shown = ''

  constructor() {
    const { canvas, context } = createCanvas(WIDTH, HEIGHT + CALL.height)
    this.context = context
    this.texture = createTexture(canvas)
    this.root = new THREE.Mesh(createPlates(), new THREE.MeshBasicMaterial({ map: this.texture }))
    this.show({ floor: 0, stops: [] }, true, [])
  }

  move(floor: Floor, x: number) {
    this.root.visible = liftDoorOn(floor) !== undefined && Math.abs(x - GROUND_DOOR.x) < SIGHT
    this.root.position.y = floor * FLOOR_HEIGHT
  }

  show({ floor, stops }: LiftView, powered: boolean, doorLocked: boolean[]) {
    const open = powered ? liftFloors.filter((entry) => !doorLocked[liftDoorOn(entry)!.id]) : []
    const next = `${floor} ${stops} ${powered} ${open}`
    if (next === this.shown) return
    this.shown = next
    const { context } = this
    context.fillStyle = '#23262a'
    context.fillRect(0, 0, WIDTH, HEIGHT + CALL.height)
    context.fillStyle = '#050403'
    context.fillRect(READOUT.x, READOUT.y, READOUT.width, READOUT.height)
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    if (powered) this.write(nameFloor(floor), WIDTH / 2, READOUT.y + READOUT.height / 2, 92, '#ff5a2a')
    for (const button of liftButtons) this.drawButton(button, powered && stops.includes(button.floor), open.includes(button.floor))
    this.drawRing(CALL_SIZE / 2, CALL.y + CALL_SIZE, stops.length > 0 ? '#ff5a2a' : '#8f8a7c')
    this.texture.needsUpdate = true
  }

  private drawButton({ floor, right, up }: (typeof liftButtons)[number], isChosen: boolean, isOpen: boolean) {
    const [x, y] = [WIDTH / 2 + right * PIXELS_PER_METRE, HEIGHT / 2 - up * PIXELS_PER_METRE]
    this.drawRing(x, y, isChosen ? '#ff5a2a' : isOpen ? '#8f8a7c' : '#33363a')
    this.write(nameFloor(floor), x, y + 2, 34, isChosen ? '#ff8a5c' : isOpen ? '#d8d2c2' : '#44474b')
  }

  private drawRing(x: number, y: number, color: string) {
    this.context.beginPath()
    this.context.arc(x, y, BUTTON_RADIUS, 0, TAU)
    this.context.fillStyle = '#121416'
    this.context.fill()
    this.context.lineWidth = 5
    this.context.strokeStyle = color
    this.context.stroke()
  }

  private write(text: string, x: number, y: number, size: number, color: string) {
    this.context.font = `700 ${size}px Arial, sans-serif`
    this.context.fillStyle = color
    this.context.fillText(text, x, y)
  }
}
