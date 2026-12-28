import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { type Breed, type Form, ROAMING_HASTE, Shifter, breeds, forms, gaits } from '../../shared/monster/forms.ts'
import { createRng } from '../../shared/common/rng.ts'
import { nightOn } from '../../shared/game/nights.ts'
import { EYE_STANDING } from '../../shared/game/rules.ts'
import { SURGEON_NIGHT } from '../support/nights.ts'
import { Simulation } from '../../shared/game/simulation.ts'
import type { MonsterView } from '../../shared/game/state.ts'
import { WATCH_RANGE } from '../../shared/monster/walker.ts'
import { gap } from '../../shared/map/world.ts'
import { FormSounds } from '../../src/audio/monster/forms.ts'
import type { OneShotName } from '../../src/audio/engine/synth.ts'
import { designs } from '../../src/render/monster/forms/breeds.ts'
import { Footing } from '../../src/render/monster/forms/footing.ts'
import { createTeam } from '../support/team.ts'
import { carry } from '../support/bot.ts'
import { LOBBY } from '../support/places.ts'

const STEP = 0.05
const strange = forms.filter((form) => form !== 'man')

function lurk(seed: number, night: number, seconds: number, each: (after: MonsterView, before: MonsterView, sim: Simulation) => boolean | void) {
  const sim = new Simulation(seed)
  sim.addPlayer('a', 'Ada')!
  sim.startNight(night)
  sim.players.get('a')!.status = 'hidden'
  let before = sim.monster.view()
  for (let time = 0; time < seconds && sim.phase === 'playing'; time += STEP) {
    sim.update(STEP)
    const after = sim.monster.view()
    if (each(after, before, sim)) return sim
    before = after
  }
  return sim
}

const become = (form: Form, night: number) => {
  for (let seed = 1; seed < 20; seed++) {
    const sim = lurk(seed, night, 400, (after) => after.form === form && after.cling < 0)
    if (sim.monster.form === form) return sim
  }
  throw new Error(`never became ${form}`)
}

