import { expect, it } from 'vitest'
import { roomAt, walls } from '../../shared/map/building.ts'
import { type Prop, props } from '../../shared/map/furniture/furniture.ts'
import { GRADING_HALL } from '../../shared/objectives/grades.ts'
import { equipment } from '../../src/render/map/props/equipment.ts'

const BEHIND = 0.3

function measureScreen() {
  const edges: number[] = []
  equipment.screen({ box: (_: string, x0: number, _y0: number, _z0: number, x1: number) => void edges.push(x0, x1) } as never)
  return Math.max(...edges) - Math.min(...edges)
}

const screens = props.filter(({ model }) => model === 'screen')
const width = measureScreen()

function isBacked({ floor, x, z, yaw, room }: Prop, aside: number) {
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
  const edge = { x: x + cos * aside, z: z - sin * aside }
  const back = { x: edge.x - sin * BEHIND, z: edge.z - cos * BEHIND }
  const isBetween = (from: number, to: number, first: number, second: number) => Math.max(from, to) >= Math.min(first, second) - 1e-6 && Math.min(from, to) <= Math.max(first, second) + 1e-6
  return roomAt(floor, edge.x, edge.z)?.id === room && walls.some((wall) => wall.floor === floor && wall.rooms.includes(room) && isBetween(edge.x, back.x, wall.x1, wall.x2) && isBetween(edge.z, back.z, wall.z1, wall.z2))
}

it('hangs no screen wider than its wall', () => {
  expect(screens.length).toBeGreaterThan(10)
  const steps = Array.from({ length: 21 }, (_, step) => (step / 20 - 0.5) * width)
  expect(screens.filter((screen) => !steps.every((aside) => isBacked(screen, aside)))).toEqual([])
})

it('hangs a slanted blackboard in Simula', () => {
  const boards = props.filter(({ model, floor, room }) => model === 'board' && floor === GRADING_HALL.floor && room === GRADING_HALL.room)
  expect(boards).toHaveLength(1)
  expect(Math.abs(Math.sin(boards[0].yaw * 2))).toBeGreaterThan(0.01)
})
