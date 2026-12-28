import { describe, expect, it } from 'vitest'
import { MERCY_SECONDS, OPERATION_MERCY_SECONDS, OPERATION_SECONDS } from '../../shared/game/rules.ts'
import { SURGEON_NIGHT } from '../support/nights.ts'
import { createTeam } from '../support/team.ts'
import { createRng } from '../../shared/common/rng.ts'
import { oneShotNames } from '../../src/audio/engine/synth.ts'
import { DeathDeck, blastSounds, deathSounds, devouringSounds, gradingSounds, operationSounds } from '../../src/game/cues/deaths.ts'
import { deathNames, getDeath } from '../../src/render/monster/deaths/deaths.ts'
import { chooseYaw, glanceAt } from '../../src/render/monster/deaths/deathStage.ts'
import * as amputation from '../../src/render/monster/deaths/amputationTimes.ts'
import { amputationLight, sawnAt } from '../../src/render/monster/deaths/amputation.ts'
import { eatenAt, grindingLight } from '../../src/render/monster/deaths/grinding.ts'
import * as grinding from '../../src/render/monster/deaths/grindingTimes.ts'
import { HAUL, TUGS, WAKE_AT } from '../../src/render/monster/deaths/haulTimes.ts'
import { operationNames } from '../../src/render/monster/deaths/operations.ts'
import { biteAt, devouringLight } from '../../src/render/monster/deaths/devouring.ts'
import { BARE, DEVOUR_SECONDS, EATEN_AT, FEEDING, OVER_AT, THROWN_AT } from '../../src/render/monster/deaths/devouringTimes.ts'
import { FLOORED_AT, blastLight } from '../../src/render/monster/deaths/blast.ts'
import { joltAt, plungeAt, struggleAt, surgeryLight } from '../../src/render/monster/deaths/surgery.ts'
import { CUT, DARK_AT, FALL_SECONDS, LOWER, PULL, STRIKES, STROKES, WASH } from '../../src/render/monster/deaths/surgeryTimes.ts'
import { gradingLight } from '../../src/render/monster/deaths/grading.ts'
import { STAMP_AT } from '../../src/render/monster/deaths/gradingTimes.ts'
import { attackSeconds } from '../../src/game/player/attack.ts'
import { FACE_SECONDS } from '../../src/render/monster/scares.ts'

const FRAME = 1 / 120

function countFlashes(light: (time: number) => number, from: number) {
  let flashes = 0
  for (let time = from; time < from + 1; time += FRAME) if (light(time) > 0.1 && light(time - FRAME) <= 0.1) flashes++
  return flashes
}

describe('deaths', () => {
  it('has at least ten', () => expect(deathNames.length).toBeGreaterThanOrEqual(10))

  it('shows every death once before any comes back', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const deck = new DeathDeck(createRng(seed))
      const drawn = Array.from({ length: deathNames.length * 3 }, () => deck.draw())
      for (let round = 0; round < 3; round++) expect(new Set(drawn.slice(round * deathNames.length, (round + 1) * deathNames.length)).size).toBe(deathNames.length)
      drawn.forEach((name, index) => expect(name).not.toBe(drawn[index + 1]))
    }
  })

  it('uses at least five new screams besides the first one', () => {
    const screams = new Set(deathNames.map((name) => deathSounds[name].scream))
    screams.delete('scream')
    expect(screams.size).toBeGreaterThanOrEqual(5)
  })

  it.each(deathNames)('%s names existing sounds, hits in time and flashes at most three times a second', (name) => {
    const { before, scream } = deathSounds[name]
    const { hit, worst, light = () => 1 } = getDeath(name)
    expect(oneShotNames).toContain(scream)
    if (before) expect(oneShotNames).toContain(before)
    expect(hit).toBeLessThan(FACE_SECONDS - 0.5)
    expect(worst).toBeLessThan(FACE_SECONDS)
    for (let from = 0; from < FACE_SECONDS - 1; from += 0.1) expect(countFlashes(light, from)).toBeLessThanOrEqual(3)
  })
})

