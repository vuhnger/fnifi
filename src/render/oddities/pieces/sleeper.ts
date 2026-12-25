import * as THREE from 'three'
import { UP } from '../../engine/geometry.ts'
import { distance } from '../../../../shared/common/math.ts'
import { heightAt } from '../../../../shared/map/building.ts'
import { props } from '../../../../shared/map/furniture/furniture.ts'
import type { OddityView } from '../../../../shared/oddities/oddity.ts'
import type { Assets } from '../../engine/assets.ts'
import { Character } from '../../characters/character.ts'
import type { Act } from './act.ts'

const CUSHION = { sofa: 0.5, longSofa: 0.64 }

function cushionAt({ floor, x, z }: OddityView) {
  const long = props.some((prop) => prop.model === 'longSofa' && prop.floor === floor && distance(prop, { x, z }) < 0.5)
  return long ? CUSHION.longSofa : CUSHION.sofa
}

export class Sleeper implements Act {
  readonly root = new THREE.Group()
  private readonly lying: Character
  private readonly slumped: Character
  private view: OddityView | null = null

  constructor(assets: Assets) {
    const still = (name: 'student2' | 'student4', clip: 'idle' | 'sit') => {
      const character = new Character(assets, name)
      character.play(clip, 0)
      character.update(0.3)
      character.root.traverse((object) => (object.castShadow = false))
      for (const material of character.materials) material.color.multiplyScalar(0.3)
      character.root.updateMatrixWorld(true)
      const pivot = new THREE.Group()
      pivot.add(character.root)
      this.root.add(pivot)
      return character
    }
    this.lying = still('student4', 'idle')
    this.lying.tilt(this.lying.bone('L_Thigh'), -0.5)
    this.lying.tilt(this.lying.bone('L_Calf'), 0.95)
    this.lying.tilt(this.lying.bone('R_Thigh'), -0.12)
    this.lying.tilt(this.lying.bone('Head'), 0.9, UP)
    this.lying.root.rotation.set(-Math.PI / 2, Math.PI / 2, 0, 'YXZ')
    this.lying.root.position.set(0.84, CUSHION.sofa, 0.06)
    this.slumped = still('student2', 'sit')
    this.slumped.tilt(this.slumped.bone('Spine'), 0.42)
    this.slumped.tilt(this.slumped.bone('Spine1'), 0.3)
    this.slumped.tilt(this.slumped.bone('Neck'), 0.4)
    this.slumped.tilt(this.slumped.bone('Head'), 0.5)
    this.show(null)
  }

  show(view: OddityView | null) {
    this.view = view
    this.root.visible = view !== null
    if (!view) return
    this.root.position.set(view.x, heightAt(view.floor, view.x, view.z), view.z)
    this.root.rotation.y = view.yaw
    this.lying.root.position.y = cushionAt(view)
    this.lying.root.visible = view.variant === 0
    this.slumped.root.visible = view.variant !== 0
  }

  update(_dt: number, time: number) {
    if (!this.view) return
    const breath = 1 + Math.sin(time * 1.35) * 0.012
    this.lying.bone('Spine1').scale.set(breath, breath, breath)
    this.slumped.bone('Spine1').scale.set(breath, breath, breath)
  }
}
