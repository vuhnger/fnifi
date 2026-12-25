import * as THREE from 'three'
import { AHEAD, UP } from '../../engine/geometry.ts'
import { bearing } from '../../../../shared/common/math.ts'
import { type Room, heightAt, roomAt } from '../../../../shared/map/building.ts'
import { type Prop, props } from '../../../../shared/map/furniture/furniture.ts'
import type { OddityView, Seat } from '../../../../shared/oddities/oddity.ts'
import { lectureSeats } from '../../../../shared/oddities/odditySites.ts'
import { strings } from '../../../locales/strings.ts'
import type { Assets } from '../../engine/assets.ts'
import { Character } from '../../characters/character.ts'
import { SEAT_BACK } from '../../characters/motion.ts'
import { HAND } from '../../engine/fonts.ts'
import { type Figure, gloom, sculpt } from '../../characters/figures.ts'
import { Beam, Screen } from './screen.ts'
import type { Act, Glow } from './act.ts'
import { at, ease, flicker, levelOf, turnTo } from '../../engine/shapes.ts'

const CROWD = 26
const LINES = 7
const HUNG = 0.14

type Chorus = { figure: Figure; body: THREE.InstancedMesh; head: THREE.InstancedMesh; eyes: THREE.Vector3[]; seats: (Seat & { y: number; size: number; delay: number })[] }

const boardIn = (room: Room) => {
  const inside = (model: Prop['model']) => props.find((prop) => prop.model === model && prop.room === room.id && prop.floor === room.floor)
  return { board: inside('board') ?? inside('whiteboard'), projector: inside('projector') }
}

export function screenFor(view: Pick<OddityView, 'floor' | 'x' | 'z'>, screen: Screen, beam: Beam, isPaper = false): THREE.Vector3 | null {
  const room = roomAt(view.floor, view.x, view.z)
  const { board, projector } = room ? boardIn(room) : {}
  if (!board) return null
  const chalk = board.model === 'board'
  const [width, height] = chalk ? [6.2, 1.7] : [2.9, 1.14]
  const forward = at(Math.sin(board.yaw), 0, Math.cos(board.yaw))
  const middle = at(board.x, levelOf(board.floor) + board.y + (chalk ? 0.95 : 0.6), board.z)
  screen.cover(width, height, chalk && !isPaper)
  screen.mesh.position.copy(middle).addScaledVector(forward, isPaper ? HUNG : chalk ? 0.09 : 0.03)
  screen.mesh.rotation.y = board.yaw
  const lens = projector ? at(projector.x, levelOf(projector.floor) + projector.y + 0.02, projector.z) : middle.clone().addScaledVector(forward, 7.5).setY(levelOf(board.floor) + 2.95)
  const { x: wide, y: tall } = screen.mesh.scale
  const right = at(forward.z, 0, -forward.x)
  beam.aim(lens, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([side, up]) => screen.mesh.position.clone().addScaledVector(right, (side * wide) / 2).setY(middle.y + (up * tall) / 2)))
  return middle.addScaledVector(forward, chalk ? 2.6 : 1.9).setY(levelOf(board.floor) + 1.05)
}

function glintPoints() {
  const material = new THREE.PointsMaterial({ color: new THREE.Color(0.62, 0.6, 0.5), size: 0.013 })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\ngl_PointSize = max(gl_PointSize, 2.0);')
    shader.fragmentShader = shader.fragmentShader.replace('#include <map_particle_fragment>', 'if (length(gl_PointCoord - 0.5) > 0.5) discard;')
  }
  const geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(CROWD * 12), 3))
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  return points
}

export class Lecture implements Act {
  readonly root = new THREE.Group()
  readonly glow: Glow = { position: at(0, 0, 0), color: 0xa9c6d6, intensity: 0, distance: 20 }
  private readonly screen = new Screen()
  private readonly beam = new Beam()
  private readonly glints = glintPoints()
  private readonly chorus: Chorus[]
  private readonly lecturer: Character
  private readonly neckRest = new THREE.Quaternion()
  private readonly headRest = new THREE.Quaternion()
  private view: OddityView | null = null
  private written = 0
  private since = 0

