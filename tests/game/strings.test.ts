import { describe, expect, it } from 'vitest'
import { MACHINE, MACHINES } from '../../shared/map/building.ts'
import { props } from '../../shared/map/furniture/furniture.ts'
import { ROBOT_LINES } from '../../shared/oddities/oddity.ts'
import { LAST_NIGHT, isTowerSpot } from '../../shared/game/rules.ts'
import { finaleStages } from '../../shared/game/state.ts'
import { fill, strings } from '../../src/locales/strings.ts'
import { labelled } from '../../src/render/map/signs/plateSpots.ts'

const textsIn = (value: unknown): string[] => (typeof value === 'string' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(textsIn) : [])

describe('the texts', () => {
  it('fill in every named value, also when it looks like a pattern', () => {
    expect(fill('{name} has {count}, {name}', { name: 'Ada$&', count: 2 })).toBe('Ada$& has 2, Ada$&')
  })

  it('have one entry per night and robot line', () => {
    expect(strings.nights).toHaveLength(LAST_NIGHT)
    expect(strings.robot.lines).toHaveLength(ROBOT_LINES)
  })

  it('name every bottle machine by the floor it stands on, the canteen or the tower', () => {
    expect(strings.machines).toHaveLength(MACHINES.length)
    MACHINES.forEach((machine, index) => {
      const place = isTowerSpot(machine) ? `floor ${machine.floor + 1} of the master tower` : machine === MACHINE ? 'canteen' : `floor ${machine.floor + 1}`
      expect(strings.machines[index]).toContain(place)
    })
  })

  it('tell two notes and a new sheet on every clipboard each night', () => {
    expect(strings.notes).toHaveLength(LAST_NIGHT * 2)
    for (const { nights } of Object.values(strings.clipboards)) expect(nights).toHaveLength(LAST_NIGHT)
  })

  it('have one entry per stage of a finale', () => {
    expect(strings.finale.pantemannen).toHaveLength(finaleStages.pantemannen.length)
    expect(strings.finale.surgeon).toHaveLength(finaleStages.surgeon.length)
    expect(strings.finale.both).toHaveLength(finaleStages.both.length)
  })

  it('are English without dashes or placeholder stars', () => {
    expect(textsIn(strings).filter((text) => /[\u2013\u2014*æøåÆØÅ]/.test(text))).toEqual([])
  })

  it('never repeat on two things in the building', () => {
    const { notes, clipboards, posters, whiteboards, scrawls, plateScrawls, cube, lecture, printer, projector, robot, memes, societies, touches } = strings
    const stories = notes.map(({ text }) => text)
    const turned: Record<string, string[]> = memes.turned
    const sheets = Object.entries(memes.first).map(([id, lines]) => [...new Set([...lines, ...(turned[id] ?? [])])])
    const plates = new Map(labelled.map(({ inner, name }) => [inner, name]))
    const texts = [...textsIn({ stories, clipboards, posters, whiteboards, scrawls, plateScrawls, cube, lecture, printer, projector, robot, sheets, societies, touches }), ...plates.values()].map((text) => text.toLowerCase())
    expect(texts.filter((text, index) => texts.indexOf(text) !== index)).toEqual([])
  })

  it('do not say hold twice at a place, where the key already says it', () => {
    expect(Object.values(strings.sites).filter(({ prompt }) => /^hold/i.test(prompt))).toEqual([])
  })

  it('cover every whiteboard', () => {
    expect(strings.whiteboards.length).toBeGreaterThanOrEqual(props.filter(({ model }) => model === 'whiteboard').length)
  })
})
