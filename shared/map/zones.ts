import { type PathCost, cellCount, closedWays, doorOfCell, findSteps, stepTo, walkable } from './grid.ts'

type Link = 'floor' | 'stairs' | 'ledge' | 'lift'
type Border = { to: number; link: Link }

const links: Record<Link, PathCost> = {
  floor: { doorPenalty: () => 0, stairs: false },
  stairs: { doorPenalty: () => Infinity },
  ledge: { doorPenalty: () => Infinity, stairs: false, canScale: true },
  lift: { doorPenalty: () => Infinity, stairs: false, lift: 0 },
}

const zoneOf = new Int32Array(cellCount).fill(-1)
const doorOfZone: number[] = []
const borders: Border[][] = []

function listReach(index: number, link: Link) {
  const count = findSteps(index, links[link])
  return stepTo.subarray(0, count)
}

function fillZone(first: number) {
  const zone = doorOfZone.length
  const door = doorOfCell[first]
  doorOfZone.push(door)
  borders.push([])
  zoneOf[first] = zone
  const queue = [first]
  for (let head = 0; head < queue.length; head++) {
    for (const next of listReach(queue[head], 'floor')) {
      if (zoneOf[next] >= 0 || doorOfCell[next] !== door) continue
      zoneOf[next] = zone
      queue.push(next)
    }
  }
}

function addBorders(index: number, link: Link) {
  const zone = zoneOf[index]
  for (const next of listReach(index, link)) {
    const to = zoneOf[next]
    if (to !== zone && !borders[zone].some((border) => border.to === to && border.link === link)) borders[zone].push({ to, link })
  }
}

walkable.forEach((isOpen, index) => isOpen && zoneOf[index] < 0 && fillZone(index))
walkable.forEach((isOpen, index) => isOpen && (Object.keys(links) as Link[]).forEach((link) => addBorders(index, link)))

export const isBlocked = (index: number, { doorPenalty = closedWays }: PathCost) => doorOfCell[index] >= 0 && doorPenalty(doorOfCell[index]) === Infinity

export function createZoneCheck(start: number, { doorPenalty = closedWays, stairs = true, lift, canScale = false }: PathCost): (index: number) => boolean {
  const isUsable: Record<Link, (to: number) => boolean> = {
    floor: (to) => doorOfZone[to] < 0 || doorPenalty(doorOfZone[to]) !== Infinity,
    stairs: () => stairs,
    ledge: () => canScale,
    lift: () => lift !== undefined,
  }
  const reached = new Set([zoneOf[start]])
  for (const zone of reached) {
    for (const { to, link } of borders[zone]) if (!reached.has(to) && isUsable[link](to)) reached.add(to)
  }
  return (index) => reached.has(zoneOf[index])
}
