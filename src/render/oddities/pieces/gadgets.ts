import * as THREE from 'three'
import { UP } from '../../engine/geometry.ts'
import { strings } from '../../../locales/strings.ts'
import { TAU, bearing, clamp, distance } from '../../../../shared/common/math.ts'
import { FLOOR_HEIGHT, WALL_THICKNESS, heightAt, roomAt, rooms } from '../../../../shared/map/building.ts'
import { type Prop, props } from '../../../../shared/map/furniture/furniture.ts'
import type { OddityView } from '../../../../shared/oddities/oddity.ts'
import type { Assets } from '../../engine/assets.ts'
import { Character } from '../../characters/character.ts'
import { noise } from '../../engine/noise.ts'
import { placement } from '../../map/props/props.ts'
import { canvasOf, textureOf } from '../../engine/canvas.ts'
import { DOTS, HAND, MONO, typefaces } from '../../engine/fonts.ts'
import { screenFor } from './lecture.ts'
import { Beam, Screen } from './screen.ts'
import type { Act, Glow } from './act.ts'
import { at, ease, flicker, levelOf, merged, rod, slab } from '../../engine/shapes.ts'
import { displaceShader } from '../../engine/displacement.ts'

const PAGES = 44
const PAGE_RATE = 2.6
const OUTLET = at(0.18, 1.035, 0.36)
const DOOR_WIDE = 1.1
const DOOR_TALL = 2.12
const LIFT_DEEP = 1.5
const LIFT_REACH = 60
const MACHINE = at(-0.72, 0.92, -0.04)

const near = (view: OddityView, model: Prop['model']) =>
  props.filter((prop) => prop.model === model && prop.floor === view.floor).sort((a, b) => distance(a, view) - distance(b, view))[0]

function pageTexture() {
  const { canvas, context } = canvasOf(256, 362)
  const texture = textureOf(canvas)
  const print = () => {
    context.fillStyle = '#cfccc0'
    context.fillRect(0, 0, 256, 362)
    context.fillStyle = '#15120f'
    context.textAlign = 'center'
    context.font = `900 62px ${DOTS}`
    strings.printer.title.forEach((line, index) => context.fillText(line, 128, 84 + index * 58, 220))
    context.font = `13px ${MONO}`
    for (let row = 0; row < 9; row++) context.fillText(strings.printer.body, 128 + Math.sin(row * 9) * 5, 190 + row * 17, 226)
    context.fillStyle = 'rgba(10,8,8,0.35)'
    for (let x = 0; x < 256; x += 37) context.fillRect(x, 0, 2 + (x % 5), 362)
    texture.needsUpdate = true
  }
  void typefaces.then(print)
  return texture
}

export class Printer implements Act {
  readonly root = new THREE.Group()
  readonly glow: Glow = { position: at(0, 0, 0), color: 0xdfe8d8, intensity: 0, distance: 6 }
  private readonly pages: THREE.InstancedMesh
  private readonly bar: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private view: OddityView | null = null
  private since = 0

