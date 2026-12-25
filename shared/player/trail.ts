import { Charges } from './charges.ts'
import { bearing, distance, pointAhead, roundToHundredths } from '../common/math.ts'
import { type Rng, createRng } from '../common/rng.ts'
import { EYE_STANDING, UV_LAMP } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { Body } from '../map/world.ts'

export type Mark = Body & { yaw: number; isBare: boolean }
export type ShineEvent = Body & { type: 'shine'; player: string; left: number; marks: Mark[] }

export class Trail {
  private readonly sim: Simulation
  private readonly charges = new Charges('uvLamp', UV_LAMP)
  private rng: Rng = createRng(0)
  private time = 0
  private steps: (Mark & { time: number })[] = []

  constructor(sim: Simulation) {
    this.sim = sim
  }

  reset(seed: number) {
    this.rng = createRng(seed)
    this.charges.reset()
    this.steps = []
    this.time = 0
  }

  update(dt: number) {
    const { monster } = this.sim
    this.time += dt
    this.charges.update(dt)
    if (monster.state === 'absent') return
    const last = this.steps.at(-1)
    const { floor, x, z } = monster.body
    const gap = last && last.floor === floor ? distance(last, monster.body) : Infinity
    if (gap < UV_LAMP.stride) return
    const yaw = last && gap < UV_LAMP.stride * 3 ? bearing(last, monster.body) : monster.yaw
    this.steps.push({ floor, x: roundToHundredths(x), z: roundToHundredths(z), yaw: roundToHundredths(yaw), isBare: false, time: this.time })
    this.steps = this.steps.filter((step) => step.time > this.time - UV_LAMP.memorySeconds)
  }

  shine(player: Player, yaw: number) {
    const left = this.charges.spend(player)
    if (left === null) return
    const { body } = player
    const his = this.steps.filter((step) => step.floor === body.floor && distance(step, body) < UV_LAMP.range).map(({ floor, x, z, yaw, isBare }) => ({ floor, x, z, yaw, isBare }))
    const bare = this.sim.night >= UV_LAMP.fromNight && this.rng() < UV_LAMP.followedChance ? this.follow(body, yaw) : []
    this.sim.emit({ type: 'shine', player: player.id, ...body, left, marks: [...his, ...bare] })
  }

  private follow({ floor, x, z }: Body, yaw: number): Mark[] {
    const at = (step: number) => {
      const spot = pointAhead({ x, z }, yaw, -(UV_LAMP.heel + step * UV_LAMP.stride))
      return { floor, x: roundToHundredths(spot.x), z: roundToHundredths(spot.z), yaw: roundToHundredths(yaw), isBare: true }
    }
    const steps = Array.from({ length: UV_LAMP.followers }, (_, step) => at(step))
    const wall = steps.findIndex((mark) => !this.sim.world.clear(floor, { x, z }, mark, EYE_STANDING))
    return wall < 0 ? steps : steps.slice(0, wall)
  }
}
