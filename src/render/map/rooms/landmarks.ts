import * as THREE from 'three'
import { EXIT, FLOOR_HEIGHT, MACHINE, NEST, START, WALL_THICKNESS, doors } from '../../../../shared/map/building.ts'
import { props } from '../../../../shared/map/furniture/furniture.ts'
import { findPath } from '../../../../shared/map/nav.ts'
import { between, createRng } from '../../../../shared/common/rng.ts'
import { strings } from '../../../locales/strings.ts'
import * as art from '../decor/art.ts'
import { Batch } from '../../engine/batch.ts'
import type { Body } from '../../../../shared/map/world.ts'
import { Miasma } from './bliss.ts'
import type { Cast } from '../../characters/character.ts'
import { HotTub } from './hotTub.ts'
import { FINISHES, type Materials } from '../../engine/materials.ts'
import { Pub } from './pub.ts'
import { DOOR_HEIGHT } from '../../../../shared/map/shapes.ts'
import { createGeometry, mergeGeometries } from '../../engine/geometry.ts'
import { createMarks, createScrawls } from '../decor/scrawls.ts'
import { VICTIM_FLOOR, drags, handprints, victims } from '../massacre/victims.ts'
import { PANELS } from '../decor/wallSpots.ts'

const CUBE = 1.6
const FRESH_BLOOD = [14, 2.2, 1.8] as const
const EYE_RADIUS = 0.36
const PORTAL_DEPTH = 0.16
const PANEL_GLOW = 0.22
const GLANCE_RANGE = 30

const still = (object: THREE.Object3D) => {
  object.updateMatrix()
  object.matrixAutoUpdate = false
  return object
}

function wallPlane(width: number, height: number, material: THREE.Material, x: number, y: number, z: number, nx: number, nz: number) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material)
  mesh.position.set(x, y, z)
  mesh.rotation.y = Math.atan2(nx, nz)
  return still(mesh) as THREE.Mesh
}

const panel = ({ width, height, x, y, z }: (typeof PANELS)[keyof typeof PANELS], material: THREE.Material) => wallPlane(width, height, material, x, y, z, 0, 1)

class WatchingEye {
  readonly root = new THREE.Group()
  readonly light = new THREE.PointLight(0xb9c4a0, 1.1, 7, 1.7)
  private readonly ball: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>
  private readonly gaze = new THREE.Vector3(0, 0, 1)
  private readonly aim = new THREE.Vector3(0, 0, 1)
  private readonly target = new THREE.Vector3()
  private nextGlance = 0

  constructor(x: number, y: number, z: number) {
    const { map, glow } = art.eyeball()
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(EYE_RADIUS, 48, 32), new THREE.MeshStandardMaterial({ map, emissiveMap: glow, emissive: 0xffffff, emissiveIntensity: 0.7, roughness: 0.12 }))
    const rust = new THREE.MeshStandardMaterial({ color: 0x4a2412, roughness: 0.92, metalness: 0.35 })
    const geometry = new THREE.BoxGeometry(CUBE + 0.07, 0.07, 0.07)
    const half = CUBE / 2
    const bars = [-half, half].flatMap((a) => [-half, half].flatMap((b) => [
      new THREE.Matrix4().setPosition(0, a, b),
      new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(a, 0, b),
      new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(a, b, 0),
    ]))
    const cage = new THREE.Mesh(mergeGeometries(bars.map((matrix) => ({ geometry, matrix }))), rust)
    cage.castShadow = true
    const sides: [number, number, number][] = [[0, 0, 0], [0, Math.PI / 2, 0], [0, Math.PI, 0], [0, -Math.PI / 2, 0], [Math.PI / 2, 0, 0], [-Math.PI / 2, 0, 0]]
    sides.forEach((turn, index) => {
      const glass = new THREE.MeshStandardMaterial({ map: art.pane(strings.cube[index]), transparent: true, depthWrite: false, roughness: 0.08, side: THREE.DoubleSide, forceSinglePass: true })
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(CUBE, CUBE), glass)
      pane.rotation.set(...turn)
      pane.translateZ(half)
      cage.add(pane)
    })
    cage.quaternion.setFromUnitVectors(new THREE.Vector3(1, 1, 1).normalize(), new THREE.Vector3(0, 1, 0))
    const centre = (CUBE * Math.sqrt(3)) / 2 - 0.05
    this.root.position.set(x, y + centre, z)
    this.root.add(cage, this.ball, this.light)
    this.light.position.set(0, 0.1, 0)
  }

  update(time: number, eye: THREE.Vector3) {
    if (this.root.position.distanceTo(eye) > GLANCE_RANGE) return
    if (time > this.nextGlance) {
      const drift = 0.12 + Math.abs(Math.sin(time * 7.3)) * 0.1
      this.aim.copy(eye).sub(this.root.position).normalize()
      this.aim.x += Math.sin(time * 91) * drift
      this.aim.y += Math.sin(time * 47) * drift * 0.5
      this.aim.normalize()
      this.nextGlance = time + 0.25 + Math.abs(Math.sin(time * 13.7)) * 1.4
    }
    this.gaze.lerp(this.aim, 0.22).normalize()
    this.ball.lookAt(this.target.copy(this.root.position).add(this.gaze))
  }
}