describe('forms', () => {
  it('stay a man on the first night and leave the last night to the Surgeon', () => {
    expect(nightOn(1).forms).toEqual(['man'])
    expect(nightOn(2).forms).toContain('spider')
    expect(nightOn(SURGEON_NIGHT).forms).toEqual([])
    lurk(3, 1, 300, (after) => expect(after.form).toBe('man'))
  })

  it('are the same for everyone who plays the same seed', () => {
    const record = () => {
      const seen: Form[] = []
      lurk(7, 3, 300, ({ form }) => void (form !== seen.at(-1) && seen.push(form)))
      return seen
    }
    expect(record()).toEqual(record())
    expect(record().length).toBeGreaterThan(1)
  })

  it('change only out of sight, never in a chase or while he holds somebody', { timeout: 60_000 }, () => {
    let changes = 0
    for (let seed = 5; seed <= 12; seed++) {
      const { sim, team } = createTeam(3, seed, 3)
      let before = sim.monster.view()
      team.play(240, () => {
        const after = sim.monster.view()
        if (after.form !== before.form && after.state !== 'absent') {
          changes++
          expect(['patrol', 'idle', 'search', 'retreat']).toContain(before.state)
          for (const { body } of sim.players.values()) expect(gap(body, before) < WATCH_RANGE - 1 && sim.world.clear(before.floor, body, before, EYE_STANDING)).toBe(false)
        }
        before = after
        return false
      })
    }
    expect(changes).toBeGreaterThan(3)
  })

  it('leave the bicycle to the man', () => {
    lurk(5, 3, 400, ({ form, riding }) => void (form !== 'man' && expect(riding).toBe(false)))
  })

  it('always pass through the man on the way to another form', () => {
    const shifter = new Shifter(createRng(6))
    const seen: Form[] = []
    for (let i = 0; i < 4000; i++) if (shifter.update(1, 5, 'patrol', false, () => true)) seen.push(shifter.form)
    expect(new Set(seen)).toEqual(new Set(forms))
    seen.forEach((form, i) => expect(form === 'man').toBe(i % 2 === 1))
  })

  it('bring another breed of spider every time, until all of them have come', () => {
    const shifter = new Shifter(createRng(8))
    const seen: (Breed | null)[] = []
    for (let i = 0; i < 6000; i++) if (shifter.update(1, 2, 'patrol', false, () => true) && shifter.form === 'spider') seen.push(shifter.breed)
    expect(new Set(seen)).toEqual(new Set(breeds))
    seen.slice(1).forEach((breed, i) => expect(breed).not.toBe(seen[i]))
  })

  it('tell everybody which breed of spider he is', () => {
    const { monster } = become('spider', 2)
    expect(breeds).toContain(monster.view().breed)
  })

  it.each(breeds)('give the %s legs that reach the places it stands on', (breed) => {
    const { blueprint: { homes, limbs, shape }, ride } = designs[breed]
    homes.forEach(({ x, z }, i) => expect(Math.hypot(x, z, ride.moving)).toBeLessThan((limbs[i].lengths[0] + limbs[i].lengths[1]) * shape.size + 0.3))
  })

  it('turn back into the man for the final fight', () => {
    const shifter = new Shifter(createRng(4))
    while (shifter.form === 'man') shifter.update(1, 5, 'patrol', false, () => true)
    shifter.update(STEP, 5, 'patrol', true, () => false)
    expect(shifter.form).not.toBe('man')
    shifter.update(STEP, 5, 'patrol', true, () => true)
    expect(shifter.form).toBe('man')
    expect(shifter.update(500, 5, 'patrol', true, () => true)).toBe(false)
  })

  it.each(strange)('%s keeps close to the pace of a man in a hunt and roams faster, for it has no bicycle', (form) => {
    const shifter = new Shifter(createRng(9))
    shifter.form = form
    for (const isHunting of [true, false]) {
      let sum = 0
      for (let i = 0; i < 20_000; i++) sum += shifter.paceAfter(STEP, isHunting)
      expect(sum / 20_000 / gaits[form].pace).toBeCloseTo(isHunting ? 1 : ROAMING_HASTE, 1)
    }
  })

  it.each(strange)('a bottle stuns %s', (form) => {
    const sim = become(form, 5)
    const ada = sim.players.get('a')!
    ada.status = 'active'
    carry(ada, ['bottle'])
    sim.monster.body = { ...LOBBY }
    ada.body = { ...sim.monster.body }
    for (const angle of [0, 1, 2, 3].map((turn) => (turn * Math.PI) / 2)) {
      const spot = sim.world.reach(sim.monster.body.floor, sim.monster.body, angle, 3)
      if (gap({ floor: sim.monster.body.floor, ...spot }, sim.monster.body) < 2.5) continue
      ada.body = { floor: sim.monster.body.floor, ...spot }
      sim.act('a', { type: 'throw', yaw: angle + Math.PI, pitch: 0 })
      break
    }
    for (let time = 0; time < 1 && sim.monster.state !== 'stunned'; time += STEP) sim.update(STEP)
    expect(sim.monster.state).toBe('stunned')
    expect(sim.monster.form).toBe(form)
  })
})

describe('the spider', () => {
  it('moves in bursts with complete stillness between them', () => {
    let [still, moving, starts] = [0, 0, 0]
    lurk(2, 2, 400, (after, before) => {
      if (after.form !== 'spider' || after.state !== 'patrol') return
      if (after.speed === 0) still++
      else moving++
      if (after.speed > 0 && before.speed === 0) starts++
    })
    expect(moving).toBeGreaterThan(100)
    expect(still).toBeGreaterThan(50)
    expect(starts).toBeGreaterThan(20)
  })

  it('uses the ceiling once he has learned to climb', () => {
    const climbed = [1, 2, 3, 4, 5, 6].some((seed) => {
      let isAloft = false
      lurk(seed, 4, 400, ({ form, cling }) => {
        isAloft ||= form === 'spider' && cling > 3
        return isAloft
      })
      return isAloft
    })
    expect(climbed).toBe(true)
  })
})

