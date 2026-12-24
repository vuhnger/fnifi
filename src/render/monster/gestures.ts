import * as THREE from 'three'
import { type Gesture, type GestureView, gestureSeconds } from '../../../shared/monster/gestures.ts'
import { clamp, TAU } from '../../../shared/common/math.ts'
import type { Character } from '../characters/character.ts'
import type { Expression } from '../characters/face.ts'
import { bendLimb } from '../characters/limb.ts'
import { AHEAD, UP } from '../engine/geometry.ts'

type Hand = readonly [outward: number, up: number, ahead: number]
type Motion = Partial<Expression> & { nod?: number; roll?: number; turn?: number; lean?: number; hunch?: number; near?: Hand; far?: Hand; curl?: number }

const RISE_SECONDS = 0.5
const head = new THREE.Vector3()
const goal = new THREE.Vector3()
const pole = new THREE.Vector3()
const heading = new THREE.Quaternion()
const { smoothstep, lerp } = THREE.MathUtils

const pulse = (t: number, rate: number) => Math.max(0, Math.sin(t * rate * TAU))

const motions: Record<Gesture, (t: number) => Motion> = {
  sniff: (t) => {
    const draw = pulse(t, 1.6)
    return { nod: -0.32 - draw * 0.1, turn: Math.sin(t * 2.1) * 0.4, jaw: -0.02, parts: { MNose: [0, 0.004 * draw, 0.002 * draw], Upperlip: [0, 0.006 * draw, 0.002], MUpperLip: [0, 0.006 * draw, 0.002], InnerEyebrow: [-0.004, -0.006, 0.002], Cheek: [0, 0.006 * draw, 0.003] } }
  },
  listen: (t) => ({ roll: 0.62, turn: 0.5, nod: 0.08, eyes: 1.2, jaw: 0.06, near: [0.25, -0.03 + Math.sin(t * 1.3) * 0.005, 0], parts: { EyeBlinkTop: [0, 0.011, 0], EyeBlinkBottom: [0, -0.008, 0], InnerEyebrow: [0, 0.012, 0] } }),
  laugh: (t) => {
    const heave = Math.abs(Math.sin(t * 15))
    return { nod: -0.18 + heave * 0.1, hunch: 0.12 + heave * 0.07, jaw: 0.2 + heave * 0.14, parts: { MouthCorner: [0.013, 0.007, -0.004], Upperlip: [0.004, 0.009, 0], MUpperLip: [0, 0.008, 0], Cheek: [0.004, 0.008, 0.002], EyeBlinkTop: [0, 0.009, 0], EyeBlinkBottom: [0, 0.001, 0], InnerEyebrow: [0, 0.012, 0] } }
  },
  unhinge: (t) => {
    const drop = smoothstep(t, 0.2, 2.5) * (1 - smoothstep(t, 2.75, 2.85))
    return { jaw: drop * 0.8, roll: drop * 0.2, eyes: 1 + drop * 0.18, parts: { MJaw: [0, -0.034 * drop, 0.004], MouthCorner: [-0.012 * drop, -0.02 * drop, 0], Cheek: [-0.012 * drop, -0.01 * drop, -0.008 * drop], EyeBlinkTop: [0, 0.01, 0], EyeBlinkBottom: [0, -0.008, 0] } }
  },
  chatter: (t) => ({ jaw: 0.07 + 0.07 * Math.sin(t * 71), nod: Math.sin(t * 71) * 0.012, hunch: 0.16, parts: { Upperlip: [0.006, 0.01, 0], MUpperLip: [0, 0.009, 0], MBottomLip: [0, -0.008, 0], MouthBottom: [0.006, -0.007, 0], MouthCorner: [0.014, 0.002, 0] } }),
  smile: (t) => {
    const spread = smoothstep(t, 0.3, 3)
    return { eyes: 1 + spread * 0.14, jaw: spread * 0.08, nod: spread * 0.12, parts: { MouthCorner: [0.026 * spread, 0.02 * spread, -0.006 * spread], Upperlip: [0.012 * spread, 0.01 * spread, 0], MUpperLip: [0, 0.007 * spread, 0], Cheek: [0.006 * spread, 0.01 * spread, 0.004 * spread], EyeBlinkTop: [0, 0.01, 0], EyeBlinkBottom: [0, -0.007, 0] } }
  },
  drawDown: (t) => {
    const pull = smoothstep(t, 0.7, 3)
    const height = lerp(0.04, -0.13, pull)
    return { nod: -0.1, jaw: pull * 0.3, near: [0.11, height, 0.14], far: [0.11, height - 0.015, 0.145], parts: { EyeBlinkBottom: [0, -0.016 * pull, 0.002], Cheek: [0, -0.02 * pull, 0], MouthCorner: [-0.004, -0.018 * pull, 0], Upperlip: [0, -0.004 * pull, 0], EyeBlinkTop: [0, 0.008, 0] } }
  },
  peer: (t) => ({ lean: 0.75 * smoothstep(t, 0, 1.6), roll: -0.35, eyes: 1.12, parts: { EyeBlinkTop: [0, 0.01, 0], EyeBlinkBottom: [0, -0.007, 0], InnerEyebrow: [0, 0.014, 0], MouthCorner: [0.012, 0.01, 0] } }),
  beckon: (t) => ({ roll: 0.22, near: [0.16, -0.22, 0.52], curl: 0.55 + 0.55 * Math.sin(t * 5.4), jaw: 0.04, parts: { MouthCorner: [0.018, 0.014, -0.004], EyeBlinkTop: [0, 0.009, 0] } }),
  reach: (t) => ({ near: [0.14, -0.1 + Math.sin(t * 9) * 0.03, 0.66], far: [0.16, -0.16 + Math.sin(t * 9 + 2) * 0.03, 0.6], nod: -0.12, jaw: 0.4, curl: 0.25 + 0.25 * Math.sin(t * 13), parts: { EyeBlinkTop: [0, 0.011, 0], EyeBlinkBottom: [0, -0.008, 0] } }),
  point: (t) => {
    const open = smoothstep(t, 0.3, 1.2)
    return { near: [0.24, -0.2, 0.7], nod: 0.14, jaw: open * 0.75, eyes: 1 + open * 0.2, parts: { MJaw: [0, -0.026 * open, 0], MouthCorner: [-0.01 * open, -0.012 * open, 0], Cheek: [-0.01 * open, -0.008 * open, -0.007 * open], EyeBlinkTop: [0, 0.012, 0], EyeBlinkBottom: [0, -0.009, 0], InnerEyebrow: [0, -0.006, 0] } }
  },
  coverEyes: (t) => {
    const apart = smoothstep(t, 1.9, 3.4)
    return { near: [0.08 + apart * 0.06, 0.01 - apart * 0.05, 0.15], far: [0.08 + apart * 0.06, -apart * 0.05, 0.155], curl: apart * 0.35, nod: 0.24 * (1 - apart) + 0.05, eyes: 1 + apart * 0.22, jaw: apart * 0.16, parts: { EyeBlinkTop: [0, 0.013 * apart, 0], EyeBlinkBottom: [0, -0.014 * apart, 0], Cheek: [0, -0.012 * apart, 0], MouthCorner: [0.016 * apart, 0.004 * apart, 0] } }
  },
  droop: (t) => {
    const down = smoothstep(t, 0, 0.9) * (1 - smoothstep(t, 2.9, 3.02))
    const up = smoothstep(t, 2.95, 3.05)
    return { nod: down * 1.05 - up * 0.22, roll: down * 0.32, hunch: down * 0.34, jaw: down * 0.5 + up * 0.1, eyes: 1 + up * 0.2, parts: { EyeBlinkTop: [0, 0.012 * up - 0.004 * down, 0], EyeBlinkBottom: [0, -0.009 * up, 0], MouthCorner: [0, -0.012 * down, 0] } }
  },
  shudder: (t) => {
    const fit = smoothstep(t, 0.2, 0.5) * (1 - smoothstep(t, 1.7, 1.75))
    return { turn: Math.sin(t * 53) * 0.42 * fit, roll: Math.sin(t * 41) * 0.2 * fit, hunch: 0.14 * fit, jaw: 0.3 * fit, eyes: 1.1, parts: { MouthCorner: [0.01, -0.006, 0], EyeBlinkTop: [0, 0.01, 0], EyeBlinkBottom: [0, -0.007, 0] } }
  },
  lookBehind: (t) => {
    const round = smoothstep(t, 0.2, 2.4) * (1 - smoothstep(t, 3.7, 4.2))
    return { turn: round * 2.5, nod: -0.12 * round, jaw: round * 0.12, eyes: 1 + round * 0.12, parts: { EyeBlinkTop: [0, 0.009, 0], EyeBlinkBottom: [0, -0.006, 0], MouthCorner: [0.012 * round, -0.004 * round, 0] } }
  },
}

