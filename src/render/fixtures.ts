import * as THREE from 'three'
import { FLOOR_HEIGHT, MACHINE } from '../../shared/building.ts'
import { BREAKER } from '../../shared/rules.ts'

export class MachineFace {
  readonly root = new THREE.Group()
  readonly mouth = new THREE.Vector3()
  private readonly canvas = document.createElement('canvas')
  private readonly texture: THREE.CanvasTexture
  private readonly screen: THREE.MeshBasicMaterial
  private readonly ring: THREE.MeshBasicMaterial
  private shown = ''

  constructor() {
    this.canvas.width = 256
    this.canvas.height = 160
    this.texture = new THREE.CanvasTexture(this.canvas)
    this.texture.colorSpace = THREE.SRGBColorSpace
    this.screen = new THREE.MeshBasicMaterial({ map: this.texture })
    this.ring = new THREE.MeshBasicMaterial({ color: 0x38e07a })
    const dark = new THREE.MeshStandardMaterial({ color: 0x0a0b0c, roughness: 0.5 })
    const yellow = new THREE.MeshStandardMaterial({ map: this.banner(), roughness: 0.5 })
    const front = 0.38
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.set(x, y, front + z)
      this.root.add(mesh)
      return mesh
    }
    add(new THREE.PlaneGeometry(0.96, 0.3), yellow, 0, 1.77, 0.002)
    add(new THREE.BoxGeometry(0.5, 0.33, 0.02), dark, 0, 1.4, 0.004)
    add(new THREE.PlaneGeometry(0.44, 0.275), this.screen, 0, 1.4, 0.016)
    add(new THREE.CircleGeometry(0.1, 32), new THREE.MeshBasicMaterial({ color: 0x010101 }), 0, 1.02, 0.004)
    add(new THREE.TorusGeometry(0.115, 0.018, 10, 40), dark, 0, 1.02, 0.008)
    add(new THREE.RingGeometry(0.135, 0.145, 40), this.ring, 0, 1.02, 0.004)
    add(new THREE.BoxGeometry(0.34, 0.03, 0.012), dark, 0, 0.72, 0.004)
    add(new THREE.PlaneGeometry(0.8, 0.45), new THREE.MeshStandardMaterial({ color: 0x3a3c3b, roughness: 0.7 }), 0, 0.38, 0.002)
    this.root.position.set(MACHINE.x, 0, MACHINE.z)
    this.root.rotation.y = MACHINE.yaw
    this.root.updateMatrixWorld(true)
    this.root.localToWorld(this.mouth.set(0, 1.02, front))
    this.show('0 / 0', true)
  }

  private banner() {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = 160
    const context = canvas.getContext('2d')!
    context.fillStyle = '#d8b021'
    context.fillRect(0, 0, 512, 160)
    context.fillStyle = '#17150c'
    context.font = '900 128px Arial, sans-serif'
    context.textAlign = 'center'
    context.fillText('PANT', 256, 126)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }

  show(text: string, powered: boolean) {
    const next = powered ? text : ''
    this.ring.color.set(powered ? 0x38e07a : 0x0a120d)
    if (next === this.shown) return
    this.shown = next
    const context = this.canvas.getContext('2d')!
    context.fillStyle = next ? '#0c2417' : '#020303'
    context.fillRect(0, 0, 256, 160)
    context.fillStyle = '#9dffc4'
    context.font = `700 ${next.length > 8 ? 34 : 70}px "Courier New", monospace`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(next, 128, 82, 236)
    this.texture.needsUpdate = true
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
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const context = canvas.getContext('2d')!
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
    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.2), new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.6 }))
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