function portals(materials: Materials) {
  const group = new THREE.Group()
  const metal = { color: 0x9b978c, metalness: 0.85, roughness: 0.38, alphaTest: 0.5 }
  const batch = new Batch<'darkOak' | 'oak'>((key) => FINISHES[key])
  const signs: [string, string, number, number, string, number][] = [
    ['simula', 'entrance', 1, 0, 'AUDITORIUM SIMULA', 0.24], ['simula', 'passage', 0, 1, 'SIMULA', 0.26], ['smalltalk', 'entrance', 0, 1, 'SMALLTALK', 0.28],
  ]
  for (const [inside, outside, nx, nz, text, size] of signs) {
    const door = doors.find((entry) => entry.floor === 0 && entry.rooms.includes(inside) && entry.rooms.includes(outside))
    if (!door) continue
    const near = WALL_THICKNESS / 2
    const far = near + PORTAL_DEPTH
    const slab = (from: number, to: number, low: number, high: number, key: 'darkOak' | 'oak') => {
      if (door.alongX) batch.box(key, 'portal', door.x + from, low, Math.min(nz * near, nz * far) + door.z, door.x + to, high, Math.max(nz * near, nz * far) + door.z)
      else batch.box(key, 'portal', Math.min(nx * near, nx * far) + door.x, low, door.z + from, Math.max(nx * near, nx * far) + door.x, high, door.z + to)
    }
    const half = door.width / 2
    slab(-half - 0.3, -half - 0.02, 0, DOOR_HEIGHT + 0.3, 'oak')
    slab(half + 0.02, half + 0.3, 0, DOOR_HEIGHT + 0.3, 'oak')
    slab(-half - 0.02, half + 0.02, DOOR_HEIGHT + 0.02, DOOR_HEIGHT + 0.3, 'oak')
    const { texture, ratio } = art.lettering(text)
    const material = new THREE.MeshStandardMaterial({ ...metal, map: texture })
    for (let layer = 0; layer < 7; layer++) {
      const depth = near + 0.012 + layer * 0.005
      group.add(wallPlane(size * ratio, size, material, door.x + nx * depth, 2.78, door.z + nz * depth, nx, nz))
    }
  }
  for (const { mesh } of batch.meshes(materials)) {
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}

function trail(floor: number, points: [number, number][], width: number, repeat: number) {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, floor * FLOOR_HEIGHT + 0.008, z)))
  const length = curve.getLength()
  const steps = Math.ceil(length / 0.35)
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const point = new THREE.Vector3()
  const along = new THREE.Vector3()
  for (let step = 0; step <= steps; step++) {
    curve.getPointAt(step / steps, point)
    curve.getTangentAt(step / steps, along)
    for (const side of [-1, 1]) {
      positions.push(point.x - along.z * side * width * 0.5, point.y, point.z + along.x * side * width * 0.5)
      normals.push(0, 1, 0)
      uvs.push(((step / steps) * length) / repeat, (side + 1) / 2)
    }
    if (step < steps) indices.push(step * 2, step * 2 + 1, step * 2 + 2, step * 2 + 1, step * 2 + 3, step * 2 + 2)
  }
  return createGeometry({ positions, normals, uvs, indices })
}

function wander(seed: number, x0: number, x1: number, z: number, sway: number): [number, number][] {
  const rng = createRng(seed)
  const count = Math.ceil(Math.abs(x1 - x0) / 4)
  return Array.from({ length: count + 1 }, (_, index) => [x0 + ((x1 - x0) * index) / count, z + between(rng, -sway, sway)])
}

