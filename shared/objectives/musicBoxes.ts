import { distance } from '../common/math.ts'
import { REACH } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'
import type { MusicBoxView } from '../game/state.ts'
import type { Body } from '../map/world.ts'

const FRESH_SECONDS = 4

export class MusicBoxes {
  private readonly sim: Simulation
  private readonly seconds: number
  private readonly boxes: MusicBoxView[]

  constructor(sim: Simulation, spots: readonly Body[], seconds: number) {
    this.sim = sim
    this.seconds = seconds
    this.boxes = spots.map((spot) => ({ ...spot, left: 0 }))
  }

  get playing() {
    return this.boxes.filter(({ left }) => left > 0).length / this.boxes.length
  }

  update(dt: number) {
    for (const box of this.boxes) {
      if (box.left === 0) continue
      box.left = Math.max(0, box.left - dt)
      if (box.left === 0) this.tell('stopped', box)
    }
    for (const player of this.sim.players.values()) if (player.hold?.kind === 'toy' && !this.findBox(player, Number(player.hold.subject))) player.hold = null
  }

  begin(player: Player, toy: number) {
    if (this.findBox(player, toy)) player.hold = { kind: 'toy', progress: 0, subject: String(toy) }
  }

  wind(player: Player, toy: number) {
    const box = this.findBox(player, toy)
    if (!box) return
    box.left = this.seconds
    this.tell('wound', box, player.id)
  }

  letGo() {
    for (const player of this.sim.players.values()) if (player.hold?.kind === 'toy') player.hold = null
  }

  view = () => this.boxes.map((box) => ({ ...box, left: Math.ceil(box.left) }))

  private findBox({ body }: Player, toy: number) {
    const box = this.boxes[toy]
    return box && box.floor === body.floor && distance(box, body) <= REACH && box.left < this.seconds - FRESH_SECONDS ? box : null
  }

  private tell(act: 'wound' | 'stopped', { floor, x, z }: Body, player: string | null = null) {
    this.sim.emit({ type: 'toddler', act, player, floor, x, z })
  }
}