describe('the giant', () => {
  it('comes from the third night and never climbs', { timeout: 60_000 }, () => {
    expect(nightOn(2).forms).not.toContain('giant')
    let seen = 0
    for (const seed of [1, 2, 3, 4]) {
      lurk(seed, 5, 400, ({ form, cling }) => {
        if (form !== 'giant') return
        seen++
        expect(cling).toBeLessThanOrEqual(0)
      })
    }
    expect(seen).toBeGreaterThan(200)
  })

  it('catches from further away than the man', () => {
    const isCaught = (form: Form) => {
      const sim = form === 'man' ? lurk(1, 5, 1, () => true) : become(form, 5)
      const ada = sim.players.get('a')!
      sim.monster.place({ floor: 0, x: 97, z: 8 }, false)
      ada.status = 'active'
      for (let time = 0; time < 5 && ada.status === 'active'; time += STEP) {
        ada.body = { floor: sim.monster.body.floor, x: sim.monster.body.x + 1.2, z: sim.monster.body.z }
        if (sim.monster.state !== 'chase') sim.monster.alert(ada)
        sim.monster.update(STEP)
        if (sim.monster.state === 'attack') return true
      }
      return false
    }
    expect(isCaught('giant')).toBe(true)
    expect(isCaught('man')).toBe(false)
  })
})

describe('the sounds of a form', () => {
  const base: MonsterView = { floor: 0, x: 90, z: 8, yaw: 0, speed: 2, state: 'patrol', riding: false, berserk: false, target: null, cling: -1, form: 'man' }
  const listen = (view: MonsterView) => {
    const heard: OneShotName[] = []
    const sounds = new FormSounds({ play: (name) => void heard.push(name) }, 1)
    for (let time = 0; time < 60; time += STEP) sounds.update(STEP, view, 0)
    return heard
  }

  it('tell every form from the man and from each other', () => {
    expect(listen(base)).toEqual([])
    const heard = strange.flatMap((form) => [...new Set(listen({ ...base, form }))])
    expect(heard.length).toBeGreaterThanOrEqual(strange.length * 4)
    expect(new Set(heard).size).toBe(heard.length)
  })

  it('go on without steps while he stands still, never the same twice in a row, and end when he leaves', () => {
    for (const form of strange) {
      const [step] = listen({ ...base, form })
      const still = listen({ ...base, form, speed: 0 })
      expect(new Set(still).size).toBeGreaterThanOrEqual(3)
      expect(still).not.toContain(step)
      expect(still.every((name, index) => name !== still[index - 1])).toBe(true)
      expect(listen({ ...base, form, state: 'absent' })).toEqual([])
    }
  })
})

describe('footing', () => {
  const homes = [{ x: 0.8, z: 0.5, isHand: true }, { x: -0.8, z: 0.5, isHand: true }, { x: 0.8, z: -0.5, isHand: true }, { x: -0.8, z: -0.5, isHand: true }]
  const body = new THREE.Vector3(97, 0, 8)
  const holds = (footing: Footing) => homes.map((_, i) => footing.hold(i, 0, 0, 1, new THREE.Vector3()))

  it('keeps every hand planted while the body stands still', () => {
    const footing = new Footing(homes)
    footing.update(STEP, 0, body, 0)
    const before = holds(footing)
    for (let i = 0; i < 60; i++) footing.update(STEP, 0, body, 0)
    expect(holds(footing)).toEqual(before)
  })

  it('steps one hand after another when the body moves', () => {
    const footing = new Footing(homes)
    const moved = body.clone()
    let together = 0
    let steps = 0
    footing.update(STEP, 0, moved, 0)
    for (let i = 0; i < 60; i++) {
      const before = holds(footing)
      moved.x += 0.1
      footing.update(STEP, 0, moved, 0)
      const changed = holds(footing).filter((hold, index) => hold !== before[index]).length
      steps += changed
      together = Math.max(together, changed)
    }
    expect(steps).toBeGreaterThan(12)
    expect(together).toBeLessThan(homes.length)
  })
})
