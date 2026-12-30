import { type PathCost, cellCount, closedWays, doorOfCell, findSteps, stepTo, walkable } from './grid.ts'

type Link = 'floor' | 'stairs' | 'ledge' | 'lift'
type Border = { to: number; link: Link }

const links: Record<Link, PathCost> = {
  floor: { doorPenalty: () => 0, stairs: false },
  stairs: { doorPenalty: () => Infinity },
  ledge: { doorPenalty: () => Infinity, stairs: false, canScale: true },
  lift: { doorPenalty: () => Infinity, stairs: false, lift: 0 },
}

export const zoneOf = new Int32Array(cellCount).fill(-1)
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

function createLinkCheck({ doorPenalty = closedWays, stairs = true, lift, canScale = false }: PathCost) {
  const isUsable: Record<Link, (to: number) => boolean> = {
    floor: (to) => doorOfZone[to] < 0 || doorPenalty(doorOfZone[to]) !== Infinity,
    stairs: () => stairs,
    ledge: () => canScale,
    lift: () => lift !== undefined,
  }
  return ({ to, link }: Border) => isUsable[link](to)
}

function findReached(start: number, isUsable: (border: Border) => boolean) {
  const reached = new Set([zoneOf[start]])
  for (const zone of reached) for (const border of borders[zone]) if (!reached.has(border.to) && isUsable(border)) reached.add(border.to)
  return reached
}

export function createZoneCheck(start: number, options: PathCost): (index: number) => boolean {
  const reached = findReached(start, createLinkCheck(options))
  return (index) => reached.has(zoneOf[index])
}

export function findTransitZones(start: number, goal: number, options: PathCost): Uint8Array | null {
  const reached = findReached(start, createLinkCheck(options))
  const ends = [zoneOf[start], zoneOf[goal]]
  if (!reached.has(ends[1])) return null
  const isTransit = new Uint8Array(borders.length)
  for (const zone of reached) isTransit[zone] = 1
  const isDeadEnd = (zone: number) => {
    let neighbour = -1
    for (const border of borders[zone]) {
      if (!isTransit[border.to] || border.to === neighbour) continue
      if (neighbour >= 0) return false
      neighbour = border.to
    }
    return true
  }
  const waiting = [...reached]
  for (const zone of waiting) {
    if (!isTransit[zone] || ends.includes(zone) || !isDeadEnd(zone)) continue
    isTransit[zone] = 0
    for (const { to } of borders[zone]) if (isTransit[to]) waiting.push(to)
  }
  return isTransit
}
