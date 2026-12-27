import { describe, expect, it } from 'vitest'
import { CEILING_HEIGHT, FLOOR_HEIGHT, doors, roomAt } from '../../../shared/map/building.ts'
import { bearing } from '../../../shared/common/math.ts'
import type { Restless } from '../../../shared/map/furniture/restless.ts'
import { BOOK_STACK, BUCKET, LADLES, LAID_TABLE, layTable, rollBucket, stackBooks, takeLadles } from '../../../shared/map/furniture/roomDetails.ts'
import { MAX_PLAYERS } from '../../../shared/game/rules.ts'
import { WORST_NIGHT } from '../../../shared/oddities/distortion.ts'
import { createBookStack } from '../../../src/render/map/areas/bookStack.ts'

const spend = (thing: Restless, seconds: number, ...watchers: Parameters<Restless['update']>[1][number][]) => {
  for (let i = 0; i < seconds * 10; i++) thing.update(0.1, watchers)
}

const facing = (floor: number, from: { x: number; z: number }, to: { x: number; z: number }) => ({ floor, ...from, yaw: bearing(from, to) }) as Parameters<Restless['update']>[1][number]
const turned = (watcher: ReturnType<typeof facing>) => ({ ...watcher, yaw: watcher.yaw + Math.PI })

describe('the laid table', () => {
  const guest = facing(LAID_TABLE.floor, { x: 126, z: 12 }, LAID_TABLE)

  it('is laid for everyone, and for one more when they look again', () => {
    const table = layTable(MAX_PLAYERS)
    spend(table, 5, guest)
    expect(table.turned).toBe(MAX_PLAYERS)
    spend(table, 5, turned(guest))
    expect(table.turned).toBe(LAID_TABLE.places)
    spend(table, 5, guest)
    spend(table, 60, turned(guest))
    expect(table.turned).toBe(LAID_TABLE.places)
  })
})

describe('the stack of books', () => {
  const reader = facing(BOOK_STACK.floor, { x: 40, z: 11 }, BOOK_STACK)

  it('goes on from where it was the night before', () => {
    for (let night = 1; night < WORST_NIGHT; night++) {
      const stack = stackBooks(night)
      for (let look = 0; look < 6; look++) {
        spend(stack, 2, reader)
        spend(stack, 4, turned(reader))
      }
      expect(stack.turned).toBe(stackBooks(night + 1).turned)
    }
  })

  it('stands in the library and ends just below the ceiling', () => {
    expect(roomAt(BOOK_STACK.floor, BOOK_STACK.x, BOOK_STACK.z)?.kind).toBe('library')
    const top = createBookStack().at(-1)!
    top.computeBoundingBox()
    expect(top.boundingBox!.max.y).toBeLessThan(BOOK_STACK.floor * FLOOR_HEIGHT + CEILING_HEIGHT)
    expect(top.boundingBox!.max.y).toBeGreaterThan(BOOK_STACK.floor * FLOOR_HEIGHT + CEILING_HEIGHT - 0.05)
  })
})

describe('the ladles', () => {
  const cook = facing(LADLES.floor, { x: 112, z: 6 }, LADLES)

  it('lose one each time someone looks away and never more than there are', () => {
    const ladles = takeLadles()
    spend(ladles, 5, cook)
    expect(ladles.turned).toBe(0)
    for (let look = 1; look <= LADLES.count + 2; look++) {
      spend(ladles, 4, turned(cook))
      expect(ladles.turned).toBe(Math.min(look, LADLES.count))
      spend(ladles, 2, cook)
    }
  })
})

describe('the mop bucket', () => {
  it('never moves in front of someone in the corridor, nor to a place they look at', () => {
    const bucket = rollBucket()
    const far = facing(BUCKET.floor, { x: 124, z: 3 }, BUCKET.path[0])
    spend(bucket, 60, far)
    expect(bucket.turned).toBe(0)
    spend(bucket, 4, turned(far))
    expect(bucket.turned).toBe(1)
    spend(bucket, 60, turned(far))
    expect(bucket.turned).toBe(1)
  })

  it('stands clear of every door on its way', () => {
    for (const { x, z } of BUCKET.path) {
      expect(roomAt(BUCKET.floor, x, z)?.id).toBe('culvert')
      for (const door of doors.filter(({ floor }) => floor === BUCKET.floor)) expect(Math.hypot(door.x - x, door.z - z)).toBeGreaterThan(door.width / 2 + 0.25)
    }
  })
})
