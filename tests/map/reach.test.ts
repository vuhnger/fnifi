import { describe, expect, it } from 'vitest'
import { isWalledUp } from '../../shared/map/breaches.ts'
import { EXIT, MACHINES, NEST, doors, isSolid, isUnderground, roomAt, rooms } from '../../shared/map/building.ts'
import { lockers } from '../../shared/map/furniture/furniture.ts'
import { cellCenter, isWalkable, nearestCell } from '../../shared/map/grid.ts'
import { findEntry, findPath, isOpenOn, createRegion } from '../../shared/map/nav.ts'
import { BREAKER, itemSpots } from '../../shared/game/rules.ts'
import { mountsIn, listSiteRooms, standAt } from '../../shared/objectives/sites.ts'
import { type Body, canStand } from '../../shared/map/world.ts'
import { findWay } from '../../shared/map/aisles.ts'
import { siteKinds, createTeam } from '../support/team.ts'
import { nights } from '../support/nights.ts'

const listFloors = (places: Body[]) => [...new Set(places.map(({ floor }) => floor))].sort((a, b) => a - b)

describe.each(nights)('night %i', (night) => {
  const { sim } = createTeam(4, night, night)
  const doorPenalty = (door: number) => (sim.world.doorLocked[door] ? Infinity : 0)
  const isReached = createRegion(EXIT, { doorPenalty })
  const open = rooms.filter((room) => !isSolid(room)).flatMap(({ kind, floor, rects: [area] }) => [{ kind, floor, x: (area.x0 + area.x1) / 2, z: (area.z0 + area.z1) / 2 }]).filter((place) => isOpenOn(night, place))
  const sites = siteKinds.flatMap((kind) => listSiteRooms(kind, night).flatMap((room) => mountsIn(room).map(standAt)))
  const hiding = lockers.filter((locker) => isOpenOn(night, locker))
  const bottles = itemSpots.filter((spot) => isOpenOn(night, spot))

  it('locks exactly the doors that open later, need the access card or have been walled up', () => {
    const isShut = ({ id, opensNight, needsCard }: (typeof doors)[number]) => needsCard || opensNight > night || isWalledUp(sim.world, id)
    expect(doors.filter(({ id }) => sim.world.doorLocked[id])).toEqual(doors.filter(isShut))
  })

  it('joins every player, bottle, note, hiding place, site and spawn to the way out, and only the cava lies behind a lock', () => {
    sim.monster.arrive()
    const places = [...sim.standing().map(({ body }) => body), ...sim.supplies.items.filter(({ kind }) => kind !== 'cava'), ...sites, ...hiding, ...bottles, ...open, ...MACHINES.filter((machine) => isOpenOn(night, machine)), BREAKER, sim.monster.body]
    if (isOpenOn(night, NEST)) places.push(NEST)
    expect(places.filter((place) => !isReached(place))).toEqual([])
    expect(sim.supplies.items.filter((item) => item.kind === 'cava' && isReached(item))).toEqual([])
  })

  it('leaves a way back out of every open room', () => {
    for (const place of open) expect(findPath(place, EXIT, { doorPenalty }), JSON.stringify(place)).not.toBeNull()
  })

  it('has bottles, a hiding place and somewhere for an objective on every floor with an open room', () => {
    const floors = listFloors(open.filter((place) => place.kind !== 'corridor' && !isUnderground(place)))
    expect(listFloors(bottles)).toEqual(floors)
    expect(listFloors(hiding)).toEqual(floors.filter((floor) => night > 1 || floor >= 0))
    expect(listFloors(sites)).toEqual(floors)
  })

  it('takes both the stairs and the lift to every open floor of the tower', () => {
    const cabs = open.filter(({ kind }) => kind === 'lift')
    const isRidden = cabs[0] ? createRegion(cabs[0], { doorPenalty, stairs: false, lift: 0 }) : () => false
    expect(cabs.length).toBe([0, 4, 4, 7][night - 1] ?? 10)
    expect(cabs.filter((cab) => !isReached(cab) || !isRidden(cab))).toEqual([])
  })
})

describe('someone standing where there is no room to walk', () => {
  const BEHIND_BENCH = { floor: 0, x: 90.6, z: 7.1 }
  const BETWEEN_SEATS = { floor: 0, x: 83.27, z: -2.07 }
  const HALFWAY_UP = { floor: 1, x: 121.16, z: 18.7 }
  const AISLES = [
    { floor: 0, x: 126.4, z: 11.9 },
    { floor: 0, x: 126.4, z: 13.1 },
    { floor: 0, x: 84.5, z: -3.7 },
    { floor: 0, x: 83.7, z: -2.1 },
    { floor: 0, x: 74.1, z: 2.9 },
    { floor: 0, x: 113.7, z: -6.7 },
    { floor: 1, x: 122.93, z: 11.33 },
  ]

  it.each([BEHIND_BENCH, BETWEEN_SEATS, { floor: 1, x: 96.7, z: 28.5 }, { floor: 3, x: -20.7, z: -15.5 }])('is found in the room they are in at $x, $z', ({ floor, x, z }) => {
    const cell = cellCenter(nearestCell(floor, x, z))
    expect(roomAt(floor, cell.x, cell.z)).toBe(roomAt(floor, x, z))
  })

  it.each([
    { foe: 'Pantemannen', night: 4, place: BEHIND_BENCH },
    { foe: 'Pantemannen', night: 4, place: BETWEEN_SEATS },
    { foe: 'Pantemannen', night: 4, place: HALFWAY_UP },
    ...AISLES.map((place) => ({ foe: 'Pantemannen', night: 4, place })),
    { foe: 'the Surgeon', night: 6, place: BEHIND_BENCH },
    { foe: 'the Surgeon', night: 6, place: AISLES[3] },
    { foe: 'the Surgeon', night: 6, place: HALFWAY_UP },
  ])('is not safe from $foe at $place.x, $place.z', ({ night, place }) => {
    const { sim } = createTeam(1, 1, night)
    const [player] = sim.standing()
    player.body = { ...place }
    const { floor, x, z } = findEntry(place)
    const from = cellCenter(nearestCell(floor, x, z))
    sim.monster.place(from, false)
    if (night < 6) sim.monster.alert(player)
    else sim.surgeon.scheduleReturn(0)
    for (let time = 0; time < 60 && player.status === 'active'; time += 0.05) sim.update(0.05)
    expect(player.status).not.toBe('active')
  })

  it.each(AISLES)('is reached from the open end of the aisle at $x, $z', (place) => {
    const way = findWay(EXIT, place, {}) ?? []
    expect(way.at(-1)).toEqual(place)
    expect(way.every((spot) => isWalkable(spot) || canStand(spot))).toBe(true)
  })

  it.each(AISLES)('is left the same way at $x, $z', (place) => {
    const [first] = findWay(place, EXIT, {}) ?? []
    const between = [0.25, 0.5, 0.75, 1].map((t) => ({ floor: place.floor, x: place.x + (first.x - place.x) * t, z: place.z + (first.z - place.z) * t }))
    expect(between.every(canStand)).toBe(true)
  })

  it('is not safe up the tower from someone who keeps changing his route', () => {
    const { sim } = createTeam(1, 1, 4)
    const [player] = sim.standing()
    player.body = { floor: 3, x: -10.2, z: -10.2 }
    sim.monster.place({ floor: 1, x: -15.25, z: -17.5 }, false)
    sim.monster.alert(player)
    for (let time = 0; time < 20 && sim.monster.body.floor < 3; time += 0.05) {
      sim.monster.reroute()
      sim.update(0.05)
    }
    expect(sim.monster.body.floor).toBe(3)
  })
})