describe('the operation', () => {
  it('ends before a spared player gets up', () => {
    const { sim } = createTeam(1, 1, SURGEON_NIGHT)
    const [player] = sim.standing()
    sim.capture(player)
    expect(player.recovering).toBe(true)
    expect(player.bleed).toBe(OPERATION_MERCY_SECONDS)
    expect(player.bleed).toBeGreaterThan(OPERATION_SECONDS)
  })

  it('stabs the face, washes the blood away, then cuts and pulls, all before the scene ends', () => {
    const moments = [FALL_SECONDS, ...STRIKES, WASH.from, ...STROKES.flatMap(({ from, to }) => [from, to]), WASH.to, LOWER.from, LOWER.to, CUT.from, CUT.to, PULL.from, PULL.to, DARK_AT, OPERATION_SECONDS]
    expect(moments).toEqual(moments.toSorted((a, b) => a - b))
  })

  it('never pauses between the stabs and only gets faster', () => {
    const gaps = STRIKES.slice(1).map((at, index) => at - STRIKES[index])
    expect(Math.max(...gaps)).toBeLessThan(0.5)
    gaps.slice(1).forEach((gap, index) => expect(gap).toBeLessThan(gaps[index]))
  })

  it('has the knife all the way in at every strike and out between them', () => {
    STRIKES.forEach((at, index) => {
      expect(plungeAt(at)).toBeCloseTo(1)
      const next = STRIKES[index + 1]
      if (next) expect(Math.min(...Array.from({ length: 20 }, (_, step) => plungeAt(at + ((next - at) * step) / 20)))).toBeLessThan(0.1)
    })
  })

  it('lets the player twist away to both sides during the stabs and go limp after them', () => {
    const turns = Array.from({ length: 140 }, (_, step) => struggleAt(STRIKES[0] + step * 0.05))
    expect(Math.max(...turns)).toBeGreaterThan(0.3)
    expect(Math.min(...turns)).toBeLessThan(-0.3)
    expect(Math.abs(struggleAt(WASH.from))).toBeCloseTo(0)
    expect(Math.abs(struggleAt(FALL_SECONDS))).toBeCloseTo(0)
  })

  it('jolts the view at every strike and never before the first', () => {
    expect(joltAt(STRIKES[0] - 0.01)).toBe(0)
    for (const at of STRIKES) expect(joltAt(at)).toBeCloseTo(1)
    expect(joltAt(WASH.to)).toBeLessThan(0.01)
  })

  const surgerySounds = operationSounds.surgery

  it('gives the Surgeon no voice', () => {
    const heard = new Set(surgerySounds.map(([name]) => name))
    expect([...heard].toSorted()).toEqual(['bookDrop', 'heartbeat', 'stab', 'stingerDrop', 'tapRun', 'tearing', 'wetClicks'])
  })

  it('is heard at every strike', () => {
    const stabs = surgerySounds.filter(([name]) => name === 'stab').map(([, wait]) => wait)
    expect(stabs).toHaveLength(STRIKES.length)
    stabs.forEach((wait, index) => expect(Math.abs(wait - STRIKES[index])).toBeLessThan(0.05))
  })
})

const listEnds = (...spans: { from: number; to: number }[]) => spans.flatMap(({ from, to }) => [from, to])

describe.each(operationNames)('%s', (name) => {
  const light = { surgery: surgeryLight, amputation: amputationLight, grinding: grindingLight }[name]

  it('flashes at most three times a second and ends in the dark', () => {
    for (let from = 0; from < OPERATION_SECONDS; from += 0.1) expect(countFlashes(light, from)).toBeLessThanOrEqual(3)
    expect(light(OPERATION_SECONDS - FRAME)).toBe(0)
  })

  it('plays existing sounds before it ends', () => {
    for (const [sound, wait] of operationSounds[name]) {
      expect(oneShotNames).toContain(sound)
      expect(wait).toBeLessThan(OPERATION_SECONDS)
    }
  })
})

