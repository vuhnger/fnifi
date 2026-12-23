import * as THREE from 'three'
import { FLOOR_HEIGHT, roomById } from '../../../shared/building.ts'
import { MEME_WALL } from '../../../shared/memes.ts'
import { clamp } from '../../../shared/math.ts'
import type { Assets } from '../assets.ts'
import { gloom, sculpt } from '../oddities/figures.ts'

const WIDTH = 384
const HEIGHT = 224
const DEVELOP = 5
const FORGET_SECONDS = 2
const BEHIND = 1.9
const LENS_HEIGHT = 2.15
const MARGIN = 0.35

export class RoomPhoto {
  readonly root = new THREE.Group()
  isLive = false
  private readonly target = new THREE.WebGLRenderTarget(WIDTH, HEIGHT, { type: THREE.HalfFloatType })
  private readonly camera = new THREE.PerspectiveCamera(62, WIDTH / HEIGHT, 0.05, 40)
  private readonly sitter = new THREE.Group()
  private readonly bounds = roomById(MEME_WALL.floor, 'foreningskontoret').rects[0]
  private readonly ahead = new THREE.Vector3()
  private time = 0
  private seenAt = -Infinity

  constructor(assets: Assets, geometry: THREE.BufferGeometry) {
    const print = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: this.target.texture, color: new THREE.Color().setScalar(DEVELOP), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }))
    print.renderOrder = 1
    const { body, head } = sculpt(assets, 'student1', 'idle')
    const cloth = gloom()
    this.sitter.add(new THREE.Mesh(body, cloth), new THREE.Mesh(head, cloth))
    this.sitter.visible = false
    this.root.add(print, this.sitter)
    print.onBeforeRender = (renderer, scene, camera) => {
      const isDue = this.isLive ? this.time - this.seenAt > FORGET_SECONDS : this.seenAt === -Infinity
      this.seenAt = this.time
      if (!isDue) return
      this.aim(camera)
      print.visible = false
      this.sitter.visible = this.isLive
      this.develop(renderer, scene)
      this.sitter.visible = false
      print.visible = true
    }
  }

  update(time: number, isLive: boolean) {
    this.time = time
    if (this.isLive === isLive) return
    this.isLive = isLive
    this.seenAt = -Infinity
  }

  private aim(viewer: THREE.Camera) {
    const floor = MEME_WALL.floor * FLOOR_HEIGHT
    const { x0, x1, z0, z1 } = this.bounds
    if (!this.isLive) {
      this.camera.position.set(x1 - MARGIN, floor + LENS_HEIGHT + 0.4, z1 - MARGIN)
      this.camera.lookAt(x0 + 1, floor + 0.7, z0 + 3)
      return
    }
    viewer.getWorldDirection(this.ahead).setY(0).normalize()
    const { x, z } = viewer.position
    this.sitter.position.set(x, floor, z)
    this.sitter.rotation.y = Math.atan2(this.ahead.x, this.ahead.z)
    this.camera.position.set(clamp(x - this.ahead.x * BEHIND + this.ahead.z * 0.5, x0 + MARGIN, x1 - MARGIN), floor + LENS_HEIGHT, clamp(z - this.ahead.z * BEHIND - this.ahead.x * 0.5, z0 + MARGIN, z1 - MARGIN))
    this.camera.lookAt(x + this.ahead.x, floor + 1.35, z + this.ahead.z)
  }

  private develop(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    const before = renderer.getRenderTarget()
    const { autoUpdate } = renderer.shadowMap
    renderer.shadowMap.autoUpdate = false
    renderer.setRenderTarget(this.target)
    renderer.clear()
    renderer.render(scene, this.camera)
    renderer.setRenderTarget(before)
    renderer.shadowMap.autoUpdate = autoUpdate
  }
}
