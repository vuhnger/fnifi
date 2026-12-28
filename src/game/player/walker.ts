import { type Point, approach, bearing, clamp, wrapAngle } from '../../../shared/common/math.ts'
import { EYE_CROUCHED, EYE_STANDING, JUMP, JUMP_HEIGHT, LEDGE, PLAYER_RADIUS, SPEED, STAMINA_SECONDS, SWIM } from '../../../shared/game/rules.ts'
import type { Correction, Position } from '../../../shared/game/state.ts'
import { POND_FLOOR, type WaterPoint, isInPond, swim } from '../../../shared/map/pond.ts'
import { type Body, type World, groundAt } from '../../../shared/map/world.ts'

export type Intent = { forward: number; strafe: number; sprint: boolean; crouch: boolean }

const RECOVERY_SECONDS = 9
const MAX_LEAD = 3
const REST_SECONDS = 0.7
const LANDING_DIP = 0.14
const LANDING_SECONDS = 0.1
const HAULED = { pitch: 0.62 }
const MOVED = { ease: 11, turn: 5 }
const STRIDE = { walk: 0.78, sprint: 1.15, crouch: 0.62, ski: 2.4, swim: 1.9 }
const SKI_GRIP = 2
const SWIM_GRIP = 1.9
const TOW_RATE = 9
const GRIP = { going: 11, stopping: 14 }
const TIPSY = { grip: 4.5, veer: 0.34 }
type Gait = Exclude<keyof typeof STRIDE, 'swim'>
const SKI_INTENT: Intent = { forward: 1, strafe: 0, sprint: false, crouch: false }

export class Walker {
  body: Body
  yaw = 0
  pitch = 0
  stamina = 1
  crouched = false
  sprinting = false
  isSkiing = false
  tipsy = 0
  speed = 0
  height = 0
  hasLanded = false
  eye = EYE_STANDING
  phase = 0
  sway = 0
  pull = 0
  private paddle = 0
  private vx = 0
  private vz = 0
  private rise = 0
  private landing = 0
  private rested = 0
  private veered = 0

  constructor(body: Position) {
    this.body = { ...body }
    this.place(body)
  }

  place(body: Position, yaw = this.yaw) {
    this.body = { floor: body.floor, x: body.x, z: body.z }
    this.yaw = yaw
    this.vx = this.vz = this.rise = 0
    this.height = isInPond(body) ? (body.height ?? 0) : 0
  }

  correct({ body, asked }: Correction, world: World) {
    const x = this.body.x - asked.x
    const z = this.body.z - asked.z
    if (asked.floor !== this.body.floor || body.floor !== asked.floor || Math.hypot(x, z) > MAX_LEAD) return this.place(body)
    if (isInPond(body)) return this.settle(body, { x, y: this.height - (asked.height ?? 0), z })
    this.body = world.move(body, x, z, PLAYER_RADIUS, JUMP_HEIGHT)
  }

  beHauled(dt: number, body: Body, hauler: Body) {
    this.beMoved(dt, body, bearing(this.body, hauler), HAULED.pitch)
  }

  beMoved(dt: number, { floor, x, z }: Body, yaw: number, pitch: number) {
    const ease = approach(dt, MOVED.ease)
    const turn = approach(dt, MOVED.turn)
    const { body } = this
    this.place({ floor, x: body.x + (x - body.x) * ease, z: body.z + (z - body.z) * ease }, this.yaw + wrapAngle(yaw - this.yaw) * turn)
    this.pitch += (pitch - this.pitch) * turn
    this.speed = this.sway = 0
  }

  beTowed(dt: number, { x, z, height }: Body & { height: number }) {
    const ease = approach(dt, TOW_RATE)
    this.settle({ ...this.body, height: this.height }, { x: (x - this.body.x) * ease, y: (height - this.height) * ease, z: (z - this.body.z) * ease })
    this.vx = this.vz = this.rise = 0
  }

  face(dt: number, at: Point) {
    const turn = approach(dt, MOVED.turn)
    this.yaw += wrapAngle(bearing(this.body, at) - this.yaw) * turn
    this.pitch -= this.pitch * turn
  }

  jump() {
    if (isInPond(this.body)) {
      this.paddle = 1
      return
    }
    if (this.height > 0 || this.landing > 0 || this.crouched) return
    this.rise = JUMP.speed
  }

  look(dx: number, dy: number) {
    this.yaw -= dx
    this.pitch = clamp(this.pitch - dy, -1.45, 1.45)
  }

