import { describe, expect, it } from 'vitest'
import { liftDoorOn } from '../../shared/objects/lift.ts'
import { listCues } from '../../src/game/cues/cues.ts'

const ears = { self: 'a', monster: { x: 4, y: 1.6, z: 2, occluded: 0.3 } }
const spot = { floor: 1 as const, x: 5, z: 6, yaw: 0, ref: -1 }
const listCueNames = (...args: Parameters<typeof listCues>) => listCues(...args).map(([name]) => name)

describe('the sounds of an event', () => {
  it('keeps the surprise to those who are in it', () => {
    const fed = { type: 'descent', act: 'fed', player: 'b' } as const
    expect(listCueNames(fed, ears)).toEqual([])
    expect(listCueNames(fed, { ...ears, isVisiting: true })).toContain('haul')
    expect(listCueNames({ type: 'descent', act: 'entered', player: 'b' }, { ...ears, isVisiting: true })).toEqual([])
    expect(listCueNames({ type: 'descent', act: 'entered', player: 'a' }, ears)).toContain('powerDown')
  })

  it('plays a scare only for the player it is meant for', () => {
    expect(listCueNames({ type: 'scare', kind: 'rush', player: 'a', ...spot }, ears)).toEqual(['scream', 'stingerCluster'])
    expect(listCueNames({ type: 'scare', kind: 'rush', player: 'b', ...spot }, ears)).toEqual([])
  })

  it('walks away overhead one step at a time', () => {
    const steps = listCues({ type: 'scare', kind: 'steps', player: 'a', ...spot }, ears)
    expect(steps).toHaveLength(7)
    steps.slice(1).forEach(([, { x }, wait], index) => {
      expect(x).toBeGreaterThan(steps[index][1].x!)
      expect(wait).toBeGreaterThan(steps[index][2]!)
    })
  })

  it('lets the lift doors slide, with a bell when they open', () => {
    const door = liftDoorOn(3)!.id
    expect(listCueNames({ type: 'door', door, open: true, slam: false }, ears)).toEqual(['liftDoors', 'liftDing'])
    expect(listCueNames({ type: 'door', door, open: false, slam: false }, ears)).toEqual(['liftDoors'])
  })

  it('coughs in your own throat, and from where a teammate stands', () => {
    const cough = { type: 'cough', player: 'a', floor: 2, x: 70, z: 3 } as const
    expect(listCues(cough, ears)).toEqual([['cough', { gain: 0.8 }]])
    expect(listCues(cough, { ...ears, self: 'b' })[0][1]).toMatchObject({ x: 70, z: 3 })
  })

  it('lets everyone hear him scream over the theft, and only the thief hear the bottles', () => {
    const [scream, mine] = [{ type: 'theft', act: 'scream', player: 'a' }, { type: 'theft', act: 'taken', player: 'a' }] as const
    expect(listCueNames(scream, ears)).toEqual(['scream', 'stingerCluster'])
    expect(listCues(scream, { ...ears, self: 'b' })).toEqual([['scream', { gain: 1.2, rate: 0.8 }]])
    expect(listCueNames(mine, ears)).toContain('clink')
    expect(listCueNames(mine, { ...ears, self: 'b' })).toEqual([])
  })

  it.each(['entered', 'lid', 'gone', 'rose', 'taken', 'woke', 'expelled'] as const)('lets only the player who is haunted hear that something %s', (act) => {
    const event = { type: 'haunt', act, player: 'a', floor: -2, x: 20, z: 10 } as const
    expect(listCues(event, ears).length).toBeGreaterThan(0)
    expect(listCues(event, { ...ears, self: 'b' })).toEqual([])
  })

  it('calls from the dark where the false teammate stands', () => {
    const call = { type: 'haunt', act: 'call', as: 'b', call: 'help', player: 'a', floor: -2, x: 20, z: 10 } as const
    expect(listCues(call, ears)).toMatchObject([['shoutHelp', { x: 20, z: 10 }]])
    expect(listCues(call, { ...ears, self: 'b' })).toEqual([])
  })

  it('rings the bicycle bell from where he is', () => {
    expect(listCues({ type: 'arrival' }, ears)).toEqual([['bikeBell', { ...ears.monster, gain: 0.9 }]])
  })
})
