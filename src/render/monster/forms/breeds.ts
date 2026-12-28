import * as THREE from 'three'
import type { Breed } from '../../../../shared/monster/forms.ts'
import { FABRIC } from '../threadbare.ts'
import type { Shape } from '../variants.ts'
import type { Tread } from './footholds.ts'
import { type Blueprint, draft } from './grafted.ts'

export type Design = {
  blueprint: Blueprint
  ride: { moving: number; still: number; slump: number }
  tread: Tread
  kneeOut: number
  tremble: number
}
type Pair = { x: number; z: number; lengths: readonly [upper: number, lower: number]; girth: number }

const SHAPE: Shape = {
  face: { eyes: 1.14, jaw: 0.34, parts: { EyeBlinkTop: [0, 0.009, 0], EyeBlinkBottom: [0, -0.007, 0], InnerEyebrow: [0, 0.012, 0], MouthCorner: [-0.006, -0.012, 0], Cheek: [-0.01, -0.004, -0.006] } },
  iris: 0.0046,
  pupil: 0.0012,
  crook: 1,
  rot: 0.5,
  neck: 2.1,
  arm: 1,
  leg: 1,
  finger: 1,
  head: 1.08,
  size: 1.12,
  stoop: 0,
  cock: 0,
  reversed: false,
  nerves: 1.3,
  stutter: 0,
}
const HIPS = [
  { isHand: true, parent: 'Spine2', anchor: [0.17, 1.42, -0.03] },
  { isHand: true, parent: 'Spine1', anchor: [0.12, 1.25, -0.02] },
  { isHand: true, parent: 'Spine', anchor: [0.11, 1.08, -0.02] },
  { isHand: false, parent: 'Pelvis', anchor: [0.1, 0.92, 0] },
] as const
const FUR = { fabric: FABRIC.fur, tint: new THREE.Color(0.02, 0.012, 0.008) }
const SHELL = { fabric: FABRIC.shell, tint: new THREE.Color(0.012, 0.01, 0.011) }
const BRISTLE = new THREE.Color(0.075, 0.042, 0.024)

const createPairs = (pairs: readonly [Pair, Pair, Pair, Pair]) => pairs.map((pair, i) => ({ ...HIPS[i], ...pair }))

export const designs: Record<Breed, Design> = {
  huntsman: {
    blueprint: draft(SHAPE, createPairs([
      { x: 0.62, z: 1.36, lengths: [0.72, 1.04], girth: 0.74 },
      { x: 1.3, z: 0.62, lengths: [0.74, 1.06], girth: 0.66 },
      { x: 1.34, z: -0.3, lengths: [0.76, 1.08], girth: 0.66 },
      { x: 0.86, z: -1.18, lengths: [0.76, 1.02], girth: 0.76 },
    ]), { hasRags: true }),
    ride: { moving: 0.5, still: 0.36, slump: 0.2 },
    tread: { stride: [0.5, 1.15], swing: [0.2, 0.085], lift: 0.3 },
    kneeOut: 0.35,
    tremble: 0,
  },
  cellar: {
    blueprint: draft({ ...SHAPE, size: 0.86, head: 1.3, neck: 2.6, nerves: 2 }, createPairs([
      { x: 0.9, z: 1.7, lengths: [1.42, 1.72], girth: 0.42 },
      { x: 1.5, z: 0.7, lengths: [1.42, 1.76], girth: 0.38 },
      { x: 1.5, z: -0.5, lengths: [1.42, 1.76], girth: 0.38 },
      { x: 0.95, z: -1.55, lengths: [1.46, 1.72], girth: 0.44 },
    ]), { hasRags: true, build: 0.66 }),
    ride: { moving: 0.86, still: 0.78, slump: 0.24 },
    tread: { stride: [0.7, 1.4], swing: [0.3, 0.12], lift: 0.5 },
    kneeOut: 0.12,
    tremble: 0.011,
  },
  tarantula: {
    blueprint: draft({ ...SHAPE, size: 1.3, head: 1, neck: 1.5, nerves: 0.7 }, createPairs([
      { x: 0.6, z: 1.42, lengths: [0.62, 0.8], girth: 1.75 },
      { x: 1.2, z: 0.72, lengths: [0.6, 0.78], girth: 1.6 },
      { x: 1.24, z: -0.22, lengths: [0.6, 0.78], girth: 1.6 },
      { x: 0.92, z: -1.2, lengths: [0.66, 0.84], girth: 1.75 },
    ]), {
      hasRags: true,
      build: 1.18,
      husk: { cloth: FUR, hair: { perMetre: 480, length: 0.075, tint: BRISTLE }, isPointed: false },
      hind: { cloth: FUR, hair: { perMetre: 900, length: 0.09, tint: BRISTLE }, size: [0.3, 0.4, 0.27], rise: 0.02 },
    }),
    ride: { moving: 0.54, still: 0.42, slump: 0.3 },
    tread: { stride: [0.42, 1], swing: [0.36, 0.13], lift: 0.24 },
    kneeOut: 0.4,
    tremble: 0,
  },
  widow: {
    blueprint: draft({ ...SHAPE, size: 1.05 }, createPairs([
      { x: 0.5, z: 1.5, lengths: [0.86, 1.2], girth: 0.72 },
      { x: 1.12, z: 0.66, lengths: [0.8, 1.08], girth: 0.62 },
      { x: 1.08, z: -0.24, lengths: [0.76, 1], girth: 0.6 },
      { x: 0.66, z: -1.4, lengths: [0.9, 1.2], girth: 0.72 },
    ]), {
      hasRags: true,
      build: 0.86,
      husk: { cloth: SHELL, isPointed: true },
      hind: { cloth: SHELL, mark: new THREE.Color(0.5, 0.012, 0.008), size: [0.33, 0.37, 0.34], rise: 0.06 },
    }),
    ride: { moving: 0.54, still: 0.44, slump: 0.34 },
    tread: { stride: [0.45, 1], swing: [0.17, 0.08], lift: 0.26 },
    kneeOut: 0.25,
    tremble: 0,
  },
}