  constructor() {
    const sheet = new THREE.PlaneGeometry(0.21, 0.297, 1, 4).rotateX(-Math.PI / 2)
    const { position } = sheet.attributes
    for (let i = 0; i < position.count; i++) position.setY(i, (position.getZ(i) * 2.4) ** 2 * 0.09)
    sheet.computeVertexNormals()
    this.pages = new THREE.InstancedMesh(sheet, new THREE.MeshStandardMaterial({ map: pageTexture(), roughness: 0.95, side: THREE.DoubleSide }), PAGES)
    this.pages.frustumCulled = false
    this.bar = new THREE.Mesh(new THREE.PlaneGeometry(0.03, 0.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xe8fff0 }))
    this.root.add(this.pages, this.bar)
    this.root.visible = false
  }

  show(view: OddityView | null) {
    if (view && view.id !== this.view?.id) {
      const prop = near(view, 'printer')
      this.root.position.set(prop.x, levelOf(prop.floor) + prop.y, prop.z)
      this.root.rotation.y = prop.yaw
      this.root.updateMatrixWorld()
      this.glow.position.copy(this.root.localToWorld(at(0, 1.45, 0.3)))
      this.since = 0
    }
    if (view?.phase === 'run' && this.view?.phase !== 'run') this.since = 0
    this.view = view
    this.root.visible = view !== null
    if (!view) this.glow.intensity = 0
  }

  update(dt: number) {
    const { view } = this
    if (!view) return
    const running = view.phase === 'run'
    if (view.phase !== 'wake' && (running || !this.since)) this.since += running ? dt : 30
    const printed = view.phase === 'wake' ? 0 : Math.min(PAGES, this.since * PAGE_RATE)
    const matrix = new THREE.Matrix4()
    const turn = new THREE.Quaternion()
    const angle = new THREE.Euler(0, 0, 0, 'YXZ')
    const spot = at(0, 0, 0)
    this.pages.count = Math.ceil(printed)
    for (let i = 0; i < this.pages.count; i++) {
      const age = (printed - i) / PAGE_RATE
      const fall = clamp((age - 0.38) / 0.85, 0, 1)
      const [spread, aside, spin] = [Math.sin(i * 12.99), Math.sin(i * 78.23), Math.sin(i * 37.7)]
      const slide = Math.min(1, age / 0.38)
      spot.set(OUTLET.x + spread * 0.75 * fall, (OUTLET.y - 0.02) * (1 - fall * fall) + 0.012 + i * 0.0011, OUTLET.z - 0.12 + slide * 0.2 + (0.2 + (aside + 1) * 0.42) * fall)
      const flutter = Math.sin(fall * Math.PI)
      angle.set(flutter * (0.9 + spin * 0.6), spin * 2.8 * fall, flutter * aside * 0.8)
      this.pages.setMatrixAt(i, matrix.compose(spot, turn.setFromEuler(angle), at(1, 1, 1)))
    }
    this.pages.instanceMatrix.needsUpdate = true
    const lit = running || view.phase === 'wake'
    const sweep = (this.since * 1.3 + view.progress) % 1
    this.bar.visible = lit
    this.bar.position.set(-0.3 + sweep * 0.6, 1.124, -0.04)
    this.glow.intensity = lit ? 1.1 + Math.sin(sweep * Math.PI) * 1.3 : 0
  }
}

function coffeeGeometry() {
  const parts = [
    slab(0x191a1b, -0.15, 0, -0.2, 0.15, 0.05, 0.2),
    slab(0x191a1b, -0.15, 0.05, -0.2, 0.15, 0.62, -0.02),
    slab(0x2a2c2d, -0.15, 0.36, -0.02, 0.15, 0.62, 0.16),
    slab(0x6f7273, -0.12, 0.05, 0.0, 0.12, 0.056, 0.18),
    slab(0x6f7273, -0.152, 0.35, -0.02, 0.152, 0.362, 0.163),
    rod(0x55585a, at(-0.03, 0.36, 0.08), at(-0.03, 0.31, 0.08), 0.011),
    rod(0x55585a, at(0.03, 0.36, 0.08), at(0.03, 0.31, 0.08), 0.011),
    rod(0x3a2d22, at(0, 0.62, -0.06), at(0, 0.8, -0.06), 0.075, 0.115, 18),
    rod(0xb9b5a8, at(0, 0.056, 0.08), at(0, 0.145, 0.08), 0.03, 0.04, 16),
  ]
  return merged(parts)
}

export class Coffee implements Act {
  readonly root = new THREE.Group()
  readonly glow: Glow = { position: at(0, 0, 0), color: 0xffab5e, intensity: 0, distance: 5 }
  private readonly machines: THREE.InstancedMesh
  private readonly homes: THREE.Matrix4[]
  private readonly counters: Prop[]
  private readonly live = new THREE.Group()
  private readonly panel = new THREE.MeshBasicMaterial({ color: 0xff9b48 })
  private readonly streams: THREE.Mesh
  private readonly pool: THREE.Mesh
  private view: OddityView | null = null
  private index = -1

