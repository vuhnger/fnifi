import { describe, expect, it } from 'vitest'
import { chooseLocks } from '../../shared/map/breaches.ts'
import { CEILING_HEIGHT, MACHINE, MACHINES, START, doors, isMachineOn, roomAt } from '../../shared/map/building.ts'
import { DOOR_HEIGHT } from '../../shared/map/shapes.ts'
import { isTowerSpot, towerMachineOn } from '../../shared/game/rules.ts'
import { type Body, World } from '../../shared/map/world.ts'
import { distance } from '../../shared/common/math.ts'
import { findGuide } from '../../src/game/player/guide.ts'
import { PLATE_RATIO, plateSpots } from '../../src/render/map/signs/plateSpots.ts'
import { WAY_SIGN, waySpots } from '../../src/render/map/signs/wayfinding.ts'
import { nights } from '../support/nights.ts'

const starts: Record<string, Body> = {
  'the main entrance': START,
  'the canteen': { floor: 0, x: MACHINE.x - 2, z: MACHINE.z + 2 },
  'the west end of floor 1': { floor: 0, x: 10, z: 12 },
  'the library': { floor: 0, x: 70, z: 19 },
  'the east end of floor 2': { floor: 1, x: 98, z: 15.2 },
  'the middle of floor 2': { floor: 1, x: 44, z: 15.2 },
  'the west wing': { floor: 1, x: -15, z: 15 },
  'the east end of floor 3': { floor: 2, x: 98, z: 16 },
  'the middle of floor 3': { floor: 2, x: 120, z: 16 },
  'the basement': { floor: -1, x: 112, z: 4 },
  'the pub': { floor: -1, x: 118, z: -4 },
}

const entrances = waySpots.filter(({ isHung, arrow }) => !isHung && arrow !== 'none')

function findRoute(machine: Body, from: Body, night: number) {
  const locked = chooseLocks(1, night)
  const world = new World()
  world.sync({ doors: locked.map((isLocked) => !isLocked), locked, shutters: [] })
  return findGuide(from, [{ kind: 'deposit', places: [machine] }], world)?.path ?? null
}

describe('the signs to the master tower', () => {
  it('know the one tower machine of every night', () => {
    for (const night of nights) expect(MACHINES.filter((machine) => isTowerSpot(machine) && isMachineOn(night, machine))).toEqual(night === 1 ? [] : [towerMachineOn(night)])
  })

  it.each(Object.entries(starts))('hang over the doors the arrow leads through from %s', (_, start) => {
    for (const night of nights.filter((late) => late > (start.floor === 2 ? 2 : 1))) {
      const path = findRoute(towerMachineOn(night)!, start, night)
      expect(path, `night ${night}`).not.toBeNull()
      const passed = entrances.filter((sign) => path!.some((cell) => cell.floor === sign.floor && distance(cell, sign) < 1.2))
      expect(passed.length, `night ${night}`).toBeGreaterThanOrEqual(2)
    }
  })

  it('stand clear of the doors, the ceiling and the plates, in front of the wall', () => {
    const { width, height, y } = WAY_SIGN
    expect(y - height / 2).toBeGreaterThan(DOOR_HEIGHT)
    expect(y + height / 2).toBeLessThan(CEILING_HEIGHT)
    for (const { floor, x, z, nx, nz, isHung } of waySpots) {
      expect(roomAt(floor, x + nx * 0.1, z + nz * 0.1)).not.toBeNull()
      if (!isHung) expect(doors.some((door) => door.floor === floor && distance(door, { x, z }) < 0.2)).toBe(true)
      const covered = plateSpots.filter((plate) => plate.floor === floor && distance(plate, { x, z }) < (plate.width + width) / 2 && Math.abs(plate.y - y) < (plate.width * PLATE_RATIO + height) / 2 && plate.nx === nx && plate.nz === nz)
      expect(covered.map(({ name }) => name)).toEqual([])
    }
  })
})
