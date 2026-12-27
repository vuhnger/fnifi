import { describe, expect, it } from 'vitest'
import { roomAt } from '../../../shared/map/building.ts'
import { bearing } from '../../../shared/common/math.ts'
import { WORST_NIGHT } from '../../../shared/oddities/distortion.ts'
import { MEME_WALL, MemeWall, RESTLESS } from '../../../shared/map/furniture/memes.ts'
import { strings } from '../../../src/locales/strings.ts'

const VIEW = 0.93
const middle = { x: MEME_WALL.x, z: (MEME_WALL.z0 + MEME_WALL.z1) / 2 }
const stand = { floor: MEME_WALL.floor, x: 140, z: 6 }
const looking = { ...stand, yaw: bearing(stand, middle) }
const away = { ...stand, yaw: looking.yaw + Math.PI }

const spend = (wall: MemeWall, seconds: number, ...watchers: (typeof looking)[]) => {
  for (let i = 0; i < seconds * 10; i++) wall.update(0.1, watchers)
}

describe('the wall of memes', () => {
  it('hangs in Foreningskontoret', () => {
    for (const z of [MEME_WALL.z0, middle.z, MEME_WALL.z1]) expect(roomAt(MEME_WALL.floor, MEME_WALL.x + 0.1, z)?.id).toBe('foreningskontoret')
  })

  it('never changes while somebody looks at it', () => {
    const wall = new MemeWall(3)
    spend(wall, 60, looking)
    spend(wall, 60, looking, away)
    expect(wall.turned).toBe(0)
  })

  it('changes one meme each time everybody has looked away for a while', () => {
    const wall = new MemeWall(3)
    spend(wall, 5, looking, away)
    spend(wall, 1, away, away)
    expect(wall.turned).toBe(0)
    spend(wall, 60, away, away)
    expect(wall.turned).toBe(1)
    spend(wall, 5, looking)
    spend(wall, 60, away)
    expect(wall.turned).toBe(2)
  })

  it('stays as it is until somebody has seen it', () => {
    const wall = new MemeWall(3)
    spend(wall, 60, away)
    expect(wall.turned).toBe(0)
  })

  it('counts as watched from every place and angle that shows a part of it', () => {
    for (let x = 136.2; x < 143.5; x += 0.9) {
      for (let z = -0.5; z < 9; z += 0.9) {
        for (let along = MEME_WALL.z0; along <= MEME_WALL.z1; along += 0.4) {
          for (const side of [-VIEW, VIEW]) {
            const wall = new MemeWall(3)
            spend(wall, 2, looking)
            spend(wall, 4, { floor: MEME_WALL.floor, x, z, yaw: bearing({ x, z }, { x: MEME_WALL.x, z: along }) + side })
            expect(wall.turned).toBe(0)
          }
        }
      }
    }
  })

  it('starts each night where the night before ended, with every meme turned at last', () => {
    let last = 0
    for (let night = 1; night <= WORST_NIGHT; night++) {
      const wall = new MemeWall(night)
      expect(wall.turned).toBe(last)
      for (let visit = 0; visit <= RESTLESS.length; visit++) {
        spend(wall, 2, looking)
        spend(wall, 4, away)
      }
      last = wall.turned
    }
    expect(last).toBe(RESTLESS.length)
  })

  it('has a second text for exactly the memes that change', () => {
    const { first, turned } = strings.memes
    expect(Object.keys(turned).toSorted()).toEqual([...RESTLESS].toSorted())
    for (const id of RESTLESS) expect(turned[id]).not.toEqual(first[id])
  })

  it('carries at least forty different memes', () => {
    const sheets = Object.values(strings.memes.first).map((lines) => lines.join('\n'))
    expect(sheets.length).toBeGreaterThanOrEqual(40)
    expect(new Set(sheets).size).toBe(sheets.length)
  })
})