  constructor() {
    this.counters = rooms.flatMap((room) => props.filter((prop) => prop.model === 'kitchenCounter' && prop.room === room.id && prop.floor === room.floor).slice(0, 1))
    this.homes = this.counters.map((prop) => placement(prop).multiply(new THREE.Matrix4().makeTranslation(MACHINE)))
    this.machines = new THREE.InstancedMesh(coffeeGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.3 }), this.homes.length)
    this.homes.forEach((home, index) => this.machines.setMatrixAt(index, home))
    this.machines.computeBoundingSphere()
    const blood = new THREE.MeshStandardMaterial({ color: 0x2a0503, roughness: 0.12 })
    this.streams = new THREE.Mesh(merged([rod(0xffffff, at(-0.03, 0.31, 0.08), at(-0.02, 0.1, 0.08), 0.004, 0.003, 6), rod(0xffffff, at(0.03, 0.31, 0.08), at(0.02, 0.1, 0.08), 0.004, 0.003, 6)]), blood)
    this.pool = new THREE.Mesh(new THREE.CircleGeometry(0.16, 28).rotateX(-Math.PI / 2).translate(0, 0.004, 0.24), blood)
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.07).translate(0, 0.52, 0.162), this.panel)
    this.live.add(this.streams, this.pool, panel)
    this.live.matrixAutoUpdate = false
    this.live.visible = false
    this.root.add(this.machines, this.live)
  }

  private rest() {
    if (this.index < 0) return
    this.machines.setMatrixAt(this.index, this.homes[this.index])
    this.machines.instanceMatrix.needsUpdate = true
  }

  show(view: OddityView | null) {
    if (view?.id !== this.view?.id) {
      this.rest()
      this.index = view ? this.counters.findIndex((prop) => prop.floor === view.floor && distance(prop, view) < 0.3) : -1
      if (this.index >= 0) this.glow.position.setFromMatrixPosition(this.homes[this.index]).y += 0.75
    }
    this.view = view
    this.live.visible = this.index >= 0
    if (!view) this.glow.intensity = 0
  }

  update(_dt: number, time: number) {
    const { view } = this
    if (!view || this.index < 0) return
    const grinding = view.phase === 'run'
    const pouring = view.phase === 'open'
    const shake = grinding ? 0.004 : 0
    const matrix = this.homes[this.index].clone().multiply(new THREE.Matrix4().makeTranslation(Math.sin(time * 91) * shake, 0, Math.cos(time * 77) * shake))
    this.machines.setMatrixAt(this.index, matrix)
    this.machines.instanceMatrix.needsUpdate = true
    this.live.matrix.copy(matrix)
    this.live.matrixWorldNeedsUpdate = true
    this.streams.visible = pouring
    this.pool.visible = !grinding
    this.pool.scale.setScalar(pouring ? 0.15 + view.progress * 0.85 : 1)
    const power = grinding ? 0.75 + 0.25 * Math.sin(time * 43) : pouring ? 1 : 0.25
    this.panel.color.setRGB(1, 0.52, 0.2).multiplyScalar(power)
    this.glow.intensity = power * 1.6
  }
}

const cabin = () =>
  displaceShader(new THREE.ShaderMaterial({
    uniforms: { power: { value: 0 }, time: { value: 0 }, box: { value: at(DOOR_WIDE + 0.5, DOOR_TALL + 0.12, LIFT_DEEP) } },
    vertexShader: `
      varying vec3 spot;
      varying vec3 ray;
      void main() {
        spot = position;
        ray = position - (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float power, time;
      uniform vec3 box;
      varying vec3 spot;
      varying vec3 ray;
      ${noise}
      void main() {
        vec3 to = normalize(ray);
        vec3 low = vec3(-box.x * 0.5, 0.0, -box.z);
        vec3 high = vec3(box.x * 0.5, box.y, 0.0);
        vec3 wall = mix(low, high, step(0.0, to));
        vec3 reach = (wall - spot) / (abs(to) + 1e-4) * sign(to + 1e-6) * sign(to + 1e-6);
        reach = abs(reach);
        float far = min(min(reach.x, reach.y), reach.z);
        vec3 hit = spot + to * far;
        vec3 base = vec3(0.34, 0.36, 0.36);
        float brushed = 0.82 + 0.18 * noise3(hit * vec3(9.0, 1.5, 9.0));
        if (far == reach.y && to.y < 0.0) {
          float stain = smoothstep(0.42, 0.62, fbm(vec3(hit.xz * 2.6, 4.0)) + 0.32 - length(hit.xz - vec2(0.15, -0.8)) * 0.35);
          base = mix(vec3(0.12, 0.12, 0.115), vec3(0.07, 0.009, 0.006), stain);
        } else if (far == reach.y) {
          base = vec3(0.7) * step(abs(hit.x), 0.35) * step(abs(hit.z + box.z * 0.5), 0.4) * 2.0 + 0.1;
        } else if (far == reach.z) {
          float hand = smoothstep(0.55, 0.75, fbm(vec3(hit.x * 7.0, hit.y * 1.1, 2.0)) + smoothstep(0.5, 0.0, abs(hit.x - 0.1)) * 0.25) * smoothstep(1.7, 1.2, hit.y);
          base = mix(base * 0.8, vec3(0.1, 0.012, 0.008), hand * 0.85);
          base *= 1.0 - 0.5 * step(abs(hit.y - 0.95), 0.025);
        }
        float lamp = 1.0 / (1.0 + dot(hit - vec3(0.0, box.y, -box.z * 0.5), hit - vec3(0.0, box.y, -box.z * 0.5)) * 0.7);
        float corner = smoothstep(0.0, 0.35, hit.y) * 0.4 + 0.6;
        gl_FragColor = vec4(base * brushed * lamp * corner * power * vec3(0.95, 1.0, 0.9), 1.0);
      }`,
  }))

