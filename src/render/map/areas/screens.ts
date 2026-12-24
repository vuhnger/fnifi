import * as THREE from 'three'
import { type Floor, type Rect, type Room, contains, roomAt, rooms } from '../../../../shared/map/building.ts'
import { props } from '../../../../shared/map/furniture/furniture.ts'
import type { Assets } from '../../engine/assets.ts'
import { mergeGeometries } from '../../engine/geometry.ts'
import { screenAt, screenGeometry } from '../monitors.ts'
import { Photo } from '../../engine/photo.ts'
import { RearView } from '../rearView.ts'
import type { Stage } from '../../engine/stage.ts'

const WAIT_SECONDS = 14
const SHOW_SECONDS = 6
const FRAME_SECONDS = 0.35
const EXPOSURE = { graded: 2.6, plain: 0.5 }

export class ScreenCue {
  private readonly shown = new Set<string>()
  private room: string | null = null
  private stay = 0

  setNight() {
    this.shown.clear()
    this.room = null
  }

  update(dt: number, room: string | null, isCalm: boolean) {
    if (room !== this.room) {
      if (this.isShowing) this.shown.add(this.room!)
      this.room = room
      this.stay = 0
    }
    if (!room || this.shown.has(room) || (!isCalm && !this.isShowing)) return
    this.stay += dt
    if (this.stay > WAIT_SECONDS + SHOW_SECONDS) this.shown.add(room)
  }

  get isShowing() {
    return this.room !== null && !this.shown.has(this.room) && this.stay >= WAIT_SECONDS
  }
}

const isComputerRoom = (room: Room | null): room is Room => room?.kind === 'terminal'

const createScreens = (id: string) =>
  mergeGeometries(props.filter(({ room, model }) => room === id && model === 'monitor').map((prop) => ({ geometry: screenGeometry, matrix: screenAt(prop) })))

export class Screens {
  readonly root = new THREE.Group()
  readonly cue = new ScreenCue()
  private readonly material: THREE.MeshBasicMaterial
  private readonly walls: Map<string, THREE.Mesh>
  private readonly photo = new Photo(256, 152)
  private readonly view: RearView
  private place: { floor: Floor; room: Room; bounds: Rect } | null = null
  private untilFrame = 0

  constructor(assets: Assets) {
    this.view = new RearView(assets, this.photo.aspect)
    this.material = new THREE.MeshBasicMaterial({ map: this.photo.blank })
    this.walls = new Map(rooms.filter(isComputerRoom).map(({ id }) => [id, new THREE.Mesh(createScreens(id), this.material)]))
    for (const wall of this.walls.values()) wall.visible = false
    this.root.add(this.view.sitter, ...this.walls.values())
  }

  update(dt: number, floor: Floor, { x, z }: THREE.Vector3, isCalm: boolean) {
    const room = roomAt(floor, x, z)
    const bounds = isComputerRoom(room) ? room.rects.find((area) => contains(area, x, z)) : undefined
    this.place = room && bounds ? { floor, room, bounds } : null
    this.cue.update(dt, this.place?.room.id ?? null, isCalm)
    this.untilFrame = this.cue.isShowing ? this.untilFrame - dt : 0
    if (!this.cue.isShowing) for (const wall of this.walls.values()) wall.visible = false
  }

  shoot(stage: Stage) {
    if (!this.cue.isShowing || !this.place || this.untilFrame > 0) return
    const wall = this.walls.get(this.place.room.id)!
    this.untilFrame = FRAME_SECONDS
    this.view.follow(stage.camera, this.place.floor, this.place.bounds)
    wall.visible = false
    this.view.sitter.visible = true
    this.material.map = stage.photograph(this.photo, this.view.camera)
    this.material.color.setScalar(stage.hasEffects ? EXPOSURE.graded : EXPOSURE.plain)
    this.view.sitter.visible = false
    wall.visible = true
  }
}
