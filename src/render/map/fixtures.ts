import * as THREE from 'three'
import { type Floor, FLOOR_HEIGHT, LOTTERY_BUTTON, MACHINES, isMachineOn } from '../../../shared/map/building.ts'
import { BREAKER, towerMachineOn } from '../../../shared/game/rules.ts'
import { nameFloor } from '../../../shared/map/shapes.ts'
import { fill, strings } from '../../locales/strings.ts'
import { createCanvas, createDrawing, createTexture } from '../engine/canvas.ts'
import { mergeGeometries } from '../engine/geometry.ts'

const FLOORS_IN_VIEW = 2

function drawDisplay({ context, texture }: ReturnType<typeof createDrawing>, text: string) {
  context.fillStyle = text ? '#0c2417' : '#020303'
  context.fillRect(0, 0, 256, 160)
  context.fillStyle = '#9dffc4'
  context.font = `700 ${text.length > 8 ? 34 : 70}px "Courier New", monospace`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(text, 128, 82, 236)
  texture.needsUpdate = true
}

const PANEL = { width: 0.24, height: 0.34, pixels: 1000, returnSide: -0.055, ticketSide: 0.055 }

function drawPanel({ context, texture }: ReturnType<typeof createDrawing>, prize: number) {
  const { width, height } = context.canvas
  context.fillStyle = '#8f1512'
  context.fillRect(0, 0, width, height)
  context.fillStyle = '#f3ead2'
  context.textAlign = 'center'
  context.font = '900 38px Arial, sans-serif'
  context.fillText(strings.signs.lottery.title, width / 2, 62, width - 24)
  context.font = '700 21px Arial, sans-serif'
  for (const [label, side] of [[strings.signs.lottery.return, PANEL.returnSide], [strings.signs.lottery.ticket, PANEL.ticketSide]] as const) context.fillText(label, width / 2 + side * PANEL.pixels, 238, 100)
  context.fillText(strings.signs.lottery.price, width / 2, 284, width - 24)
  context.fillText(fill(strings.signs.lottery.odds, { prize }), width / 2, 314, width - 24)
  texture.needsUpdate = true
}

export class MachineFaces {
  readonly root = new THREE.Group()
  readonly mouths: THREE.Vector3[]
  private readonly display = createDrawing(256, 160)
  private readonly pointer = createDrawing(256, 160)
  private readonly fronts: THREE.Group[]
  private readonly lights: THREE.Group[]
  private readonly ring = new THREE.MeshBasicMaterial()
  private readonly pointers: THREE.Group[]
  private readonly panels: THREE.Group[]
  private readonly panel = createDrawing(PANEL.width * PANEL.pixels, PANEL.height * PANEL.pixels)
  private readonly buttons = { return: new THREE.MeshBasicMaterial(), ticket: new THREE.MeshBasicMaterial() }
  private prize = 0
  private elsewhere = ''
  private shown = ''

  constructor() {
    this.fronts = MACHINES.map(({ floor, x, z, yaw }) => {
      const group = new THREE.Group()
      group.position.set(x, floor * FLOOR_HEIGHT, z)
      group.rotation.y = yaw
      group.translateZ(0.38)
      group.updateMatrixWorld()
      return group
    })
    this.root.add(...this.fronts)
    this.mouths = this.fronts.map((group) => group.localToWorld(new THREE.Vector3(0, 1.02, 0)))
    const addGroups = () => this.fronts.map((front) => {
      const group = new THREE.Group()
      front.add(group)
      return group
    })
    this.lights = addGroups()
    this.pointers = addGroups()
    this.panels = addGroups()
    const addMeshes = (groups: THREE.Group[], material: THREE.Material, geometry: THREE.BufferGeometry) => groups.forEach((group) => group.add(new THREE.Mesh(geometry, material)))
    addMeshes(this.fronts, new THREE.MeshStandardMaterial({ map: this.banner(), roughness: 0.5 }), new THREE.PlaneGeometry(0.96, 0.3).translate(0, 1.77, 0.002))
    const trim = [
      new THREE.BoxGeometry(0.5, 0.33, 0.02).translate(0, 1.4, 0.004),
      new THREE.TorusGeometry(0.115, 0.018, 10, 40).translate(0, 1.02, 0.008),
      new THREE.BoxGeometry(0.34, 0.03, 0.012).translate(0, 0.72, 0.004),
    ]
    addMeshes(this.fronts, new THREE.MeshStandardMaterial({ color: 0x0a0b0c, roughness: 0.5 }), mergeGeometries(trim.map((geometry) => ({ geometry, matrix: new THREE.Matrix4() }))))
    addMeshes(this.fronts, new THREE.MeshBasicMaterial({ color: 0x010101 }), new THREE.CircleGeometry(0.1, 32).translate(0, 1.02, 0.004))
    addMeshes(this.fronts, new THREE.MeshStandardMaterial({ color: 0x3a3c3b, roughness: 0.7 }), new THREE.PlaneGeometry(0.8, 0.45).translate(0, 0.38, 0.002))
    const screen = new THREE.PlaneGeometry(0.44, 0.275).translate(0, 1.4, 0.016)
    addMeshes(this.lights, new THREE.MeshBasicMaterial({ map: this.display.texture }), screen)
    addMeshes(this.pointers, new THREE.MeshBasicMaterial({ map: this.pointer.texture }), screen)
    addMeshes(this.lights, this.ring, new THREE.RingGeometry(0.135, 0.145, 40).translate(0, 1.02, 0.004))
    this.addPanels(addMeshes)
    this.show('0 / 0', true)
    this.offerTickets(0)
  }

