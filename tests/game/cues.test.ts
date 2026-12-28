import { describe, expect, it } from 'vitest'
import { liftDoorOn } from '../../shared/objects/lift.ts'
import { cuesFor } from '../../src/game/cues/cues.ts'

const ears = { self: 'a', monster: { x: 4, y: 1.6, z: 2, occluded: 0.3 } }
const spot = { floor: 1 as const, x: 5, z: 6, yaw: 0, ref: -1 }
const namesFor = (...args: Parameters<typeof cuesFor>) => cuesFor(...args).map(([name]) => name)

describe('the sounds of an event', () => {
  it('keeps the surprise to those who are in it', () => {
    const fed = { type: 'descent', act: 'fed', player: 'b' } as const
    expect(namesFor(fed, ears)).toEqual([])
    expect(namesFor(fed, { ...ears, isVisiting: true })).toContain('haul')
    expect(namesFor({ type: 'descent', act: 'entered', player: 'b' }, { ...ears, isVisiting: true })).toEqual([])
    expect(namesFor({ type: 'descent', act: 'entered', player: 'a' }, ears)).toContain('powerDown')
  })

  it('plays a scare only for the player it is meant for', () => {
    expect(namesFor({ type: 'scare', kind: 'rush', player: 'a', ...spot }, ears)).toEqual(['scream', 'stingerCluster'])
    expect(namesFor({ type: 'scare', kind: 'rush', player: 'b', ...spot }, ears)).toEqual([])
  })

  it('walks away overhead one step at a time', () => {
    const steps = cuesFor({ type: 'scare', kind: 'steps', player: 'a', ...spot }, ears)
    expect(steps).toHaveLength(7)
    steps.slice(1).forEach(([, { x }, wait], index) => {
      expect(x).toBeGreaterThan(steps[index][1].x!)
      expect(wait).toBeGreaterThan(steps[index][2]!)
    })
  })

  it('lets the lift doors slide, with a bell when they open', () => {
    const door = liftDoorOn(3)!.id
    expect(namesFor({ type: 'door', door, open: true, slam: false }, ears)).toEqual(['liftDoors', 'liftDing'])
    expect(namesFor({ type: 'door', door, open: false, slam: false }, ears)).toEqual(['liftDoors'])
  })

  it('coughs in your own throat, and from where a teammate stands', () => {
    const cough = { type: 'cough', player: 'a', floor: 2, x: 70, z: 3 } as const
    expect(cuesFor(cough, ears)).toEqual([['cough', { gain: 0.8 }]])
    expect(cuesFor(cough, { ...ears, self: 'b' })[0][1]).toMatchObject({ x: 70, z: 3 })
  })

  it('lets everyone hear him scream over the theft, and only the thief hear the bottles', () => {
    const [scream, mine] = [{ type: 'theft', act: 'scream', player: 'a' }, { type: 'theft', act: 'taken', player: 'a' }] as const
    expect(namesFor(scream, ears)).toEqual(['scream', 'stingerCluster'])
    expect(cuesFor(scream, { ...ears, self: 'b' })).toEqual([['scream', { gain: 1.2, rate: 0.8 }]])
    expect(namesFor(mine, ears)).toContain('clink')
    expect(namesFor(mine, { ...ears, self: 'b' })).toEqual([])
  })

  it.each(['entered', 'lid', 'gone', 'rose', 'taken', 'woke', 'expelled'] as const)('lets only the player who is haunted hear that something %s', (act) => {
    const event = { type: 'haunt', act, player: 'a', floor: -2, x: 20, z: 10 } as const
    expect(cuesFor(event, ears).length).toBeGreaterThan(0)
    expect(cuesFor(event, { ...ears, self: 'b' })).toEqual([])
  })

  it('calls from the dark where the false teammate stands', () => {
    const call = { type: 'haunt', act: 'call', as: 'b', call: 'help', player: 'a', floor: -2, x: 20, z: 10 } as const
    expect(cuesFor(call, ears)).toMatchObject([['shoutHelp', { x: 20, z: 10 }]])
    expect(cuesFor(call, { ...ears, self: 'b' })).toEqual([])
  })

  it('rings the bicycle bell from where he is', () => {
    expect(cuesFor({ type: 'arrival' }, ears)).toEqual([['bikeBell', { ...ears.monster, gain: 0.9 }]])
  })
})
