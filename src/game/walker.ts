import { EYE_CROUCHED, EYE_STANDING, JUMP, PLAYER_RADIUS, SPEED, STAMINA_SECONDS } from '../../shared/rules.ts'
import type { Body, World } from '../../shared/world.ts'

export type Intent = { forward: number; strafe: number; sprint: boolean; crouch: boolean }

const RECOVERY_SECONDS = 9
const REST_SECONDS = 0.7
const SECOND_WIND = 0.3
const LANDING_DIP = 0.14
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
  private rested = 0

  constructor(body: Body) {
    this.body = { ...body }
  }

  place(body: Body, yaw = this.yaw) {
    this.body = { ...body }
    this.yaw = yaw
    this.vx = this.vz = this.height = this.rise = 0
  }

  jump() {
    if (this.height > 0 || this.crouched || this.winded) return
    this.rise = JUMP.speed
    this.stamina = Math.max(0, this.stamina - JUMP.stamina)
    this.rested = 0
  }

  look(dx: number, dy: number) {
    this.yaw -= dx
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - dy))
  }

  step(dt: number, intent: Intent, world: World): boolean {
    const length = Math.hypot(intent.forward, intent.strafe)
    const share = Math.min(1, length)
    this.crouched = intent.crouch
    this.sprinting = intent.sprint && !this.crouched && !this.winded && intent.forward > 0.3 && this.stamina > 0
    const pace = this.crouched ? SPEED.crouch : this.sprinting ? SPEED.sprint : SPEED.walk * (this.winded ? 0.85 : 1)
    const sin = Math.sin(this.yaw)
    const cos = Math.cos(this.yaw)
    const forward = length ? (intent.forward / length) * share * pace : 0
    const strafe = length ? (intent.strafe / length) * share * pace : 0
    const grip = 1 - Math.exp(-dt * (length ? 11 : 14))
    this.vx += (sin * forward - cos * strafe - this.vx) * grip
    this.vz += (cos * forward + sin * strafe - this.vz) * grip
    const before = this.body
    this.body = world.move(before, this.vx * dt, this.vz * dt, PLAYER_RADIUS)
    const travelled = Math.hypot(this.body.x - before.x, this.body.z - before.z)
    this.speed = dt > 0 ? travelled / dt : 0
    this.tire(dt, this.sprinting && this.speed > SPEED.walk)
    this.fall(dt)
    this.eye += ((this.crouched ? EYE_CROUCHED : EYE_STANDING) - this.eye) * (1 - Math.exp(-dt * 10))
    this.sway += (Math.min(1, this.speed / SPEED.sprint) - this.sway) * (1 - Math.exp(-dt * 8))
    const stride = this.crouched ? STRIDE.crouch : this.sprinting ? STRIDE.sprint : STRIDE.walk
    const steps = Math.floor(this.phase)
    if (this.height === 0) this.phase += travelled / stride
    return Math.floor(this.phase) > steps
  }

  private fall(dt: number) {
    this.hasLanded = false
    if (this.rise === 0 && this.height === 0) return
    this.height = Math.max(0, this.height + this.rise * dt - (JUMP.gravity * dt * dt) / 2)
    this.rise -= JUMP.gravity * dt
    if (this.height > 0) return
    this.rise = 0
    this.hasLanded = true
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