describe.each([['amputation', amputation.AMPUTATED_AT], ['grinding', grinding.SWALLOW.to]] as const)('the %s patient', (name, until) => {
  const cries = operationSounds[name].filter(([sound]) => /agony|scream/i.test(sound)).map(([, wait]) => wait).toSorted((a, b) => a - b)

  it('shouts from the drag until the end and never pauses for more than three seconds', () => {
    expect(cries.length).toBeGreaterThanOrEqual(8)
    expect(cries[0]).toBeLessThan(1)
    cries.forEach((wait, index) => expect((cries[index + 1] ?? until) - wait).toBeLessThan(3))
  })
})

describe('glanceAt', () => {
  const glances = [[1, 0, 0.4], [2, 0.6, -0.2], [3, 0.6, -0.2]] as const

  it.each([[0, 0, 0.4], [1, 0, 0.4], [1.5, 0.3, 0.1], [2, 0.6, -0.2], [2.5, 0.6, -0.2], [9, 0.6, -0.2]])('at %s looks %s to the side and %s up', (time, yaw, pitch) => {
    const glance = glanceAt(time, glances)
    expect(glance.yaw).toBeCloseTo(yaw)
    expect(glance.pitch).toBeCloseTo(pitch)
  })
})

describe('the amputation', () => {
  const { SHOW, SAWING, SEVERED_AT, LIFT, TOSS, FIT, SCREWS, PARTING, AMPUTATED_AT } = amputation

  it('hauls, saws, shows the leg and fits the new one in that order', () => {
    const moments = [...TUGS, HAUL.to, WAKE_AT, ...listEnds(SHOW), ...SAWING, SEVERED_AT, ...listEnds(LIFT, TOSS, FIT), ...SCREWS, ...listEnds(PARTING), AMPUTATED_AT, OPERATION_SECONDS]
    expect(moments).toEqual(moments.toSorted((a, b) => a - b))
  })

  it('cuts deeper with every stroke until the leg is off', () => {
    const depths = [...SAWING, SEVERED_AT].map(sawnAt)
    expect(depths[0]).toBe(0)
    expect(depths.at(-1)).toBe(1)
    depths.slice(1).forEach((depth, index) => expect(depth).toBeGreaterThan(depths[index]))
  })

  it('is heard at every stroke', () => {
    expect(operationSounds.amputation.filter(([name]) => name === 'boneSaw').map(([, wait]) => wait)).toEqual(SAWING)
  })
})

describe('the grinding', () => {
  const { START_AT, BITE_AT, SWALLOW, NIGHT, UNMASK, BITES, GROUND_AT } = grinding

  it('starts the machine, swallows the player and serves the meal in that order', () => {
    const moments = [HAUL.to, WAKE_AT, START_AT, BITE_AT, SWALLOW.to, ...listEnds(NIGHT, UNMASK), ...BITES, GROUND_AT, OPERATION_SECONDS]
    expect(moments).toEqual(moments.toSorted((a, b) => a - b))
  })

  it('takes the feet first and never gives anything back', () => {
    const levels = Array.from({ length: 200 }, (_, step) => eatenAt(BITE_AT + ((SWALLOW.to - BITE_AT) * step) / 199))
    expect(levels[0]).toBe(0)
    expect(levels.at(-1)).toBeGreaterThan(1)
    levels.slice(1).forEach((level, index) => expect(level).toBeGreaterThanOrEqual(levels[index]))
  })

  it('grinds without a pause for as long as it swallows', () => {
    const starts = operationSounds.grinding.filter(([name]) => name === 'grinding').map(([, wait]) => wait)
    expect(starts[0]).toBe(BITE_AT)
    starts.slice(1).forEach((wait, index) => expect(wait - starts[index]).toBeLessThan(1))
    expect(SWALLOW.to - starts.at(-1)!).toBeLessThan(1.2)
  })
})

