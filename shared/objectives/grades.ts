import { type Point, angleOff, distance, pointAhead } from '../common/math.ts'
import { type Rng, pick, shuffled } from '../common/rng.ts'
import type { Player } from '../game/simulation.ts'
import { type Grade, type GradesView, grades } from '../game/state.ts'
import { type Prop, props } from '../map/furniture/furniture.ts'
import type { Body } from '../map/world.ts'
import type { Placement } from './sites.ts'

export const GRADING_HALL = { floor: 0, room: 'simula' } as const
const MARK = { gap: 0.72, reach: 0.45, before: 1.3 }
const BEAM = { reach: 3.4, turn: 0.9 }
const MOST_ALIKE = 2
const PROTOCOL = { aside: 0.3, behind: 0.22 }

const findFixture = (model: Prop['model']) => props.find((prop) => prop.floor === GRADING_HALL.floor && prop.room === GRADING_HALL.room && prop.model === model)!

export const blackboard = findFixture('board')
export const teacherDesk = findFixture('seminarTable')

export const beforeBoard = (metres: number, aside = 0): Body => ({ floor: GRADING_HALL.floor, ...pointAhead(pointAhead(blackboard, blackboard.yaw, metres), blackboard.yaw + Math.PI / 2, aside) })

export const marks: readonly (Point & { grade: Grade })[] = grades.map((grade, index) => ({ grade, ...beforeBoard(MARK.before, (index - (grades.length - 1) / 2) * MARK.gap) }))

export const protocolSite: Placement = { ...GRADING_HALL, kind: 'protocol', yaw: Math.PI, x: teacherDesk.x + PROTOCOL.aside, z: teacherDesk.z - PROTOCOL.behind }

export const markUnder = (body: Body) => marks.find((mark) => body.floor === GRADING_HALL.floor && distance(mark, body) < MARK.reach)?.grade ?? null

const castsShadow = ({ body, yaw }: Player) => body.floor === GRADING_HALL.floor && distance(body, blackboard) < BEAM.reach && angleOff(body, yaw, blackboard) < BEAM.turn

export class Gradebook {
  private readonly worn = new Map<string, Grade>()
  private readonly rng: Rng
  private struck: { player: string; left: number } | null = null

  constructor(rng: Rng) {
    this.rng = rng
  }

  getGrade({ id }: Player) {
    return this.worn.get(id) ?? null
  }

  deal(players: readonly Player[]) {
    this.worn.clear()
    this.struck = null
    this.fill(players)
  }

  fill(players: readonly Player[]) {
    for (const { id } of players) if (!this.worn.has(id)) this.worn.set(id, this.draw())
  }

  private draw() {
    const inUse = [...this.worn.values()]
    return pick(this.rng, grades.filter((grade) => inUse.filter((other) => other === grade).length < MOST_ALIKE))
  }

  restamp(players: readonly Player[]) {
    const [first, ...others] = shuffled(this.rng, players)
    const old = this.getGrade(first)!
    const second = others.find((other) => this.getGrade(other) !== old)
    this.worn.set(first.id, second ? this.getGrade(second)! : shuffled(this.rng, grades).find((grade) => grade !== old)!)
    if (second) this.worn.set(second.id, old)
  }

  strike({ id }: Player, seconds: number) {
    this.struck = { player: id, left: seconds }
  }

  update(dt: number) {
    if (this.struck && (this.struck.left -= dt) <= 0) this.struck = null
  }

  private legible(id: string) {
    return this.struck?.player === id ? null : this.worn.get(id)!
  }

  viewWorn(viewer: string | undefined, standing: readonly Player[]): Pick<GradesView, 'worn' | 'shadow'> {
    const [last] = standing
    const isAlone = standing.length === 1 && last.id === viewer && this.worn.has(last.id)
    return {
      worn: [...this.worn.keys()].filter((id) => id !== viewer).map((player) => ({ player, grade: this.legible(player) })),
      shadow: isAlone && castsShadow(last) ? this.legible(last.id) : null,
    }
  }
}
