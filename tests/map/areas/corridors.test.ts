import { describe, expect, it } from 'vitest'
import { Ticking, wallClocks } from '../../../src/render/map/areas/clocks.ts'
import { Follower } from '../../../src/render/map/areas/secondTorch.ts'

const DT = 0.05

describe('clocks in the seminar corridor', () => {
  it('only tick while nobody is looking at them', () => {
    const [{ x, z }] = wallClocks
    const ticking = new Ticking()
    const watcher = { floor: 0, x, z: z + 3, yaw: Math.PI } as const
    expect(ticking.update(1, watcher)).toBe(true)
    expect(ticking.seconds).toBe(0)
    expect(ticking.update(1, { ...watcher, yaw: 0 })).toBe(false)
    expect(ticking.seconds).toBe(1)
  })
})

describe('second torch in the glass', () => {
  const walk = (follower: Follower, from: number, metres: number, speed = 1.6) => {
    let x = from
    for (; x < from + metres; x += speed * DT) follower.update(DT, x, false)
    return x
  }

  it('stays away on a short walk and follows on a long one', () => {
    const follower = new Follower()
    const x = walk(follower, 40, 10)
    expect(follower.x).toBeNull()
    const end = walk(follower, x, 12)
    expect(follower.x).toBeLessThan(end - 3)
  })

  it('takes a few more steps after a runner stops', () => {
    const follower = new Follower()
    const end = walk(follower, walk(follower, 40, 16), 12, 3.4)
    const stopped = follower.x!
    for (let time = 0; time < 1; time += DT) follower.update(DT, end, false)
    expect(follower.x! - stopped).toBeGreaterThan(1)
  })

  it('goes out when looked at and rests before it returns', () => {
    const follower = new Follower()
    const x = walk(follower, 40, 16)
    follower.update(DT, x, true)
    expect(follower.x).toBeNull()
    walk(follower, x, 20)
    expect(follower.x).toBeNull()
  })
})