  private addPanels(addMeshes: (groups: THREE.Group[], material: THREE.Material, geometry: THREE.BufferGeometry) => void) {
    const { side, y } = LOTTERY_BUTTON
    const middle = side - PANEL.ticketSide
    const places = { return: middle + PANEL.returnSide, ticket: side }
    addMeshes(this.panels, new THREE.MeshStandardMaterial({ map: this.panel.texture, roughness: 0.45 }), new THREE.PlaneGeometry(PANEL.width, PANEL.height).translate(middle, y, 0.012))
    const rims = Object.values(places).map((x) => ({ geometry: new THREE.CylinderGeometry(0.034, 0.038, 0.02, 24).rotateX(Math.PI / 2).translate(x, y, 0.02), matrix: new THREE.Matrix4() }))
    addMeshes(this.panels, new THREE.MeshStandardMaterial({ color: 0x0a0b0c, roughness: 0.4 }), mergeGeometries(rims))
    for (const name of ['return', 'ticket'] as const) addMeshes(this.panels, this.buttons[name], new THREE.CylinderGeometry(0.024, 0.026, 0.02, 24).rotateX(Math.PI / 2).translate(places[name], y, 0.032))
  }

  offerTickets(prize: number) {
    for (const panel of this.panels) panel.visible = prize > 0
    if (prize === this.prize) return
    this.prize = prize
    drawPanel(this.panel, prize)
  }

  private banner() {
    const { canvas, context } = createCanvas(512, 160)
    context.fillStyle = '#d8b021'
    context.fillRect(0, 0, 512, 160)
    context.fillStyle = '#17150c'
    context.font = '900 128px Arial, sans-serif'
    context.textAlign = 'center'
    context.fillText('PANT', 256, 126)
    return createTexture(canvas)
  }

  setNight(night: number) {
    const machine = towerMachineOn(night)
    this.elsewhere = machine ? fill(strings.signs.floor, { floor: nameFloor(machine.floor) }) : ''
    drawDisplay(this.pointer, this.elsewhere)
    for (const [index, other] of MACHINES.entries()) {
      this.lights[index].visible = isMachineOn(night, other)
      this.pointers[index].visible = !this.lights[index].visible
    }
  }

  showNear(floor: Floor) {
    for (const [index, machine] of MACHINES.entries()) this.fronts[index].visible = Math.abs(machine.floor - floor) <= FLOORS_IN_VIEW
  }

  show(text: string, powered: boolean) {
    const next = powered ? text : ''
    this.ring.color.set(powered ? 0x38e07a : 0x0a120d)
    this.buttons.return.color.set(powered ? 0x2fbf62 : 0x0a120d)
    this.buttons.ticket.color.set(powered ? 0xf4efe0 : 0x1a1916)
    if (next === this.shown) return
    this.shown = next
    drawDisplay(this.display, next)
    drawDisplay(this.pointer, powered ? this.elsewhere : '')
  }
}

export class BreakerBox {
  readonly root = new THREE.Group()
  private readonly lever: THREE.Mesh
  private readonly lamp: THREE.MeshBasicMaterial

  constructor() {
    const casing = new THREE.MeshStandardMaterial({ color: 0x6b7072, roughness: 0.45, metalness: 0.6 })
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.85, 0.16), casing)
    box.castShadow = true
    this.lever = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.26, 0.07), new THREE.MeshStandardMaterial({ color: 0xa3150f, roughness: 0.4 }))
    this.lever.geometry.translate(0, 0.11, 0)
    this.lever.position.set(0.12, 0, 0.1)
    this.lamp = new THREE.MeshBasicMaterial({ color: 0x38e07a })
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.022, 12, 8), this.lamp)
    lamp.position.set(-0.16, 0.26, 0.085)
    const { canvas, context } = createCanvas(128, 128)
    context.fillStyle = '#e0b81c'
    context.strokeStyle = '#111'
    context.lineWidth = 10
    context.lineJoin = 'round'
    context.beginPath()
    context.moveTo(64, 12)
    context.lineTo(118, 112)
    context.lineTo(10, 112)
    context.closePath()
    context.fill()
    context.stroke()
    context.fillStyle = '#111'
    context.beginPath()
    for (const [x, y] of [[72, 38], [46, 76], [62, 76], [54, 102], [84, 66], [67, 66]]) context.lineTo(x, y)
    context.fill()
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshStandardMaterial({ map: createTexture(canvas), transparent: true, roughness: 0.6 }))
    sign.position.set(-0.13, 0, 0.082)
    const conduit = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.2, 8), casing)
    conduit.position.set(0, 1.02, -0.02)
    this.root.add(box, this.lever, lamp, sign, conduit)
    this.root.position.set(BREAKER.x + 0.43, BREAKER.floor * FLOOR_HEIGHT + 1.4, BREAKER.z)
    this.root.rotation.y = -Math.PI / 2
    this.set(true)
  }

  set(on: boolean) {
    this.lever.rotation.x = on ? -0.35 : 2.4
    this.lamp.color.set(on ? 0x38e07a : 0xff2a14)
  }
}
