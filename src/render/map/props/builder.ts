import type { PropModel } from '../../../../shared/map/furniture/furniture.ts'
import type { Paint } from './paints.ts'

type Point = [number, number, number]

export type Box = (paint: Paint, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => void
export type Quad = (paint: Paint, a: Point, b: Point, c: Point, d: Point, area?: [number, number, number, number]) => void
export type PropBuilders = Partial<Record<PropModel, (tools: { box: Box; quad: Quad }) => void>>
