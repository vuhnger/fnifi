import { type Point, distance } from '../../shared/common/math.ts'
import { type Player, Simulation } from '../../shared/game/simulation.ts'
import type { Input } from '../../shared/game/state.ts'
import { type Fixture, type Replica, findCenter } from '../../shared/map/replica.ts'
import { CONSOLE_SEAT, TELETYPE_FRONT } from '../../shared/map/terminals.ts'
import { PLAYER_RADIUS, SPEED } from '../../shared/game/rules.ts'

export const FRAME = 1 / 20
const PATIENCE = 4.5

export function crew(count: number, { night = 2, seed = 7 } = {}) {
  const sim = new Simulation(seed)
  const players = Array.from({ length: count }, (_, index) => sim.addPlayer(`p${index}`, `P${index}`)!)
  sim.startNight(night)
  sim.drain()
  return { sim, players, player: players[0] }
}

export function enter(sim: Simulation, ...players: Player[]) {
  for (const player of players) {
    player.body = { ...TELETYPE_FRONT }
    sim.act(player.id, { type: 'teletype' })
  }
}

export function operate(sim: Simulation, player: Player) {
  player.body = { ...CONSOLE_SEAT.stand }
  sim.act(player.id, { type: 'console' })
}

export const findRun = (sim: Simulation) => sim.descent.view().run!
export const stand = (player: Player): Input => ({ ...player.body, yaw: player.yaw, pitch: 0, crouched: false, height: 0, light: true })

export function stepTo(sim: Simulation, player: Player, to: Point, speed: number = SPEED.walk) {
  const away = distance(player.body, to)
  const stride = Math.min(away, speed * FRAME)
  const next = away > 0 ? sim.world.move(player.body, ((to.x - player.body.x) / away) * stride, ((to.z - player.body.z) / away) * stride, PLAYER_RADIUS) : player.body
  sim.applyInput(player.id, { ...stand(player), x: next.x, z: next.z })
}

export const walkTowards = (sim: Simulation, player: Player, to: Point, speed?: number) => stepTo(sim, player, sim.world.replica!.next(player.body, to) ?? player.body, speed)

export class Visitor {
  private readonly sim: Simulation
  readonly player: Player
  private refuge: Point | null = null

  constructor(sim: Simulation, player: Player) {
    this.sim = sim
    this.player = player
  }

  act() {
    const { sim, player } = this
    const replica = sim.world.replica!
    const { layout } = replica
    const run = findRun(sim)
    if (run.isFed) return this.use(layout.stairs, () => sim.act(player.id, { type: 'descend' }))
    if (run.cards >= run.needed) return this.work(replica, [layout.reader], () => sim.act(player.id, { type: 'hold', kind: 'deck' }))
    const left = layout.punches.filter((_, index) => run.punches[index] < 1)
    this.work(replica, left, (fixture) => sim.act(player.id, { type: 'hold', kind: 'card', punch: layout.punches.indexOf(fixture) }))
  }

  private dangerAt(replica: Replica, at: Point) {
    return Math.min(...findRun(this.sim).processes.filter(({ wake }) => wake === 'still').map((process) => replica.lengthTo(process, at)), Infinity)
  }

  private work(replica: Replica, fixtures: readonly Fixture[], use: (fixture: Fixture) => void) {
    const { player } = this
    if (player.hold && this.dangerAt(replica, player.body) > PATIENCE) return
    if (this.refuge) return this.lure(replica, this.refuge)
    const safest = [...fixtures].sort((a, b) => this.dangerAt(replica, b) - this.dangerAt(replica, a))[0]
    if (this.dangerAt(replica, safest) > PATIENCE * 2) return this.use(safest, () => use(safest))
    const field = fixtures.map((fixture) => replica.stepsFrom(fixture))
    const cells = replica.layout.cells.map((_, cell) => cell).filter((cell) => field[0][cell] < Infinity)
    const far = (cell: number) => Math.min(...field.map((steps) => steps[cell]))
    this.refuge = findCenter(replica.layout, cells.sort((a, b) => far(b) - far(a))[0])
  }

  private lure(replica: Replica, refuge: Point) {
    if (this.dangerAt(replica, refuge) <= PATIENCE) this.refuge = null
    else if (distance(this.player.body, refuge) > 0.4) walkTowards(this.sim, this.player, refuge)
  }

  private use(fixture: Point, reach: () => void) {
    const replica = this.sim.world.replica!
    if (distance(this.player.body, fixture) < 1.9 && replica.roomAt(this.player.body) === replica.roomAt(fixture)) return reach()
    walkTowards(this.sim, this.player, fixture)
  }
}
