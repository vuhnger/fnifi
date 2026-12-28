import * as THREE from 'three'
import { bearing, clamp, closest, distance } from '../../../shared/common/math.ts'
import type { PubView } from '../../../shared/game/state.ts'
import { CHAIR_HEIGHT, pubSeats } from '../../../shared/map/pubSeats.ts'
import { PUB } from '../../../shared/objectives/pubPlaces.ts'
import type { Point } from '../../../shared/map/world.ts'
import type { Cast } from '../characters/character.ts'
import { UP } from '../engine/geometry.ts'
import { getFloorLevel, getTurn } from '../engine/shapes.ts'
import type { Glasses } from '../objects/glasses.ts'
import { type GuestFigure, type GuestName, createGuest } from './guestFigure.ts'

const NEAR = 2.6
const MOST = { near: 3, far: 60 }
const FURTHEST_TURN = 1.35
const BOUNDS = { height: 0.75, radius: 0.9 }
const MOVE_SECONDS = { turn: 0.22, lift: 0.7 }
const DRINK = { nod: -0.16, fill: 0.55 }
export const guestNames: readonly GuestName[] = ['student1', 'student3']

const { damp, smoothstep, lerp } = THREE.MathUtils
const pickShare = (seat: number, salt: number) => ((seat * 37 + salt * 53) % 101) / 101
export const pickFigure = (seat: number) => seat % guestNames.length
export const pickTint = (seat: number, into: THREE.Color) => into.setHSL(pickShare(seat, 1), 0.18, 0.62 + pickShare(seat, 2) * 0.3)

type Pool = { mesh: THREE.InstancedMesh; poses: THREE.InstancedBufferAttribute }

const matrix = new THREE.Matrix4()
const glass = new THREE.Matrix4()
const color = new THREE.Color()
const place = new THREE.Vector3()
const frustum = new THREE.Frustum()
const bounds = new THREE.Sphere()
const facing = new THREE.Quaternion()
const [from, to] = [0, 1].map(() => ({ place: new THREE.Vector3(), turn: new THREE.Quaternion(), size: new THREE.Vector3() }))

function blend(resting: THREE.Matrix4, lifted: THREE.Matrix4, share: number) {
  resting.decompose(from!.place, from!.turn, from!.size)
  lifted.decompose(to!.place, to!.turn, to!.size)
  return glass.compose(from!.place.lerp(to!.place, share), from!.turn.slerp(to!.turn, share), from!.size)
}

export class Guests {
  readonly root = new THREE.Group()
  private readonly figures: GuestFigure[]
  private readonly pools: { near: Pool; far: Pool }[]
  private attention = 1
  private lift = 0

  constructor(cast: Cast) {
    this.figures = guestNames.map((name) => createGuest(cast, name))
    this.pools = this.figures.map((figure) => ({ near: this.createPool(figure, 'near'), far: this.createPool(figure, 'far') }))
    this.root.visible = false
  }

  private createPool(figure: GuestFigure, detail: 'near' | 'far'): Pool {
    const geometry = figure[detail]
    const poses = new THREE.InstancedBufferAttribute(new Float32Array(MOST[detail] * 3), 3).setUsage(THREE.DynamicDrawUsage)
    const mesh = new THREE.InstancedMesh(geometry.setAttribute('pose', poses), figure.materials, MOST[detail])
    mesh.setColorAt(0, color.setScalar(1))
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    mesh.count = 0
    this.root.add(mesh)
    return { mesh, poses }
  }

  update(dt: number, pub: PubView | null, players: readonly Point[], camera: THREE.Camera, glasses: Glasses) {
    this.root.visible = pub !== null && pub.guests.length > 0
    if (!pub || !this.root.visible) {
      this.attention = 1
      this.lift = 0
      return
    }
    this.attention = damp(this.attention, pub.isWatching ? 1 : 0, 1 / MOVE_SECONDS.turn, dt)
    this.lift = clamp(this.lift + (pub.isWatching ? -dt : dt) / MOVE_SECONDS.lift, 0, 1)
    for (const { near, far } of this.pools) near.mesh.count = far.mesh.count = 0
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(glass.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    for (const seat of pub.guests) this.seat(seat, players, camera.position, glasses)
    for (const { near, far } of this.pools) for (const { mesh, poses } of [near, far]) mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = poses.needsUpdate = true
  }

  private seat(seat: number, players: readonly Point[], eye: THREE.Vector3, glasses: Glasses) {
    const spot = pubSeats[seat]!
    const floor = getFloorLevel(PUB.floor) + spot.y - CHAIR_HEIGHT
    if (!frustum.intersectsSphere(bounds.set(place.set(spot.x, floor + BOUNDS.height, spot.z), BOUNDS.radius))) return
    const index = pickFigure(seat)
    const figure = this.figures[index]!
    const { near, far } = this.pools[index]!
    const { mesh, poses } = distance(spot, eye) < NEAR && near.mesh.count < MOST.near ? near : far
    if (mesh.count === MOST.far) return
    const size = 0.96 + pickShare(seat, 3) * 0.07
    matrix.compose(place.set(spot.x, floor, spot.z), facing.setFromAxisAngle(UP, spot.yaw), from!.size.setScalar(size))
    const lifted = smoothstep(this.lift, pickShare(seat, 4) * 0.25, 1)
    glasses.put(blend(figure.resting, figure.lifted, lifted).premultiply(matrix), DRINK.fill)
    const watched = closest([...players], (player) => distance(player, spot))
    const turning = watched ? clamp(getTurn(spot.yaw, bearing(spot, watched)), -FURTHEST_TURN, FURTHEST_TURN) : 0
    poses.setXYZ(mesh.count, lifted, lerp(DRINK.nod * lifted, 0.05, this.attention), turning * this.attention)
    mesh.setMatrixAt(mesh.count, matrix.multiply(glass.makeTranslation(figure.neck)))
    mesh.setColorAt(mesh.count++, pickTint(seat, color))
  }
}
