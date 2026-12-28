import * as THREE from 'three'
import { TAU } from '../../../shared/common/math.ts'
import { EMOTE } from '../../../shared/game/rules.ts'
import { type EmoteView, rowPulls } from '../../../shared/player/emotes.ts'
import type { Character } from '../characters/character.ts'
import { bendLimb } from '../characters/limb.ts'
import { mergeInPlace } from '../engine/geometry.ts'

type Side = { name: 'L' | 'R'; outward: 1 | -1 }

type Limb = readonly [upper: string, lower: string, end: string]

const SIDES: readonly Side[] = [{ name: 'L', outward: 1 }, { name: 'R', outward: -1 }]
const RISE_SECONDS = 0.35
const SIX_SEVEN = { beatsPerSecond: 2.2, height: 1.14, bob: 0.08, spread: 0.22, ahead: 0.32, roll: -1.9 }
const POLING = { seconds: 1.1, push: 0.38, lean: 0.55, length: 1.45 }
const ARM: Limb = ['UpperArm', 'Forearm', 'Hand']
const LEG: Limb = ['Thigh', 'Calf', 'Foot']
const ROWER = { hips: 0.13, back: -0.12, lean: { reach: 0.55, pull: -0.5 }, foot: { spread: 0.17, height: 0.09, ahead: 0.42 } }
const SKI = { length: 2.05, width: 0.045, thickness: 0.018, ahead: 0.12, tip: 0.1 }

const goal = new THREE.Vector3()
const elbow = new THREE.Vector3()
const hand = new THREE.Vector3()
const tip = new THREE.Vector3()
const feet = SIDES.map(() => new THREE.Vector3())
const heading = new THREE.Quaternion()
const axis = new THREE.Vector3()

let gear: { ski: THREE.BufferGeometry; pole: THREE.BufferGeometry; skiMaterial: THREE.Material; poleMaterial: THREE.Material } | null = null

function createGear() {
  const body = new THREE.BoxGeometry(SKI.width, SKI.thickness, SKI.length).translate(0, SKI.thickness / 2, 0)
  const bend = new THREE.BoxGeometry(SKI.width, SKI.thickness, SKI.tip).translate(0, SKI.thickness / 2, SKI.tip / 2).rotateX(-0.5).translate(0, 0, SKI.length / 2)
  const shaft = new THREE.CylinderGeometry(0.008, 0.006, POLING.length, 6).translate(0, -POLING.length / 2, 0)
  const grip = new THREE.CylinderGeometry(0.016, 0.014, 0.12, 8).translate(0, -0.04, 0)
  const basket = new THREE.CylinderGeometry(0.035, 0.035, 0.006, 10).translate(0, -POLING.length + 0.08, 0)
  return {
    ski: mergeInPlace([body, bend]),
    pole: mergeInPlace([shaft, grip, basket]),
    skiMaterial: new THREE.MeshStandardMaterial({ color: 0xe8e4dc, roughness: 0.35 }),
    poleMaterial: new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.5, metalness: 0.3 }),
  }
}

function pullAt(age: number) {
  let released = 0
  for (const { start, end } of rowPulls) {
    if (age < start) return 1 - THREE.MathUtils.smoothstep(age, released, start)
    if (age < end) return THREE.MathUtils.smoothstep(age, start, end)
    released = end
  }
  return 1
}

const getStrength = (age: number, seconds: number) => Math.min(1, age / RISE_SECONDS, (seconds - age) / RISE_SECONDS)

export class Emoter {
  private root: THREE.Object3D = new THREE.Group()
  private skis: THREE.Mesh[] = []
  private poles: THREE.Mesh[] = []

  perform(figure: Character, view: EmoteView | null, time: number) {
    const age = view ? time - view.since : -1
    const seconds = view ? EMOTE.seconds[view.emote] : 0
    const isPlaying = age >= 0 && age <= seconds
    this.root = figure.root
    this.showGear(isPlaying && view?.emote === 'ski')
    if (!view || !isPlaying) return
    const strength = Math.max(0, getStrength(age, seconds))
    if (view.emote === 'sixSeven') this.weigh(figure, age, strength)
    else if (view.emote === 'ski') this.pole(figure, age, strength)
    else this.row(figure, age, strength)
  }

  private weigh(figure: Character, age: number, strength: number) {
    const swing = Math.sin(age * TAU * SIX_SEVEN.beatsPerSecond)
    for (const side of SIDES) {
      this.reach(figure, side, ARM, goal.set(side.outward * SIX_SEVEN.spread, SIX_SEVEN.height + swing * side.outward * SIX_SEVEN.bob, SIX_SEVEN.ahead), elbow.set(side.outward * 0.8, -0.7, -0.3), strength)
      this.turnPalm(figure, side, side.outward * SIX_SEVEN.roll * strength)
    }
  }

