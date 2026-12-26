import { MeshStandardMaterial } from 'three'
import { expect, it } from 'vitest'
import { FLOOR_HEIGHT, doors } from '../../../shared/map/building.ts'
import { props } from '../../../shared/map/furniture/furniture.ts'
import { buildDressing, fittings } from '../../../src/render/map/decor/dressing.ts'
import { isPassage, plateSpots } from '../../../src/render/map/signs/plateSpots.ts'
import { PANELS, wallSpots } from '../../../src/render/map/decor/wallSpots.ts'

const dressing = buildDressing(new MeshStandardMaterial())

it('hangs nothing across a door', () => {
  const blocked = fittings.filter(({ floor, x, z }) => doors.some((door) => door.floor === floor && Math.hypot(door.x - x, door.z - z) < door.width / 2 + 0.3))
  expect(blocked).toEqual([])
})

it('keeps each floor in one mesh per chunk and inside its own storey', () => {
  expect(new Set(dressing.map(({ chunk }) => chunk)).size).toBe(dressing.length)
  for (const { mesh, chunk } of dressing) {
    const base = Number(chunk.split(':')[0]) * FLOOR_HEIGHT
    mesh.geometry.computeBoundingBox()
    const { min, max } = mesh.geometry.boundingBox!
    expect(min.y).toBeGreaterThan(base)
    expect(max.y).toBeLessThanOrEqual(base + 3.21)
  }
})

it('leaves room for the tall furniture along the walls', () => {
  const tall = props.filter((prop) => prop.height > 1)
  for (const { floor, x, z } of fittings) expect(tall.some((prop) => prop.floor === floor && Math.hypot(prop.x - x, prop.z - z) < 2)).toBe(false)
})

it('keeps the painted panels free of fittings and posters', () => {
  const onGround = [...fittings, ...wallSpots(0.5, 1.2)].filter(({ floor, nz }) => floor === 0 && nz === 1)
  for (const panel of Object.values(PANELS)) {
    expect(onGround.filter(({ x, z }) => Math.abs(z - panel.z) < 0.5 && Math.abs(x - panel.x) < panel.width / 2 + 0.62)).toEqual([])
  }
})

it('covers neither a poster nor a door plate', () => {
  const inPassage = fittings.filter(({ room }) => isPassage(room))
  const posters = wallSpots(0.5, 1.2)
  expect(inPassage.length).toBeGreaterThan(10)
  for (const { floor, x, z, nx, nz } of inPassage) {
    const reaches = (other: { x: number; z: number }, reach: number) => Math.abs((other.x - x) * nx + (other.z - z) * nz) < 0.1 && Math.hypot(other.x - x, other.z - z) < reach
    expect(posters.some((poster) => poster.floor === floor && reaches(poster, 1))).toBe(false)
    expect(plateSpots.some((plate) => plate.floor === floor && plate.nx === nx && plate.nz === nz && reaches(plate, plate.width / 2 + 0.62))).toBe(false)
  }
})
