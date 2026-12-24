import * as THREE from 'three'
import { FLOOR_HEIGHT, roomById } from '../../../../shared/map/building.ts'
import { MEME_WALL } from '../../../../shared/map/furniture/memes.ts'
import type { Assets } from '../../engine/assets.ts'
import { Photo } from '../../engine/photo.ts'
import { RearView } from '../rearView.ts'
import type { Stage } from '../../engine/stage.ts'

const EXPOSURE = { graded: 5, plain: 1 }
const FORGET_SECONDS = 2
const CORNER = { inset: 0.35, height: 2.55 }

export class RoomPhoto {
  readonly root = new THREE.Group()
  isLive = false
  private readonly photo = new Photo(384, 224)
  private readonly print: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly view: RearView
  private readonly bounds = roomById(MEME_WALL.floor, 'foreningskontoret').rects[0]
  private developed: THREE.Material | null = null
  private isInSight = false
  private time = 0
  private seenAt = -Infinity

  constructor(assets: Assets, geometry: THREE.BufferGeometry) {
    this.print = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: this.photo.blank, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }))
    this.print.renderOrder = 1
    this.print.onBeforeRender = () => (this.isInSight = true)
    this.view = new RearView(assets, this.photo.aspect)
    this.root.add(this.print, this.view.sitter)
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

  shoot(stage: Stage) {
    const { print, view, isInSight } = this
    this.isInSight = false
    if (!isInSight) return
    const isForgotten = this.isLive && this.time - this.seenAt > FORGET_SECONDS
    this.seenAt = this.time
    if (!isForgotten && this.developed === print.material) return
    this.developed = print.material
    this.aim(stage.camera)
    print.visible = false
    view.sitter.visible = this.isLive
    print.material.map = stage.photograph(this.photo, view.camera)
    print.material.color.setScalar(stage.hasEffects ? EXPOSURE.graded : EXPOSURE.plain)
    view.sitter.visible = false
    print.visible = true
  }
}
