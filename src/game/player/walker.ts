import { approach, bearing, wrapAngle } from '../../../shared/common/math.ts'
import { EYE_CROUCHED, EYE_STANDING, JUMP, JUMP_HEIGHT, LEDGE, PLAYER_RADIUS, SPEED, STAMINA_SECONDS } from '../../../shared/game/rules.ts'
import type { Correction } from '../../../shared/game/state.ts'
import { type Body, type World, groundAt } from '../../../shared/map/world.ts'

export type Intent = { forward: number; strafe: number; sprint: boolean; crouch: boolean }

const RECOVERY_SECONDS = 9
const MAX_LEAD = 3
const REST_SECONDS = 0.7
const SECOND_WIND = 0.3
const WINDED_PACE = 0.85
const LANDING_DIP = 0.14
const LANDING_SECONDS = 0.1
const HAULED = { ease: 11, turn: 5, pitch: 0.62 }
const STRIDE = { walk: 0.78, sprint: 1.15, crouch: 0.62 }

export class Walker {
  body: Body
  yaw = 0
  pitch = 0
  stamina = 1
  winded = false
  crouched = false
  sprinting = false
  speed = 0
  height = 0
  hasLanded = false
  eye = EYE_STANDING
  phase = 0
  sway = 0
  private vx = 0
  private vz = 0
  private rise = 0
  private landing = 0
  private rested = 0

  constructor(body: Body) {
    this.body = { ...body }
  }

  place(body: Body, yaw = this.yaw) {
    this.body = { ...body }
    this.yaw = yaw
    this.vx = this.vz = this.height = this.rise = 0
  }

  correct({ body, asked }: Correction, world: World) {
    const x = this.body.x - asked.x
    const z = this.body.z - asked.z
    if (asked.floor !== this.body.floor || Math.hypot(x, z) > MAX_LEAD) return this.place(body)
    this.body = world.move(body, x, z, PLAYER_RADIUS, JUMP_HEIGHT)
  }

  beHauled(dt: number, { floor, x, z }: Body, hauler: Body) {
    const ease = approach(dt, HAULED.ease)
    const { body } = this
    this.place({ floor, x: body.x + (x - body.x) * ease, z: body.z + (z - body.z) * ease }, this.yaw + wrapAngle(bearing(this.body, hauler) - this.yaw) * approach(dt, HAULED.turn))
    this.pitch += (HAULED.pitch - this.pitch) * approach(dt, HAULED.turn)
    this.speed = this.sway = 0
  }

  jump() {
    if (this.height > 0 || this.landing > 0 || this.crouched) return
    this.rise = JUMP.speed
  }

  look(dx: number, dy: number) {
    this.yaw -= dx
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy))
  }

  step(dt: number, intent: Intent, world: World, share = 1): boolean {
    this.crouched = intent.crouch
    this.sprinting = intent.sprint && !this.crouched && !this.winded && intent.forward > 0.3 && this.stamina > 0
    const gait = this.crouched ? 'crouch' : this.sprinting ? 'sprint' : 'walk'
    this.steer(dt, intent, SPEED[gait] * (this.winded && gait === 'walk' ? WINDED_PACE : 1) * share)
    const before = this.body
    this.body = world.move(before, this.vx * dt, this.vz * dt, PLAYER_RADIUS, this.height)
    const drop = groundAt(before.floor, before.x, before.z) - groundAt(this.body.floor, this.body.x, this.body.z)
    if (Math.abs(drop) > LEDGE) this.height = Math.max(0, this.height + drop)
    const travelled = Math.hypot(this.body.x - before.x, this.body.z - before.z)
    this.speed = dt > 0 ? travelled / dt : 0
    this.tire(dt, this.sprinting && this.speed > SPEED.walk)
    this.fall(dt)
    this.eye += ((this.crouched ? EYE_CROUCHED : EYE_STANDING) - this.eye) * approach(dt, 10)
    this.sway += (Math.min(1, this.speed / SPEED.sprint) - this.sway) * approach(dt, 8)
    const steps = Math.floor(this.phase)
    if (this.height === 0) this.phase += travelled / STRIDE[gait]
    return Math.floor(this.phase) > steps
  }

  private steer(dt: number, { forward, strafe }: Intent, pace: number) {
    const length = Math.hypot(forward, strafe)
    const scale = pace / Math.max(1, length)
    const sin = Math.sin(this.yaw)
    const cos = Math.cos(this.yaw)
    const grip = approach(dt, length ? 11 : 14)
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

  private tire(dt: number, straining: boolean) {
    if (straining) {
      this.rested = 0
      this.stamina = Math.max(0, this.stamina - dt / STAMINA_SECONDS)
      if (this.stamina === 0) this.winded = true
      return
    }
    this.rested += dt
    if (this.rested > REST_SECONDS) this.stamina = Math.min(1, this.stamina + dt / RECOVERY_SECONDS)
    if (this.stamina >= SECOND_WIND) this.winded = false
  }
}
