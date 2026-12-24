import type { Look } from '../../../../shared/player/look.ts'
import type { PlayerStatus, PlayerView, Snapshot } from '../../../../shared/game/state.ts'
import { type Pose, Track } from '../../engine/track.ts'

const SAMPLE_SECONDS = 0.5
const FORGET_SECONDS = 2

type Posture = { status: PlayerStatus; crouched: boolean }
export type Recollection = { pose: Pose; crouched: boolean; lying: boolean }

export class Trace {
  readonly look: Look
  private readonly track = new Track(Infinity)
  private readonly postures: (Posture & { time: number })[] = []
  private end = 0

  constructor(look: Look) {
    this.look = look
  }

  push(time: number, view: PlayerView) {
    const { status, crouched } = view
    const last = this.postures.at(-1)
    this.track.push(time, view)
    if (last?.status !== status || last.crouched !== crouched) this.postures.push({ time, status, crouched })
    this.end = time
  }

  at(time: number): Recollection | null {
    const pose = time > this.end + FORGET_SECONDS ? null : this.track.at(time)
    const posture = this.postures.findLast((entry) => entry.time <= time)
    if (!pose || !posture) return null
    const lying = posture.status === 'downed' || posture.status === 'dead'
    return lying || posture.status === 'active' ? { pose, crouched: posture.crouched, lying } : null
  }
}

export class NightMemory {
  private current = new Map<string, Trace>()
  private latest = -Infinity
  private night = 0

  record({ night, elapsed, phase, players }: Pick<Snapshot, 'night' | 'elapsed' | 'phase' | 'players'>): Trace[] | null {
    if (phase !== 'playing') return null
    const isNew = night !== this.night || elapsed < this.latest
    const last = isNew ? [...this.current.values()] : null
    if (isNew) this.current = new Map()
    else if (elapsed < this.latest + SAMPLE_SECONDS) return null
    this.night = night
    this.latest = elapsed
    for (const view of players) {
      const trace = this.current.get(view.id) ?? new Trace(view.look)
      this.current.set(view.id, trace)
      trace.push(elapsed, view)
    }
    return last
  }
}
