import { describe, expect, it } from 'vitest'
import { heightAt, roomAt } from '../../shared/map/building.ts'
import { bearing, distance, wrapAngle } from '../../shared/common/math.ts'
import { LECTURE } from '../../shared/game/rules.ts'
import { hallsOn } from '../../shared/objectives/halls.ts'
import { mountCamera } from '../../src/render/objectives/footage.ts'
import { slideAt, takeAt } from '../../src/render/objectives/performance.ts'
import { strings } from '../../src/locales/strings.ts'

const HALF_VIEW = 0.86

describe('the camera in the hall', () => {
  it.each(hallsOn(4).map((hall) => ({ hall, room: hall.room })))('hangs high in $room and sees every seat and the door', ({ hall }) => {
    const { x, y, z, yaw, pitch } = mountCamera(hall)
    expect(roomAt(hall.floor, x, z)?.id).toBe(hall.room)
    expect(y - heightAt(hall.floor, x, z)).toBeGreaterThan(2.2)
    expect(pitch).toBeLessThan(0)
    for (const seat of hall.seats) expect(Math.abs(wrapAngle(bearing({ x, z }, seat) - yaw))).toBeLessThan(HALF_VIEW)
    expect(Math.abs(wrapAngle(bearing({ x, z }, hall.door) - yaw))).toBeLessThan(HALF_VIEW)
    expect(distance({ x, z }, hall)).toBeLessThan(distance({ x, z }, hall.door))
  })
})

describe('the lecture on the screen', () => {
  const moments = Array.from({ length: LECTURE.seconds * 4 }, (_, index) => index / 4)

  it('shows every slide, in order', () => {
    const shown = moments.map(slideAt)
    expect(shown).toEqual(shown.toSorted((a, b) => a - b))
    expect(new Set(shown).size).toBe(strings.cursedLecture.slides.length)
  })

  it('starts as an ordinary lecture and ends with a face that does not blink', () => {
    const early = new Set(moments.filter((shown) => shown < 5).map((shown) => takeAt(shown, false)))
    const late = new Set(moments.filter((shown) => shown > 28).map((shown) => takeAt(shown, false)))
    expect([...early].every((take) => ['half', 'open', 'closed', 'notes', 'aside'].includes(take))).toBe(true)
    expect([...late].every((take) => ['near', 'wide'].includes(take))).toBe(true)
  })

  it('stares at the room while it is paused', () => {
    for (const shown of [1, 8, 14, 18]) expect(takeAt(shown, true)).toBe('stare')
  })
})