export class Lift implements Act {
  readonly root = new THREE.Group()
  readonly glow: Glow = { position: at(0, 0, 0), color: 0xdfe6d2, intensity: 0, distance: 9 }
  private readonly cars: { group: THREE.Group; doors: THREE.Mesh[]; inside: THREE.Mesh; lamp: THREE.MeshBasicMaterial; x: number; z: number; floor: number }[]
  private readonly shader = cabin()
  private view: OddityView | null = null
  private since = 0

  constructor() {
    const half = DOOR_WIDE / 2
    const steel = 0x6a6d6e
    const frame = merged([
      slab(steel, -half - 0.14, 0, -0.1, -half, DOOR_TALL + 0.14, 0.03),
      slab(steel, half, 0, -0.1, half + 0.14, DOOR_TALL + 0.14, 0.03),
      slab(steel, -half, DOOR_TALL, -0.1, half, DOOR_TALL + 0.14, 0.03),
      slab(0x2a2b2b, -half, 0, -0.1, half, 0.012, 0.03),
      slab(0x3a3c3d, half + 0.26, 1.02, -0.1, half + 0.36, 1.26, 0),
    ])
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.65 })
    const leaf = merged([slab(0x7d8081, 0, 0.012, -0.016, half, DOOR_TALL, 0.002), slab(0x2b2c2c, half - 0.004, 0.012, -0.015, half, DOOR_TALL, 0.003)])
    const signals = merged([new THREE.CircleGeometry(0.055, 3).rotateZ(Math.PI / 2).translate(0, DOOR_TALL + 0.07, 0.034), new THREE.RingGeometry(0.014, 0.022, 20).translate(half + 0.31, 1.14, 0.004)])
    this.cars = rooms.filter((room) => room.kind === 'shaft').map((room) => {
      const { x0, x1, z1 } = room.rects[0]
      const group = new THREE.Group()
      const [x, z] = [(x0 + x1) / 2, z1 + WALL_THICKNESS / 2 + 0.045]
      const lamp = new THREE.MeshBasicMaterial({ color: 0x120a04 })
      const inside = new THREE.Mesh(new THREE.PlaneGeometry(DOOR_WIDE, DOOR_TALL).translate(0, DOOR_TALL / 2, -0.02), this.shader)
      const doors = [0, 1].map(() => new THREE.Mesh(leaf, paint))
      group.add(new THREE.Mesh(frame, paint), ...doors, inside, new THREE.Mesh(signals, lamp))
      group.position.set(x, levelOf(room.floor), z)
      this.root.add(group)
      const car = { group, doors, inside, lamp, x, z, floor: room.floor }
      this.slide(car, 0)
      return car
    })
  }

  private slide(car: Lift['cars'][number], open: number) {
    const half = DOOR_WIDE / 2
    car.doors.forEach((door, index) => {
      door.scale.x = Math.max(0.02, 1 - open)
      door.position.x = index ? half * open : -half
    })
    car.inside.visible = open > 0
  }

  show(view: OddityView | null) {
    if (view?.id !== this.view?.id || view?.phase !== this.view?.phase) this.since = 0
    this.view = view
    if (view) return
    this.glow.intensity = 0
    for (const car of this.cars) {
      this.slide(car, 0)
      car.lamp.color.setHex(0x120a04)
    }
  }

  update(dt: number, time: number, eye: THREE.Vector3) {
    for (const { group } of this.cars) group.visible = Math.abs(group.position.y - eye.y) < FLOOR_HEIGHT * 1.5 && group.position.distanceTo(eye) < LIFT_REACH
    const { view } = this
    if (!view) return
    const car = this.cars.find((entry) => entry.floor === view.floor && distance(entry, view) < 0.6)
    if (!car) return
    this.since += dt
    const open = view.phase === 'open' ? ease(this.since / 1.5) : view.phase === 'close' ? 1 - ease(this.since / 1.8) : 0
    const power = 0.55 + 0.6 * flicker(time, 9)
    this.slide(car, open)
    this.shader.uniforms.power.value = power
    this.shader.uniforms.time.value = time % 1000
    car.lamp.color.setRGB(1, 0.45, 0.16).multiplyScalar(view.phase === 'rest' ? 0.08 : 1.1)
    this.glow.position.set(car.x, levelOf(car.floor) + 1.7, car.z + 0.75)
    this.glow.intensity = open * power * 4.5
  }
}

