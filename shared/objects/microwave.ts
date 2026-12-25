import { MICROWAVE } from '../map/building.ts'
import { MICROWAVE_SECONDS, REACH, hasRoom } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { MicrowaveStage, MicrowaveView } from '../game/state.ts'
import { gap } from '../monster/walker.ts'
import type { Body } from '../map/world.ts'

const RECLAIM_REACH = 1.6
const FRONT: Body = { floor: MICROWAVE.floor, x: MICROWAVE.x + Math.sin(MICROWAVE.yaw) * 0.8, z: MICROWAVE.z + Math.cos(MICROWAVE.yaw) * 0.8 }

export class Microwave {
  private stage: MicrowaveStage = 'empty'
  private left = 0
  private isWanted = false
  private readonly sim: Simulation

  constructor(sim: Simulation) {
    this.sim = sim
  }

  view(): MicrowaveView {
    return { stage: this.stage, left: this.left, wanted: this.isWanted }
  }

  reset() {
    this.stage = 'empty'
    this.left = 0
    this.isWanted = false
  }

  accepts(player: Player) {
    if (this.sim.finale || gap(player.body, MICROWAVE) > REACH) return false
    if (player.bag.includes('socks')) return this.stage === 'empty' && this.sim.powered
    return this.stage === 'done' && hasRoom(player.bag, 'socks')
  }

  use(player: Player) {
    if (!this.accepts(player)) return
    if (this.stage === 'done') {
      this.stage = 'empty'
      player.bag.push('socks')
      return this.sim.emit({ type: 'pickup', player: player.id, kind: 'socks', note: 0, machine: null })
    }
    player.bag.splice(player.bag.indexOf('socks'), 1)
    this.stage = 'running'
    this.left = MICROWAVE_SECONDS
    this.sim.emit({ type: 'microwave', state: 'started' })
  }

  returnFrom(player: Player) {
    if (!this.isWanted || !player.bag.includes('socks')) return
    player.bag.splice(player.bag.indexOf('socks'), 1)
    this.satisfy()
  }

  update(dt: number) {
    if (this.stage === 'running' && this.sim.powered) this.cook(dt)
    if (!this.isWanted) return
    const carrier = this.sim.standing().find((player) => player.bag.includes('socks')) ?? null
    const dropped = this.sim.items.find((item) => item.kind === 'socks')
    const spot = this.stage !== 'empty' ? FRONT : (carrier?.body ?? dropped ?? null)
    if (!spot || this.sim.finale) return this.release()
    const { monster } = this.sim
    monster.demand(spot, carrier)
    if (carrier || !monster.canReclaim || gap(monster.body, spot) > RECLAIM_REACH) return
    if (dropped) this.sim.removeItem(dropped.id)
    this.stage = 'empty'
    this.satisfy()
    monster.retreat()
  }

  private cook(dt: number) {
    this.left = Math.max(0, this.left - dt)
    if (this.left > 0) return
    this.stage = 'done'
    this.sim.emit({ type: 'microwave', state: 'done' })
    if (this.sim.finale) return
    this.isWanted = true
    if (this.sim.monster.state === 'absent') this.sim.monster.arrive()
    this.sim.emit({ type: 'voice', line: 'rage' })
  }

  private release() {
    this.isWanted = false
    this.sim.monster.demand(null, null)
  }

  private satisfy() {
    this.release()
    this.sim.monster.sate()
    this.sim.emit({ type: 'microwave', state: 'returned' })
  }
}
