import { describe, expect, it } from 'vitest'
import type { Simulation } from '../../shared/game/simulation.ts'
import type { Lecture } from '../../shared/objectives/lecture.ts'
import { fill, strings } from '../../src/locales/strings.ts'
import { describeFootage, describeTrance } from '../../src/ui/hud/lecture.ts'
import { messageFor } from '../../src/ui/hud/messages.ts'
import { describeTask } from '../../src/ui/hud/task.ts'
import { attend, createLecture, look, reachStage, takeSeat } from '../support/hall.ts'

const { cursedLecture: words, steps, toasts } = strings
const taskOf = (sim: Simulation, id: string) => describeTask(sim.snapshot(id), id, null)

function reachHunt(sim: Simulation, lecture: Lecture) {
  reachStage(sim, lecture, 'cut')
  const { victim } = lecture.view()!.lecture!
  const other = [...sim.players.keys()].find((id) => id !== victim)!
  attend(sim, lecture, 15, () => lecture.stage === 'hunt')
  return { victim: victim!, other }
}

describe('the lecture on the HUD', () => {
  it('sends you to a seat, then names who everybody waits for', () => {
    const { sim, lecture } = createLecture(2)
    sim.update(0.05)
    expect(taskOf(sim, 'p0')?.text).toBe(steps.seat.go)
    takeSeat(sim, lecture, 'p0', 0)
    attend(sim, lecture, 1)
    expect(taskOf(sim, 'p0')?.text).toBe(fill(words.waiting, { names: 'Player1' }))
  })

  it('tells the one who looks away to look back, and the others who it is', () => {
    const { sim, lecture } = createLecture(2)
    reachStage(sim, lecture, 'watch')
    attend(sim, lecture, 2)
    expect(taskOf(sim, 'p0')).toMatchObject({ text: words.watch, tone: 'goal' })
    attend(sim, lecture, 3, undefined, (id) => look(sim, lecture, id, id === 'p1' ? Math.PI : 0))
    expect(taskOf(sim, 'p0')?.text).toBe(fill(words.paused, { names: 'Player1' }))
    expect(taskOf(sim, 'p1')).toMatchObject({ text: words.lookBack, tone: 'danger' })
  })

  it('tells the others to hide and the possessed how long is left, without saying who it is', () => {
    const { sim, lecture } = createLecture(3)
    const { victim, other } = reachHunt(sim, lecture)
    expect(taskOf(sim, other)).toMatchObject({ icon: 'hide', text: words.hide })
    expect(taskOf(sim, victim)).toBeNull()
    attend(sim, lecture, 8, () => sim.possession.view()?.state === 'hunt')
    const snapshot = sim.snapshot(other)
    expect(taskOf(sim, other)?.text).toMatch(/\d+ s/)
    expect(describeTrance(snapshot.possession, 'E')).toMatch(/\d+ s.*E/)
    expect(messageFor({ type: 'possession', act: 'waking', player: null, floor: 0, x: 0, z: 0 }, { self: other, snapshot })).toBeNull()
    const message = messageFor({ type: 'possession', act: 'stunned', player: null, floor: 0, x: 0, z: 0 }, { self: other, snapshot })
    expect(message?.text).toBe(toasts.possession.stunned)
    expect(message?.text).not.toContain(sim.players.get(victim)!.name)
  })

  it('stamps the camera picture with the room and a clock that runs', () => {
    expect(describeFootage('Smalltalk', '23:40', 125.4)).toBe(`${words.camera}  Smalltalk  23:40:05`)
  })
})