export class Gesticulation {
  private motion: Motion = {}
  private side = 1
  private strength = 0

  follow(view: GestureView | null, dt: number) {
    if (view) {
      this.motion = motions[view.gesture](view.age)
      this.side = view.side
    }
    const left = view ? gestureSeconds[view.gesture] - view.age : 0
    this.strength += (clamp(left / RISE_SECONDS, 0, 1) - this.strength) * Math.min(1, dt * 9)
  }

  express(face: Expression): Expression {
    const { strength, motion } = this
    const parts = { ...face.parts }
    for (const [part, to] of Object.entries(motion.parts ?? {}) as [keyof typeof parts, Hand][]) {
      const from = parts[part] ?? [0, 0, 0]
      parts[part] = [lerp(from[0], to[0], strength), lerp(from[1], to[1], strength), lerp(from[2], to[2], strength)]
    }
    return { parts, eyes: lerp(face.eyes, Math.max(face.eyes, motion.eyes ?? 0), strength), jaw: lerp(face.jaw, Math.max(face.jaw, motion.jaw ?? 0), strength) }
  }

  bendTrunk(figure: Character) {
    const lean = (this.motion.lean ?? 0) * this.side * this.strength
    for (const part of ['Spine1', 'Spine2']) figure.tilt(figure.bone(part), lean / 2, AHEAD)
    figure.tilt(figure.bone('Spine1'), (this.motion.hunch ?? 0) * this.strength)
  }

