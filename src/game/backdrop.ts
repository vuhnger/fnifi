import * as THREE from 'three'
import { MACHINE } from '../../shared/building.ts'
import type { View } from '../render/view.ts'

const NIGHT = 2
const DREAD = 0.12

const focus = new THREE.Vector3()

export function showBackdrop({ building, items, sites, actors, oddities, mourners, traps, stage }: View) {
  building.lamps.setNight(NIGHT)
  building.landmarks.setNight(NIGHT)
  building.lamps.setPower(true)
  building.landmarks.setPower(true)
  building.machines.show('PANT', true)
  building.showPond(null, [])
  building.showPenguins(null, [])
  items.sync([])
  sites.sync(null, [], 0)
  actors.clear()
  traps.clear()
  oddities.sync([], true)
  mourners.sync([], stage.camera.position)
  stage.beam = 0
  stage.dread = DREAD
}

export function updateBackdrop(view: View, dt: number, time: number) {
  const { building, stage } = view
  const sway = Math.sin(time * 0.13)
  stage.camera.position.set(MACHINE.x + 4.6, 1.5, MACHINE.z + 1.9 + sway * 0.25)
  focus.set(MACHINE.x, 1.15, MACHINE.z + (innerWidth > innerHeight ? 1.5 : 0) + sway * 0.1)
  stage.camera.lookAt(focus)
  building.update(dt, 0, stage.camera.position)
  view.render(dt)
}
