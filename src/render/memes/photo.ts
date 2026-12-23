import * as THREE from 'three'
import { FLOOR_HEIGHT, roomById } from '../../../shared/building.ts'
import { MEME_WALL } from '../../../shared/memes.ts'
import type { Assets } from '../assets.ts'
import { RearView } from '../rearView.ts'

const WIDTH = 384
const HEIGHT = 224
const DEVELOP = 5
const FORGET_SECONDS = 2
const CORNER = { inset: 0.35, height: 2.55 }

export class RoomPhoto {
  readonly root = new THREE.Group()
  isLive = false
  private readonly target = new THREE.WebGLRenderTarget(WIDTH, HEIGHT, { type: THREE.HalfFloatType })
  private readonly view: RearView
  private readonly bounds = roomById(MEME_WALL.floor, 'foreningskontoret').rects[0]
  private time = 0
  private seenAt = -Infinity

  constructor(assets: Assets, geometry: THREE.BufferGeometry) {
    const print = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: this.target.texture, color: new THREE.Color().setScalar(DEVELOP), roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }))
    print.renderOrder = 1
    this.view = new RearView(assets, WIDTH / HEIGHT)
    this.root.add(print, this.view.sitter)
    print.onBeforeRender = (renderer, scene, camera) => {
      const isDue = this.isLive ? this.time - this.seenAt > FORGET_SECONDS : this.seenAt === -Infinity
      this.seenAt = this.time
      if (!isDue) return
      this.aim(camera)
      print.visible = false
      this.view.sitter.visible = this.isLive
      this.develop(renderer, scene)
      this.view.sitter.visible = false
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
    if (this.isLive) return this.view.follow(viewer, MEME_WALL.floor, this.bounds)
    const floor = MEME_WALL.floor * FLOOR_HEIGHT
    const { x0, x1, z0, z1 } = this.bounds
    const { camera } = this.view
    camera.position.set(x1 - CORNER.inset, floor + CORNER.height, z1 - CORNER.inset)
    camera.lookAt(x0 + 1, floor + 0.7, z0 + 3)
  }

  private develop(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    const before = renderer.getRenderTarget()
    const { autoUpdate } = renderer.shadowMap
    renderer.shadowMap.autoUpdate = false
    renderer.setRenderTarget(this.target)
    renderer.clear()
    renderer.render(scene, this.view.camera)
    renderer.setRenderTarget(before)
    renderer.shadowMap.autoUpdate = autoUpdate
  }
}