const dragged = (from: Body, to: Body): [number, number][] => {
  const path = findPath(from, to) ?? []
  return path.filter((_, index) => index % 6 === 0 || index === path.length - 1).map(({ x, z }) => [x, z])
}

function pools() {
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  return mergeGeometries(victims.map(({ x, z, pool }, index) => ({
    geometry: plane,
    matrix: new THREE.Matrix4().makeRotationY(index * 2.4).scale(new THREE.Vector3(pool, 1, pool)).setPosition(x, VICTIM_FLOOR * FLOOR_HEIGHT + 0.01 + index * 0.0004, z),
  })))
}

function decals() {
  const group = new THREE.Group()
  const stained = (map: THREE.Texture, roughness: number) => new THREE.MeshStandardMaterial({ map, roughness, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide, forceSinglePass: true })
  const [smear, tread] = [art.smear(), art.tread()]
  smear.wrapS = tread.wrapS = THREE.RepeatWrapping
  const wet = stained(smear, 0.22)
  const dry = stained(tread, 0.8)
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.receiveShadow = true
    group.add(still(mesh))
  }
  const inked = stained(art.marks(), 0.4)
  const bloodied = inked.clone()
  bloodied.color.setRGB(...FRESH_BLOOD)
  add(createMarks(createScrawls()), inked)
  add(createMarks(handprints()), bloodied)
  add(pools(), stained(art.pool(), 0.12))
  for (const [from, to] of drags) add(trail(VICTIM_FLOOR, dragged(from, to), 0.66, 2.4), wet)
  for (let track = 0; track < 3; track++) {
    add(trail(0, wander(track + 1, 17, 116, 15.4 + track * 0.35, 0.5), 0.045, 0.24), dry)
    add(trail(1, wander(track + 9, 17, 115, 15.4 + track * 0.4, 0.45), 0.045, 0.24), dry)
  }
  add(trail(0, dragged(EXIT, { floor: 0, x: 62, z: 15.6 }), 0.62, 2.6), wet)
  add(trail(0, dragged({ ...MACHINE, x: MACHINE.x + 1.6 }, { ...START, x: 108, z: 15.6 }), 0.55, 2.2), wet)
  add(trail(1, dragged({ floor: 1, x: 58, z: 15.6 }, NEST), 0.7, 2.8), wet)
  return group
}

export class Landmarks {
  readonly root = new THREE.Group()
  private readonly eye: WatchingEye | null = null
  private readonly mural = new THREE.MeshStandardMaterial({ roughness: 0.55 })
  private readonly panels = new THREE.MeshStandardMaterial({ roughness: 0.2, emissive: 0xffffff })
  readonly pub: Pub
  private readonly hotTub: HotTub
  private readonly miasma = new Miasma()
  private powered = true

  constructor(materials: Materials, cast: Cast) {
    this.pub = new Pub(materials, cast)
    this.hotTub = new HotTub(materials)
    const cube = props.find((prop) => prop.model === 'eyeCube')
    if (cube) {
      this.eye = new WatchingEye(cube.x, cube.floor * FLOOR_HEIGHT, cube.z)
      this.root.add(this.eye.root)
    }
    this.panels.map = this.panels.emissiveMap = art.switches()
    this.root.add(
      this.pub.root,
      this.hotTub.root,
      this.miasma.root,
      portals(materials),
      decals(),
      panel(PANELS.mural, this.mural),
      panel(PANELS.switches, this.panels),
      panel(PANELS.dots, new THREE.MeshStandardMaterial({ map: art.dots(), roughness: 0.5 })),
      panel(PANELS.coral, new THREE.MeshStandardMaterial({ map: art.coral(), roughness: 0.5 })),
    )
    this.setNight(1)
  }

  setNight(night: number) {
    this.mural.map?.dispose()
    this.mural.map = art.mural(night)
    this.mural.needsUpdate = true
  }

  setPower(on: boolean) {
    this.powered = on
    this.pub.setPower(on)
    this.hotTub.setPower(on)
    this.miasma.setPower(on)
  }

  update(time: number, eye: THREE.Vector3) {
    this.eye?.update(time, eye)
    this.pub.update(time, eye)
    this.hotTub.update(time, eye)
    this.miasma.update(time, eye)
    const stutter = Math.sin(time * 0.7) + Math.sin(time * 1.9) > 1.55 && Math.sin(time * 41) > 0 ? 0.12 : 1
    this.panels.emissive.setScalar(this.powered ? PANEL_GLOW * stutter : 0)
  }
}
