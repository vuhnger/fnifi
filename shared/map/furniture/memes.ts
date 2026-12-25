import type { Floor } from '../building.ts'
import { Restless } from './restless.ts'

export const MEME_WALL: { floor: Floor; x: number; z0: number; z1: number } = { floor: 2, x: 135.69, z0: 1.75, z1: 9.35 }
export const RESTLESS = ['anatomy', 'commits', 'rota', 'seal', 'raft', 'chat', 'iceberg', 'captcha', 'days', 'office', 'ducreux', 'lost', 'vangogh', 'lift'] as const

const TURNED_AFTER_NIGHT = [0, 0, 0, 4, 9, RESTLESS.length, RESTLESS.length, RESTLESS.length, RESTLESS.length]

const wallPoints = [0, 0.25, 0.5, 0.75, 1].map((share) => ({ x: MEME_WALL.x, z: MEME_WALL.z0 + (MEME_WALL.z1 - MEME_WALL.z0) * share }))

export class MemeWall extends Restless {
  constructor(night: number) {
    super({ floor: MEME_WALL.floor, pointsAt: () => wallPoints }, TURNED_AFTER_NIGHT[night - 1], TURNED_AFTER_NIGHT[night])
  }
}
