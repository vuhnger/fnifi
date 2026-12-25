import * as THREE from 'three'
import { TAU } from '../../../../../shared/common/math.ts'
import type { Rng } from '../../../../../shared/common/rng.ts'
import { lathe } from '../../../engine/geometry.ts'
import { at, painted, rod } from '../../../engine/shapes.ts'

export type Shapes = THREE.BufferGeometry[]
export type Scene = (rng: Rng, players: number) => (step: number) => Shapes

export const [PORCELAIN, STEEL, INK, PAPER, BLOOD, SKIN, BONE, WOOD] = [0xcfccc0, 0x85888b, 0x141416, 0xc4bfae, 0x3a0705, 0x9c7259, 0xb3a583, 0x6b4a2c]

export const count = <T>(amount: number, create: (index: number) => T) => Array.from({ length: amount }, (_, index) => create(index))
export const move = (shapes: Shapes, x: number, z: number, yaw = 0, y = 0) => shapes.map((shape) => shape.rotateY(yaw).translate(x, y, z))
export const tip = (shapes: Shapes, lift: number) => shapes.map((shape) => shape.rotateX(Math.PI / 2).translate(0, lift, 0))
export const ball = (color: number, x: number, y: number, z: number, radius: number, tall = 1, long = 1) => painted(new THREE.SphereGeometry(radius, 10, 7).scale(1, tall, long).translate(x, y, z), color)
export const turned = (color: number, profile: [number, number][]) => painted(lathe(profile), color)
export const puddle = (color: number, x: number, z: number, width: number, long: number, y = 0.0015) => painted(new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2).scale(width, 1, long).translate(x, y, z), color)
export const standing = (color: number, x: number, z: number, height: number, radius: number, end = radius, sides = 8) => rod(color, at(x, 0, z), at(x, height, z), radius, end, sides)
export const around = (index: number, amount: number, radius: number) => ({ x: Math.sin((index / amount) * TAU) * radius, z: Math.cos((index / amount) * TAU) * radius })
export type Light = (rng: Rng) => (step: number) => { color: 'warm' | 'red'; shapes: Shapes }
export const lying = (color: number, x: number, z: number, width: number, long: number, yaw: number, y: number) => painted(new THREE.PlaneGeometry(width, long).rotateX(-Math.PI / 2).rotateY(yaw).translate(x, y, z), color)