describe('the devouring', () => {
  it('throws the player down, climbs over, bares the fangs and feeds before a spared player gets up', () => {
    const moments = [THROWN_AT, OVER_AT, ...listEnds(BARE), ...FEEDING, EATEN_AT, DEVOUR_SECONDS, MERCY_SECONDS]
    expect(moments).toEqual(moments.toSorted((a, b) => a - b))
  })

  it('has the fangs in at every bite and pulls them out in between', () => {
    expect(biteAt(BARE.to)).toBe(0)
    FEEDING.forEach((at, index) => {
      expect(biteAt(at)).toBeCloseTo(1)
      const next = FEEDING[index + 1]
      if (next) expect(Math.min(...Array.from({ length: 20 }, (_, step) => biteAt(at + ((next - at) * step) / 20)))).toBeLessThan(0.1)
    })
  })

  it('is heard at every bite and names only existing sounds within the scene', () => {
    for (const at of FEEDING) expect(devouringSounds.some(([name, wait]) => name === 'stab' && Math.abs(wait - at) < 0.05)).toBe(true)
    for (const [name, wait] of devouringSounds) {
      expect(oneShotNames).toContain(name)
      expect(wait).toBeLessThan(EATEN_AT)
    }
  })

  it('never flickers and ends in the dark', () => {
    expect(countFlashes(devouringLight, FRAME)).toBe(0)
    expect(devouringLight(DEVOUR_SECONDS - FRAME)).toBe(0)
  })

  it('is only for the ones the spider catches', () => {
    const { sim } = createTeam(1, 1, 2)
    const { monster, night } = sim.snapshot()
    const spider = { night, monster: { ...monster, form: 'spider', breed: 'widow' } } as const
    expect(attackSeconds(spider)).toBe(DEVOUR_SECONDS)
    expect(attackSeconds(spider, 'drone')).toBe(FACE_SECONDS)
    expect(attackSeconds({ night, monster })).toBe(FACE_SECONDS)
  })
})

describe('the blast', () => {
  it('flashes at most three times a second', () => {
    for (let from = 0; from < FACE_SECONDS - 1; from += 0.1) expect(countFlashes(blastLight, from)).toBeLessThanOrEqual(3)
  })

  it('throws the player down and goes dark before the scene ends', () => {
    expect(FLOORED_AT).toBeLessThan(FACE_SECONDS)
    expect(blastLight(FLOORED_AT)).toBe(1)
    expect(blastLight(FACE_SECONDS)).toBe(0)
  })

  it('names only existing sounds within the scene', () => {
    for (const [name, at] of blastSounds) {
      expect(oneShotNames).toContain(name)
      expect(at).toBeLessThan(FACE_SECONDS)
    }
  })
})

describe('the grading', () => {
  it('stays lit until the mark is made and is dark before the scene ends', () => {
    expect(gradingLight(STAMP_AT)).toBe(1)
    expect(gradingLight(FACE_SECONDS)).toBe(0)
    expect(countFlashes(gradingLight, STAMP_AT)).toBe(0)
  })

  it('names only existing sounds within the scene', () => {
    for (const [name, at] of gradingSounds) {
      expect(oneShotNames).toContain(name)
      expect(at).toBeLessThan(FACE_SECONDS)
    }
  })
})

describe('chooseYaw', () => {
  it('keeps the view when there is room', () => expect(chooseYaw(0.4, 2, () => 3)).toBe(0.4))

  it('turns to the nearest free direction', () => expect(Math.abs(chooseYaw(0, 2, (yaw) => (Math.abs(yaw) > 0.9 ? 3 : 0.5)))).toBeCloseTo(Math.PI / 3))

  it('takes the most open direction when none has room', () => expect(chooseYaw(0, 9, (yaw) => (Math.abs(yaw - Math.PI / 6) < 0.01 ? 2 : 1))).toBeCloseTo(Math.PI / 6))
})