export class Projector implements Act {
  readonly root = new THREE.Group()
  readonly glow: Glow = { position: at(0, 0, 0), color: 0xa9c6d6, intensity: 0, distance: 12 }
  private readonly screen = new Screen()
  private readonly beam = new Beam()
  private view: OddityView | null = null
  private since = 0

  constructor() {
    this.root.add(this.screen.mesh, this.beam.mesh)
    this.root.visible = false
  }

  show(view: OddityView | null) {
    if (view && view.id !== this.view?.id) {
      const spot = screenFor(view, this.screen, this.beam)
      if (spot) this.glow.position.copy(spot)
      this.draw(view.variant)
      this.since = 0
    }
    this.view = view
    this.root.visible = view !== null
    if (!view) this.glow.intensity = 0
  }

  private draw(variant: number) {
    const { context } = this.screen
    this.screen.wipe()
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    if (variant === 0) {
      context.font = `600 78px ${MONO}`
      context.fillText(strings.projector.task, 512, 130)
      context.font = `110px ${HAND}`
      context.fillText(strings.projector.question, 512, 262, 900)
    } else if (variant === 1) {
      context.font = `900 104px ${DOTS}`
      context.fillText(strings.projector.signal, 512, 205)
    } else {
      context.beginPath()
      context.ellipse(512, 92, 26, 37, 0.12, 0, TAU)
      context.fill()
      context.beginPath()
      context.moveTo(494, 122)
      context.bezierCurveTo(440, 134, 448, 210, 432, 330)
      context.lineTo(446, 332)
      context.lineTo(472, 214)
      context.lineTo(476, 410)
      context.lineTo(552, 410)
      context.lineTo(552, 214)
      context.lineTo(592, 268)
      context.lineTo(604, 258)
      context.bezierCurveTo(576, 160, 576, 136, 530, 122)
      context.fill()
      context.lineWidth = 6
      for (const x of [612, 780]) {
        context.beginPath()
        context.arc(x, 340, 62, 0, TAU)
        context.stroke()
      }
      context.beginPath()
      context.moveTo(612, 340)
      context.lineTo(642, 262)
      context.lineTo(748, 256)
      context.lineTo(682, 340)
      context.lineTo(642, 262)
      context.moveTo(780, 340)
      context.lineTo(742, 232)
      context.lineTo(716, 232)
      context.stroke()
    }
    context.textAlign = 'left'
    this.screen.changed()
  }

  update(dt: number, time: number) {
    if (!this.view) return
    this.since += dt
    const power = flicker(time, this.view.id * 3) * ease(this.since / 0.6)
    this.screen.shine(power, time, this.view.variant === 1 ? 0.3 : 0.05)
    this.beam.shine(power * 0.8, time)
    this.glow.intensity = power * 7
  }
}

export class Chairs implements Act {
  readonly root = new THREE.Group()
  private readonly meshes: THREE.InstancedMesh[] = []
  private readonly moved: { mesh: THREE.InstancedMesh; index: number; matrix: THREE.Matrix4 }[] = []
  private view: OddityView | null = null

  constructor(assets: Assets, building: THREE.Object3D) {
    const shapes = new Set<THREE.BufferGeometry>()
    assets.models.SchoolChair_01.traverse((object) => object instanceof THREE.Mesh && shapes.add(object.geometry))
    building.traverse((object) => object instanceof THREE.InstancedMesh && shapes.has(object.geometry) && this.meshes.push(object))
  }

