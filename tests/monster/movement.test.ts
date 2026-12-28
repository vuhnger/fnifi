import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { ANGER, STALK, THEFT } from '../../shared/game/rules.ts'
import { nightRules } from '../support/nights.ts'
import type { Cast } from '../../src/render/characters/character.ts'
import { Pantemannen } from '../../src/render/monster/pantemannen.ts'
import { shapes, variants } from '../../src/render/monster/variants.ts'
import { loadPantemannen } from '../support/model.ts'

const FRAME = 1 / 60
const WARM_UP = 1.5
const SECONDS = 3
const TOUCHING = 0.004
const { walk: slowest } = nightRules[0]
const walk = Math.max(...nightRules.map((rules) => rules.walk))
const run = Math.max(...nightRules.map((rules) => rules.run))
const speeds = { slowestWalk: slowest, fastestWalk: walk * ANGER.growth.walk, search: walk * 1.5, investigate: walk * 1.7, stalk: STALK.pace, slowestRun: nightRules[0].run, fastestRun: run, theft: THEFT.speed, fury: run * 1.2 * ANGER.growth.run }

describe('movement', () => {
  let cast: Cast

  beforeAll(async () => {
    cast = await loadPantemannen()
  }, 60_000)

  function travel(him: Pantemannen, speed: number, gallop = 0) {
    const eye = new THREE.Vector3(0, 1.62, 40)
    const toes = (['L', 'R'] as const).map((side) => ({ bone: him.bone(`${side}_Toe0`), last: new THREE.Vector3(), now: new THREE.Vector3() }))
    const slips: number[] = []
    const heads: number[] = []
    let landings = 0
    him.play(speed > 3.4 ? 'run' : 'walk')
    him.gallop = gallop
    for (let time = 0; time < SECONDS; time += FRAME) {
      him.root.position.z += speed * FRAME
      eye.z += speed * FRAME
      him.watch(eye)
      him.update(FRAME, speed)
      heads.push(him.headPosition(new THREE.Vector3()).y)
      for (const toe of toes) {
        const wasLow = toe.last.y < him.root.position.y + TOUCHING
        toe.last.copy(toe.now)
        toe.bone.getWorldPosition(toe.now)
        const isLow = Math.max(toe.last.y, toe.now.y) < him.root.position.y + TOUCHING
        if (time < WARM_UP || !isLow) continue
        if (!wasLow) landings++
        slips.push(Math.hypot(toe.now.x - toe.last.x, toe.now.z - toe.last.z) / FRAME / speed)
      }
    }
    const settled = heads.slice(WARM_UP / FRAME)
    return { slip: slips.reduce((sum, slip) => sum + slip, 0) / slips.length, grounded: slips.length, bob: Math.max(...settled) - Math.min(...settled), landings }
  }

  describe.each(Object.entries(speeds))('%s', (_, speed) => {
    it('grip', () => {
      const { slip, grounded, landings } = travel(new Pantemannen(cast), speed)
      expect(grounded).toBeGreaterThan(30)
      expect(landings).toBeGreaterThanOrEqual(3)
      expect(slip).toBeLessThan(0.05)
    })

    it('level head', () => {
      expect(travel(new Pantemannen(cast), speed).bob).toBeLessThan(0.02)
    })
  })

  it.each([nightRules[2].run, run, speeds.fury])('gallop at %f', (speed) => {
    const { slip, grounded } = travel(new Pantemannen(cast), speed, 1)
    expect(grounded).toBeGreaterThan(30)
    expect(slip).toBeLessThan(0.05)
  })

  it.each(variants.filter((variant) => !shapes[variant].reversed).flatMap((variant) => Object.values(speeds).map((speed) => [variant, speed] as const)))('%s at %f', (variant, speed) => {
    expect(travel(new Pantemannen(cast, variant), speed).bob).toBeLessThan(0.05)
  })

  it.each(variants)('variant %s', (variant) => {
    const him = new Pantemannen(cast, variant)
    travel(him, run, 1)
    him.root.traverse(({ matrixWorld }) => expect(matrixWorld.elements.every(Number.isFinite)).toBe(true))
  })

  it('rest', () => {
    const stand = (him: Pantemannen) => {
      him.root.position.set(0, 0, 0)
      him.watch(null)
      him.gallop = 0
      him.play('idle', 0)
      for (let time = 0; time < 1; time += FRAME) him.update(FRAME)
      return ['L_Hand', 'R_Finger21', 'L_Foot', 'R_Toe0', 'Spine2'].map((name) => him.bone(name).quaternion.clone())
    }
    const rested = stand(new Pantemannen(cast))
    const him = new Pantemannen(cast)
    travel(him, run, 1)
    stand(him).forEach((turn, i) => expect(turn.angleTo(rested[i])).toBeLessThan(0.02))
  })
})
