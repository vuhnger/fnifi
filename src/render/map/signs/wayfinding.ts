import { type Floor, WALL_THICKNESS } from '../../../../shared/map/building.ts'
import { nameFloor } from '../../../../shared/map/shapes.ts'
import { towerMachineOn } from '../../../../shared/game/rules.ts'
import type { Body } from '../../../../shared/map/world.ts'
import { TAU, distance } from '../../../../shared/common/math.ts'
import { strings } from '../../../locales/strings.ts'
import { createDrawing } from '../../engine/canvas.ts'

const ARROWS = ['ahead', 'left', 'right', 'none'] as const
type Arrow = (typeof ARROWS)[number]
type WaySpot = { floor: Floor; x: number; z: number; nx: number; nz: number; arrow: Arrow; isHung: boolean }

export const WAY_SIGN = { width: 1.6, height: 0.4, y: 2.68 }
const CELL = { width: 1024, height: 256 }
const PANEL = '#10161d'
const LETTERS = '#eef0ec'
const DISC = '#f0b51e'
const PROUD = WALL_THICKNESS / 2 + 0.02
const TURNS: Record<Exclude<Arrow, 'none'>, number> = { ahead: 0, left: -TAU / 4, right: TAU / 4 }

const hang = (floor: Floor, x: number, z: number, nx: number, arrow: Arrow): WaySpot => ({ floor, x, z, nx, nz: 0, arrow, isHung: true })
const mount = (floor: Floor, x: number, z: number, nx: number, nz: number, arrow: Arrow): WaySpot => ({ floor, x: x + nx * PROUD, z: z + nz * PROUD, nx, nz, arrow, isHung: false })

export const waySpots: WaySpot[] = [
  hang(0, 60, 16.6, 1, 'ahead'),
  hang(0, 18, 15.4, 1, 'ahead'),
  hang(1, 60, 16.1, 1, 'ahead'),
  hang(1, 17, 15.4, 1, 'ahead'),
  hang(1, 2.2, 15.4, 1, 'right'),
  hang(1, -2.2, 15.3, -1, 'left'),
  mount(0, -8.8, 15.4, 1, 0, 'ahead'),
  mount(0, -15.25, -8, 0, 1, 'ahead'),
  mount(1, 0, -0.1, 0, 1, 'ahead'),
  mount(1, -8, -10.5, 1, 0, 'ahead'),
  mount(0, -16, -10.9, 0, 1, 'none'),
  mount(0, -12.3, -15.5, 1, 0, 'none'),
  mount(1, -16, -20.1, 0, -1, 'none'),
  mount(1, -12.3, -15.5, 1, 0, 'none'),
  mount(6, -16, -10.9, 0, -1, 'none'),
  mount(6, -19.3, -10.5, 1, 0, 'none'),
]

export const hasWaySign = (door: Body, nx: number, nz: number) => waySpots.some((spot) => spot.floor === door.floor && spot.nx === nx && spot.nz === nz && distance(spot, door) < WALL_THICKNESS)

export const getCell = (arrow: Arrow): [number, number, number, number] => [0, ARROWS.indexOf(arrow) / ARROWS.length, 1, 1 / ARROWS.length]

function drawArrow(context: CanvasRenderingContext2D, turn: number) {
  context.save()
  context.translate(116, CELL.height / 2)
  context.rotate(turn)
  context.lineWidth = 20
  context.lineCap = context.lineJoin = 'round'
  context.strokeStyle = LETTERS
  context.beginPath()
  for (const [x, y] of [[0, 62], [0, -62]]) context.lineTo(x!, y!)
  for (const [i, [x, y]] of [[-46, -14], [0, -62], [46, -14]].entries()) context[i ? 'lineTo' : 'moveTo'](x!, y!)
  context.stroke()
  context.restore()
}

function drawMachine(context: CanvasRenderingContext2D, floor: Floor, x: number) {
  context.fillStyle = DISC
  context.beginPath()
  context.arc(x + 48, 184, 48, 0, TAU)
  context.fill()
  context.fillStyle = PANEL
  context.font = '700 64px Arial, sans-serif'
  context.textAlign = 'center'
  context.fillText(nameFloor(floor), x + 48, 207, 80)
  context.fillStyle = LETTERS
  context.textAlign = 'left'
  context.font = '400 76px Arial, sans-serif'
  context.fillText(strings.signs.machine, x + 120, 210)
}

export function createWayPicture() {
  const { context, texture } = createDrawing(CELL.width, CELL.height * ARROWS.length)
  return {
    texture,
    setNight(night: number) {
      const machine = towerMachineOn(night)
      context.fillStyle = PANEL
      context.fillRect(0, 0, CELL.width, CELL.height * ARROWS.length)
      ARROWS.forEach((arrow, index) => {
        context.save()
        context.translate(0, index * CELL.height)
        const x = arrow === 'none' ? 64 : 232
        if (arrow !== 'none') drawArrow(context, TURNS[arrow])
        context.fillStyle = LETTERS
        context.font = '700 96px Arial, sans-serif'
        context.fillText(strings.signs.tower, x, machine ? 108 : 162)
        if (machine) drawMachine(context, machine.floor, x)
        context.restore()
      })
      texture.needsUpdate = true
    },
  }
}