  show(view: OddityView | null) {
    if (view?.id === this.view?.id) return
    this.view = view
    for (const { mesh, index, matrix } of this.moved.splice(0)) {
      mesh.setMatrixAt(index, matrix)
      mesh.instanceMatrix.needsUpdate = true
    }
    const room = view && roomAt(view.floor, view.x, view.z)
    if (view && room) this.face(view, props.filter((prop) => prop.model === 'chair' && prop.floor === view.floor && prop.room === room.id))
  }

  private face(view: OddityView, chairs: Prop[]) {
    const door = at(view.x + Math.sin(view.yaw) * 30, 0, view.z + Math.cos(view.yaw) * 30)
    const homes = chairs.map((prop) => ({
      home: placement(prop),
      turned: placement({ ...prop, yaw: bearing(prop, door) }).multiply(placement(prop).invert()),
    }))
    const matrix = new THREE.Matrix4()
    const [spot, home] = [at(0, 0, 0), at(0, 0, 0)]
    for (const mesh of this.meshes) {
      for (let index = 0; index < mesh.count; index++) {
        mesh.getMatrixAt(index, matrix)
        spot.setFromMatrixPosition(matrix)
        const match = homes.find((entry) => home.setFromMatrixPosition(entry.home).distanceTo(spot) < 0.12)
        if (!match) continue
        this.moved.push({ mesh, index, matrix: matrix.clone() })
        mesh.setMatrixAt(index, matrix.premultiply(match.turned))
        mesh.instanceMatrix.needsUpdate = true
      }
    }
  }

  update() {}
}

const CUSHION = { sofa: 0.5, longSofa: 0.64 }

function cushionAt({ floor, x, z }: OddityView) {
  const long = props.some((prop) => prop.model === 'longSofa' && prop.floor === floor && distance(prop, { x, z }) < 0.5)
  return long ? CUSHION.longSofa : CUSHION.sofa
}

export class Sleeper implements Act {
  readonly root = new THREE.Group()
  private readonly lying: Character
  private readonly slumped: Character
  private view: OddityView | null = null

  constructor(assets: Assets) {
    const still = (name: 'student2' | 'student4', clip: 'idle' | 'sit') => {
      const character = new Character(assets, name)
      character.play(clip, 0)
      character.update(0.3)
      character.root.traverse((object) => (object.castShadow = false))
      for (const material of character.materials) material.color.multiplyScalar(0.3)
      character.root.updateMatrixWorld(true)
      const pivot = new THREE.Group()
      pivot.add(character.root)
      this.root.add(pivot)
      return character
    }
    this.lying = still('student4', 'idle')
    this.lying.tilt(this.lying.bone('L_Thigh'), -0.5)
    this.lying.tilt(this.lying.bone('L_Calf'), 0.95)
    this.lying.tilt(this.lying.bone('R_Thigh'), -0.12)
    this.lying.tilt(this.lying.bone('Head'), 0.9, UP)
    this.lying.root.rotation.set(-Math.PI / 2, Math.PI / 2, 0, 'YXZ')
    this.lying.root.position.set(0.84, CUSHION.sofa, 0.06)
    this.slumped = still('student2', 'sit')
    this.slumped.tilt(this.slumped.bone('Spine'), 0.42)
    this.slumped.tilt(this.slumped.bone('Spine1'), 0.3)
    this.slumped.tilt(this.slumped.bone('Neck'), 0.4)
    this.slumped.tilt(this.slumped.bone('Head'), 0.5)
    this.show(null)
  }

  show(view: OddityView | null) {
    this.view = view
    this.root.visible = view !== null
    if (!view) return
    this.root.position.set(view.x, heightAt(view.floor, view.x, view.z), view.z)
    this.root.rotation.y = view.yaw
    this.lying.root.position.y = cushionAt(view)
    this.lying.root.visible = view.variant === 0
    this.slumped.root.visible = view.variant !== 0
  }

  update(_dt: number, time: number) {
    if (!this.view) return
    const breath = 1 + Math.sin(time * 1.35) * 0.012
    this.lying.bone('Spine1').scale.set(breath, breath, breath)
    this.slumped.bone('Spine1').scale.set(breath, breath, breath)
  }
}