  step(dt: number, wanted: Intent, world: World, share = 1): boolean {
    if (isInPond(this.body)) return this.swim(dt, wanted, share)
    const intent = this.isSkiing ? SKI_INTENT : wanted
    const gait = this.chooseGait(intent)
    this.steer(dt, intent, SPEED[gait === 'ski' ? 'sprint' : gait] * share)
    const before = this.body
    this.body = world.move(before, this.vx * dt, this.vz * dt, PLAYER_RADIUS, this.height)
    const drop = groundAt(before.floor, before.x, before.z) - groundAt(this.body.floor, this.body.x, this.body.z)
    if (Math.abs(drop) > LEDGE) this.height = Math.max(0, this.height + drop)
    const travelled = Math.hypot(this.body.x - before.x, this.body.z - before.z)
    this.speed = dt > 0 ? travelled / dt : 0
    this.tire(dt, intent.sprint)
    this.fall(dt)
    this.eye += ((this.crouched ? EYE_CROUCHED : EYE_STANDING) - this.eye) * approach(dt, 10)
    this.sway += (Math.min(1, this.speed / SPEED.sprint) - this.sway) * approach(dt, 8)
    const steps = Math.floor(this.phase)
    if (this.height === 0) this.phase += travelled / STRIDE[gait]
    return !this.isSkiing && Math.floor(this.phase) > steps
  }

  private swim(dt: number, { forward, strafe, sprint, crouch }: Intent, share: number) {
    this.crouched = false
    this.sprinting = sprint && forward > 0
    const lift = this.paddle - Number(crouch)
    this.paddle = 0
    const [sin, cos, level] = [Math.sin(this.yaw), Math.cos(this.yaw), Math.cos(this.pitch)]
    const way = { x: sin * level * forward - cos * strafe, y: Math.sin(this.pitch) * forward + lift, z: cos * level * forward + sin * strafe }
    const scale = (SWIM[this.sprinting ? 'sprint' : 'cruise'] * share) / Math.max(1, Math.hypot(way.x, way.y, way.z))
    const grip = approach(dt, SWIM_GRIP)
    this.vx += (way.x * scale - this.vx) * grip
    this.vz += (way.z * scale - this.vz) * grip
    this.rise += (way.y * scale - this.rise) * grip
    const { x, z } = this.body
    const before = this.height
    this.settle({ ...this.body, height: before }, { x: this.vx * dt, y: (this.rise - this.pull) * dt, z: this.vz * dt })
    this.speed = dt > 0 ? Math.hypot(this.body.x - x, this.height - before, this.body.z - z) / dt : 0
    this.sway += (Math.min(1, this.speed / SWIM.sprint) - this.sway) * approach(dt, 3)
    const strokes = Math.floor(this.phase)
    this.phase += (this.speed * dt) / STRIDE.swim
    return Math.floor(this.phase) > strokes
  }

  private settle({ x, z, height = 0 }: Position, by: WaterPoint) {
    const at = swim({ x, y: height, z }, by, SWIM.radius)
    this.body = { floor: POND_FLOOR, x: at.x, z: at.z }
    this.height = at.y
  }

  private chooseGait(intent: Intent): Gait {
    this.crouched = intent.crouch
    this.sprinting = !this.isSkiing && intent.sprint && !this.crouched && intent.forward > 0.3 && this.stamina > 0
    if (this.isSkiing) return 'ski'
    return this.crouched ? 'crouch' : this.sprinting ? 'sprint' : 'walk'
  }

  private steer(dt: number, { forward, strafe }: Intent, pace: number) {
    const length = Math.hypot(forward, strafe)
    const scale = pace / Math.max(1, length)
    this.veered += dt
    const heading = this.yaw + Math.sin(this.veered * 1.3) * Math.sin(this.veered * 0.41 + 1) * TIPSY.veer * this.tipsy
    const sin = Math.sin(heading)
    const cos = Math.cos(heading)
    const firm = length ? GRIP.going : GRIP.stopping
    const grip = approach(dt, this.isSkiing ? SKI_GRIP : firm + (TIPSY.grip - firm) * this.tipsy)
    this.vx += ((sin * forward - cos * strafe) * scale - this.vx) * grip
    this.vz += ((cos * forward + sin * strafe) * scale - this.vz) * grip
  }

  private fall(dt: number) {
    this.hasLanded = false
    this.landing -= dt
    if (this.rise === 0 && this.height === 0) return
    this.height = Math.max(0, this.height + this.rise * dt - (JUMP.gravity * dt * dt) / 2)
    this.rise -= JUMP.gravity * dt
    if (this.height > 0) return
    this.rise = 0
    this.hasLanded = true
    this.landing = LANDING_SECONDS
    this.eye -= LANDING_DIP
  }

  private tire(dt: number, isPushing: boolean) {
    const isStraining = this.sprinting && this.speed > SPEED.walk
    const isSpent = isPushing && this.stamina === 0 && this.speed > SPEED.crouch
    this.rested = isStraining || isSpent ? 0 : this.rested + dt
    if (isStraining) this.stamina = Math.max(0, this.stamina - dt / STAMINA_SECONDS)
    else if (this.rested > REST_SECONDS) this.stamina = Math.min(1, this.stamina + dt / RECOVERY_SECONDS)
  }
}