  constructor(assets: Assets) {
    const dark = gloom(0x08090b)
    this.chorus = (['student1', 'student3'] as const).map((name) => {
      const figure = sculpt(assets, name, 'sit')
      const box = new THREE.Box3().setFromBufferAttribute(figure.head.attributes.position as THREE.BufferAttribute)
      const eyes = [-0.031, 0.031].map((side) => at(side, box.min.y + (box.max.y - box.min.y) * 0.53, box.max.z - 0.008))
      const instanced = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
        const mesh = new THREE.InstancedMesh(geometry, material, CROWD)
        mesh.frustumCulled = false
        this.root.add(mesh)
        return mesh
      }
      return { figure, body: instanced(figure.body, dark), head: instanced(figure.head, dark), eyes, seats: [] }
    })
    this.root.add(this.glints)
    this.lecturer = new Character(assets, 'student2')
    for (const material of this.lecturer.materials) {
      material.color.multiplyScalar(0.05)
      material.roughness = 1
    }
    this.lecturer.root.traverse((object) => (object.castShadow = false))
    this.lecturer.root.scale.set(0.94, 1.34, 0.94)
    this.lecturer.play('idle', 0)
    this.lecturer.update(0.01)
    this.neckRest.copy(this.lecturer.bone('Neck').quaternion)
    this.headRest.copy(this.lecturer.bone('Head').quaternion)
    this.root.add(this.lecturer.root, this.screen.mesh, this.beam.mesh)
    this.root.visible = false
  }

  show(view: OddityView | null) {
    const fresh = view?.id !== this.view?.id
    const changed = fresh || view?.phase !== this.view?.phase
    if (view && fresh) this.stage(view)
    if (changed) this.since = 0
    if (changed && view?.phase === 'turn') this.accuse(view)
    this.view = view
    this.root.visible = view !== null && view.phase !== 'dark'
    if (!this.root.visible) this.glow.intensity = 0
  }

  private stage(view: OddityView) {
    const room = roomAt(view.floor, view.x, view.z)
    const seats = room ? lectureSeats(view.floor, room.id, view.id) : []
    this.chorus.forEach((group, part) => {
      group.seats = seats
        .filter((_, index) => index % this.chorus.length === part)
        .map((seat, index) => ({ ...seat, y: heightAt(view.floor, seat.x, seat.z), size: 0.96 + ((index * 37) % 11) * 0.011, delay: ((index * 53) % 17) / 17 }))
      group.body.count = group.head.count = group.seats.length
      group.seats.forEach((seat, index) => group.body.setMatrixAt(index, this.sit(group.figure, seat)))
      group.body.instanceMatrix.needsUpdate = true
    })
    const spot = screenFor(view, this.screen, this.beam)
    if (spot) this.glow.position.copy(spot)
    this.lecturer.root.position.set(view.x, heightAt(view.floor, view.x, view.z), view.z)
    this.lecturer.root.rotation.y = view.yaw
    this.written = 0
    this.screen.wipe()
    this.heads(0, 0, null)
  }

  private sit(figure: Figure, seat: Chorus['seats'][number]) {
    const matrix = new THREE.Matrix4().compose(at(seat.x, seat.y, seat.z), new THREE.Quaternion().setFromAxisAngle(UP, seat.yaw), at(seat.size, seat.size, seat.size))
    return matrix.multiply(new THREE.Matrix4().makeTranslation(-figure.hips.x, 0, -figure.hips.z - SEAT_BACK))
  }

  private heads(turned: number, time: number, eye: THREE.Vector3 | null) {
    const pivot = new THREE.Matrix4()
    const back = new THREE.Matrix4()
    const twist = new THREE.Matrix4()
    const tilt = new THREE.Euler(0, 0, 0, 'YXZ')
    const glints = this.glints.geometry.attributes.position as THREE.BufferAttribute
    const spot = new THREE.Vector3()
    let lit = 0
    for (const { figure, seats, head, eyes } of this.chorus) {
      pivot.makeTranslation(figure.neck)
      back.makeTranslation(figure.neck.clone().negate())
      seats.forEach((seat, index) => {
        const toward = eye ? turnTo(seat.yaw, bearing(seat, eye)) : 0
        const sway = Math.sin(time * 0.9) * 0.05
        const jerk = turned > 0.98 ? Math.sin(time * 41 + index) * 0.012 : 0
        tilt.set((1 - turned) * (0.2 + seat.delay * 0.12), toward * turned + sway * (1 - turned) + jerk, turned * (seat.delay - 0.5) * 0.55 + sway * (1 - turned))
        const matrix = this.sit(figure, seat).multiply(pivot).multiply(twist.makeRotationFromEuler(tilt)).multiply(back)
        head.setMatrixAt(index, matrix)
        for (const local of eyes) {
          spot.copy(local).applyMatrix4(matrix)
          glints.setXYZ(lit++, spot.x, spot.y, spot.z)
        }
      })
      head.instanceMatrix.needsUpdate = true
    }
    glints.needsUpdate = true
    this.glints.geometry.setDrawRange(0, lit)
    this.glints.visible = turned > 0.6
  }

  private write({ id, progress }: OddityView) {
    const { context } = this.screen
    const text = strings.lecture.slides[id % strings.lecture.slides.length]
    const target = Math.min(text.length * LINES, Math.floor((0.28 + progress * 0.9) * text.length * LINES))
    if (target <= this.written) return
    context.textBaseline = 'middle'
    for (; this.written < target; this.written++) {
      const row = Math.floor(this.written / text.length)
      const column = this.written % text.length
      const wear = row / LINES
      context.save()
      context.translate(62 + column * (900 / text.length) + Math.sin(this.written * 5.1) * wear * 9, 40 + row * 55 + column * wear * 0.9 + Math.sin(this.written * 2.7) * (2 + wear * 7))
      context.rotate(Math.sin(this.written * 3.3) * (0.05 + wear * 0.22))
      context.font = `${72 + Math.sin(this.written * 1.7) * 6 + wear * 12}px ${HAND}`
      context.fillText(text[column], 0, 0)
      context.restore()
    }
    this.screen.changed()
  }

  private accuse({ id }: OddityView) {
    const { context } = this.screen
    this.screen.wipe()
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.font = `330px ${HAND}`
    context.fillText(strings.lecture.verdicts[id % strings.lecture.verdicts.length], 512, 215, 960)
    context.textAlign = 'left'
    this.screen.changed()
  }

  private pose(time: number, dt: number, turned: number, eye: THREE.Vector3) {
    const { lecturer } = this
    const neck = lecturer.bone('Neck')
    const head = lecturer.bone('Head')
    lecturer.update(dt)
    neck.quaternion.copy(this.neckRest)
    head.quaternion.copy(this.headRest)
    const strokes = 1 - turned
    lecturer.root.updateMatrixWorld(true)
    lecturer.tilt(lecturer.bone('Spine1'), 0.1 + Math.sin(time * 0.7) * 0.02)
    lecturer.tilt(lecturer.bone('R_UpperArm'), -2.02 + Math.sin(time * 5.2) * 0.05 * strokes)
    lecturer.tilt(lecturer.bone('R_Forearm'), -0.34 + Math.sin(time * 8.7) * 0.09 * strokes)
    lecturer.tilt(lecturer.bone('R_UpperArm'), 0.18 + Math.sin(time * 1.1) * 0.16 * strokes, UP)
    lecturer.tilt(neck, 0.3 * strokes)
    const toward = turnTo(lecturer.root.rotation.y, bearing(lecturer.root.position, eye)) * turned
    lecturer.tilt(neck, toward * 0.35, UP)
    lecturer.tilt(head, toward * 0.65, UP)
    lecturer.tilt(head, 0.45 * turned, AHEAD)
  }

  update(dt: number, time: number, eye: THREE.Vector3) {
    const { view } = this
    if (!view || !this.root.visible) return
    this.since += dt
    const turning = view.phase === 'turn'
    const turned = turning ? ease(this.since / 0.28) : 0
    if (!turning) this.write(view)
    this.heads(turned, time, eye)
    this.pose(time, dt, turned, eye)
    const power = turning ? Math.max(0, 1.25 + (this.since < 0.1 ? 1 : 0) - Math.max(0, this.since - 2.2)) : flicker(time, view.id) * ease(this.since * 0.8)
    this.screen.shine(power, time, turning ? 0.12 : 0.02)
    this.beam.shine(power, time)
    this.glow.intensity = power * 26
  }
}