  private pole(figure: Character, age: number, strength: number) {
    const cycle = (age / POLING.seconds) % 1
    const isPushing = cycle < POLING.push
    const back = isPushing ? cycle / POLING.push : 1 - (cycle - POLING.push) / (1 - POLING.push)
    const eased = THREE.MathUtils.smoothstep(back, 0, 1)
    figure.tilt(figure.bone('Spine1'), POLING.lean * eased * strength)
    this.placeSkis(figure)
    SIDES.forEach((side, index) => {
      this.reach(figure, side, ARM, goal.set(side.outward * 0.26, THREE.MathUtils.lerp(1.42, 0.82, eased), THREE.MathUtils.lerp(0.42, -0.32, eased)), elbow.set(side.outward * 0.7, -0.2, -0.7), strength)
      figure.bone(`${side.name}_Hand`).getWorldPosition(hand)
      this.root.worldToLocal(hand)
      tip.set(side.outward * 0.34, isPushing ? 0 : 0.2, THREE.MathUtils.lerp(0.18, -0.9, eased))
      const pole = this.poles[index]
      pole.position.copy(hand)
      pole.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, tip.sub(hand).normalize().negate())
    })
  }

  private row(figure: Character, age: number, strength: number) {
    const pull = pullAt(age)
    this.sit(figure, THREE.MathUtils.lerp(ROWER.lean.reach, ROWER.lean.pull, pull), strength)
    for (const side of SIDES) this.reach(figure, side, ARM, goal.set(side.outward * 0.09, THREE.MathUtils.lerp(0.66, 0.5, pull), THREE.MathUtils.lerp(0.72, 0.02, pull)), elbow.set(side.outward * 0.7, -0.3, -0.6), strength)
  }

  private sit(figure: Character, lean: number, strength: number) {
    const { root } = figure
    const { spread, height, ahead } = ROWER.foot
    root.updateWorldMatrix(true, true)
    SIDES.forEach(({ name, outward }, index) => root.worldToLocal(figure.bone(`${name}_Foot`).getWorldPosition(feet[index])).lerp(goal.set(outward * spread, height, ahead), strength))
    figure.bone('').position.lerp(goal.set(0, ROWER.hips, ROWER.back), strength)
    figure.tilt(figure.bone('Spine'), lean * strength)
    SIDES.forEach((side, index) => this.reach(figure, side, LEG, feet[index], elbow.set(side.outward * 0.15, 0.6, 0.8), 1))
  }

  private turnPalm(figure: Character, { name }: Side, angle: number) {
    const forearm = figure.bone(`${name}_Forearm`)
    figure.bone(`${name}_Hand`).getWorldPosition(axis).sub(forearm.getWorldPosition(hand)).normalize()
    figure.tilt(forearm, angle, axis.applyQuaternion(this.root.getWorldQuaternion(heading).invert()))
  }

  private reach(figure: Character, { name }: Side, [upper, lower, tail]: Limb, local: THREE.Vector3, bend: THREE.Vector3, strength: number) {
    figure.root.updateMatrixWorld(true)
    this.root.getWorldQuaternion(heading)
    this.root.localToWorld(local)
    const end = figure.bone(`${name}_${tail}`)
    local.lerpVectors(end.getWorldPosition(hand), local, strength)
    bendLimb(figure.bone(`${name}_${upper}`), figure.bone(`${name}_${lower}`), end, local, bend.applyQuaternion(heading))
  }

  private placeSkis(figure: Character) {
    SIDES.forEach((side, index) => {
      figure.bone(`${side.name}_Foot`).getWorldPosition(hand)
      this.root.worldToLocal(hand)
      this.skis[index].position.set(hand.x, 0, hand.z + SKI.ahead)
    })
  }

  private showGear(isShown: boolean) {
    if (isShown && !this.skis.length) this.createGear()
    if (this.skis[0] && this.skis[0].parent !== this.root) this.root.add(...this.skis, ...this.poles)
    for (const part of [...this.skis, ...this.poles]) part.visible = isShown
  }

  private createGear() {
    gear ??= createGear()
    const create = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
      const mesh = new THREE.Mesh(geometry, material)
      mesh.castShadow = true
      return mesh
    }
    this.skis = SIDES.map(() => create(gear!.ski, gear!.skiMaterial))
    this.poles = SIDES.map(() => create(gear!.pole, gear!.poleMaterial))
  }
}
