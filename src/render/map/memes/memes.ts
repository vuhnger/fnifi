import * as THREE from 'three'
import { FLOOR_HEIGHT, type Floor } from '../../../../shared/map/building.ts'
import { MEME_WALL, MemeWall, RESTLESS } from '../../../../shared/map/furniture/memes.ts'
import type { Assets } from '../../engine/assets.ts'
import { createCanvas, createTexture } from '../../engine/canvas.ts'
import { mergeGeometries } from '../../engine/geometry.ts'
import { ATLAS_WIDTH, BLEED, type Cell, drawAtlas, planAtlas } from './atlas.ts'
import { PHOTOGRAPH, type Spot, arrangeSheets } from './layout.ts'
import { RoomPhoto } from './photo.ts'
import { createSheets } from './sheets.ts'
import { typefaces } from '../../engine/fonts.ts'
import type { Stage } from '../../engine/stage.ts'

const SEGMENTS = 4
const GAP = 0.006
const LAYER = 0.0003
const PHOTO = { width: 0.94, from: 0.2, to: 0.86 }

const onWall = ({ along, up, tilt }: Spot, lift: number) =>
  new THREE.Matrix4().makeTranslation(MEME_WALL.x + GAP + lift, MEME_WALL.floor * FLOOR_HEIGHT + up, along).multiply(new THREE.Matrix4().makeRotationY(Math.PI / 2)).multiply(new THREE.Matrix4().makeRotationZ(tilt))

function createLeaf({ sheet, width, height }: Spot, seed: number) {
  const bleed = (BLEED * 2 * width) / sheet.width
  const geometry = new THREE.PlaneGeometry(width + bleed, height + bleed, SEGMENTS, SEGMENTS)
  const { position } = geometry.attributes
  const loose = sheet.fastening === 'glue' ? 0 : 0.012 + (seed % 4) * 0.007
  const corner = seed % 2 ? 1 : -1
  for (let i = 0; i < position.count; i++) {
    const reach = (position.getX(i) / width) * corner - position.getY(i) / height
    position.setZ(i, Math.max(0, reach - 0.3) ** 2 * loose * 2.4)
  }
  geometry.computeVertexNormals()
  return geometry
}

function createPhotoPlane(spot: Spot, layer: number) {
  const { width, height } = spot
  const geometry = new THREE.PlaneGeometry(width * PHOTO.width, height * (PHOTO.to - PHOTO.from))
  geometry.translate(0, height * (0.5 - (PHOTO.from + PHOTO.to) / 2), 0.001)
  return geometry.applyMatrix4(onWall(spot, layer * LAYER))
}

export class Memes {
  readonly root = new THREE.Group()
  private wall = new MemeWall(1)
  private shown = 0
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly photo: RoomPhoto
  private readonly plan
  private readonly order = new Map<string, number>()

  constructor(assets: Assets) {
    const sheets = createSheets(assets.memes)
    const spots = arrangeSheets(sheets)
    this.plan = planAtlas(sheets)
    spots.forEach(({ id }, index) => this.order.set(id, index))
    const page = createCanvas(1, 1)
    const map = createTexture(page.canvas)
    const material = new THREE.MeshStandardMaterial({ map, roughness: 0.72, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
    this.mesh = new THREE.Mesh(mergeGeometries(spots.map((spot, index) => ({ geometry: createLeaf(spot, index), matrix: onWall(spot, index * LAYER) }))), material)
    this.mesh.receiveShadow = true
    for (const { id } of spots) this.print(id, 0)
    this.photo = new RoomPhoto(assets, createPhotoPlane(spots.find(({ id }) => id === PHOTOGRAPH)!, spots.length))
    this.root.add(this.mesh, this.photo.root)
    void typefaces.then(() => {
      drawAtlas(this.plan, page)
      map.dispose()
      map.needsUpdate = true
    })
  }

  setNight(night: number) {
    this.wall = new MemeWall(night)
    this.turn()
  }

  watch(dt: number, watchers: Parameters<MemeWall['update']>[1]) {
    this.wall.update(dt, watchers)
    if (this.wall.turned !== this.shown) this.turn()
  }

  update(time: number, floor: Floor) {
    this.root.visible = floor === MEME_WALL.floor
    this.photo.update(time, RESTLESS.indexOf(PHOTOGRAPH) < this.shown)
  }

  shoot(stage: Stage) {
    if (this.root.visible) this.photo.shoot(stage)
  }

  private turn() {
    this.shown = this.wall.turned
    RESTLESS.forEach((id, index) => this.print(id, index < this.shown ? 1 : 0))
  }

  private print(id: string, side: number) {
    const { x, y, width, height }: Cell = this.plan.prints.get(`${id}${side}`)!.cell
    const { uv } = this.mesh.geometry.attributes
    const first = this.order.get(id)! * (SEGMENTS + 1) ** 2
    for (let row = 0; row <= SEGMENTS; row++) {
      for (let across = 0; across <= SEGMENTS; across++) uv.setXY(first + row * (SEGMENTS + 1) + across, (x + (width * across) / SEGMENTS) / ATLAS_WIDTH, 1 - (y + (height * row) / SEGMENTS) / this.plan.height)
    }
    uv.needsUpdate = true
  }
}