  turnHead(figure: Character) {
    const bone = figure.bone('Head')
    figure.tilt(bone, (this.motion.turn ?? 0) * this.side * this.strength, UP)
    figure.tilt(bone, (this.motion.nod ?? 0) * this.strength)
    figure.tilt(bone, (this.motion.roll ?? 0) * this.side * this.strength, AHEAD)
  }

  raiseHands(figure: Character) {
    if (this.strength < 0.01) return
    this.raise(figure, this.side, this.motion.near)
    this.raise(figure, -this.side, this.motion.far)
  }

  private raise(figure: Character, outward: number, at?: Hand) {
    if (!at) return
    const side = outward > 0 ? 'L' : 'R'
    const hand = figure.bone(`${side}_Hand`)
    figure.root.updateMatrixWorld(true)
    figure.root.getWorldQuaternion(heading)
    figure.headPosition(head)
    goal.set(at[0] * outward, at[1], at[2]).multiplyScalar(figure.root.scale.x).applyQuaternion(heading).add(head)
    goal.lerpVectors(hand.getWorldPosition(pole), goal, this.strength)
    pole.set(outward * 0.7, -0.7, -0.25).applyQuaternion(heading)
    bendLimb(figure.bone(`${side}_UpperArm`), figure.bone(`${side}_Forearm`), hand, goal, pole)
    const curl = (this.motion.curl ?? 0) * this.strength
    if (curl) for (const finger of [1, 2, 3, 4]) for (const joint of ['', 1, 2]) figure.tilt(figure.bone(`${side}_Finger${finger}${joint}`), -curl)
  }
}
