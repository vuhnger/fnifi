import { EMOTE, ROW } from '../game/rules.ts'
import type { Player, Simulation } from '../game/simulation.ts'

export const emotes = ['sixSeven', 'ski', 'row'] as const
export type Emote = (typeof emotes)[number]
export type EmoteView = { emote: Emote; since: number }

export const rowPulls = ROW.strokeSeconds.map((seconds, index, all) => {
  const end = all.slice(0, index + 1).reduce((sum, stroke) => sum + stroke, 0)
  return { start: end - seconds * ROW.pullShare, end }
})

export const isEmote = (word: string): word is Emote => emotes.some((emote) => emote === word)

export class Emoting {
  private readonly playing = new Map<string, EmoteView>()
  private readonly readyAt = new Map<string, Partial<Record<Emote, number>>>()
  private readonly sim: Simulation

  constructor(sim: Simulation) {
    this.sim = sim
  }

  reset() {
    this.playing.clear()
    this.readyAt.clear()
  }

  start(player: Player, emote: Emote) {
    const { sim } = this
    const ready = this.readyAt.get(player.id) ?? {}
    if (this.getView(player) || sim.time < (ready[emote] ?? 0)) return
    this.playing.set(player.id, { emote, since: sim.time })
    this.readyAt.set(player.id, { ...ready, [emote]: sim.time + EMOTE.seconds[emote] + EMOTE.restSeconds[emote] })
    if (EMOTE.noise[emote] > 0) {
      sim.noise(player.body, EMOTE.noise[emote])
      sim.objectives.current?.disturb(player)
    }
    sim.emit({ type: 'emote', player: player.id, emote, ...player.body })
  }

  getView({ id, status, held, taken }: Player): EmoteView | null {
    const view = this.playing.get(id)
    if (!view) return null
    if (status === 'active' && !held && !taken && this.sim.time - view.since < EMOTE.seconds[view.emote]) return view
    this.playing.delete(id)
    return null
  }
}
