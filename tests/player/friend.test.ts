import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { Simulation } from '../../shared/game/simulation.ts'
import { Friend } from '../../src/render/player/friend.ts'
import type { Assets } from '../../src/render/engine/assets.ts'

vi.mock('../../src/render/player/wearer.ts', () => ({ Wearer: class { root = Object.assign(new THREE.Group(), { name: 'figure' }); play() {} update() {} castShadows() {} } }))
vi.mock('../../src/render/characters/grip.ts', () => ({ Grip: class {} }))
vi.mock('../../src/render/player/gradeSheet.ts', () => ({ GradeSheet: class { mesh = new THREE.Group() } }))
vi.mock('../../src/render/player/label.ts', () => ({ createLabel: () => Object.assign(new THREE.Sprite(), { name: 'label' }) }))

function meet(isWatched: boolean) {
  const sim = new Simulation(1)
  sim.addPlayer('a', 'A')
  sim.addPlayer('b', 'B')
  sim.startNight(1)
  const view = { ...sim.snapshot('a').players[1], light: true, battery: 1 }
  const friend = new Friend({} as Assets)
  friend.track.push(0, view)
  friend.update(1 / 60, view, 0, new THREE.Vector3(view.x, 1.6, view.z), isWatched, () => {})
  const [torch] = friend.root.children.filter((part) => part instanceof THREE.SpotLight)
  return { figure: friend.root.getObjectByName('figure')!.visible, label: friend.root.getObjectByName('label')!.visible, light: torch.intensity > 0 }
}

describe('a teammate', () => {
  it('has a figure and a name', () => expect(meet(false)).toEqual({ figure: true, label: true, light: true }))

  it('leaves only the light when somebody watches through their eyes', () => expect(meet(true)).toEqual({ figure: false, label: false, light: true }))
})
