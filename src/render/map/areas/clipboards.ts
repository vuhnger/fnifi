import * as THREE from 'three'
import type { AreaName } from '../../../../shared/map/areas.ts'
import { FLOOR_HEIGHT, WALL_THICKNESS } from '../../../../shared/map/building.ts'
import { TAU } from '../../../../shared/common/math.ts'
import { strings } from '../../../locales/strings.ts'
import { canvasOf, textureOf } from '../../engine/canvas.ts'
import { writeRows, writeText } from '../memes/pen.ts'
import { HAND, MONO, typefaces } from '../../oddities/pieces/fonts.ts'
import { merged } from '../../oddities/pieces/shapes.ts'
import { plate } from '../signs/signs.ts'
import { clipboardSpots } from './clipboardSpots.ts'

const WIDTH = 320
const HEIGHT = 452
const COLUMNS = 4
const ROWS = 2
const TALL = 0.48
const EYE_LEVEL = 1.56
const PROUD = WALL_THICKNESS / 2 + 0.012
const TEXT = { x: 24, width: WIDTH - 48 }
const WOOD = '#33201a'

const cellOf = (index: number) => [index % COLUMNS, Math.floor(index / COLUMNS)]

function createBoards() {
  return merged(clipboardSpots.map(({ floor, x, z, nx, nz }, index) => {
    const [column, row] = cellOf(index)
    return plate((TALL * WIDTH) / HEIGHT, TALL, [column / COLUMNS, row / ROWS, 1 / COLUMNS, 1 / ROWS])
      .rotateY(Math.atan2(nx, nz))
      .translate(x + nx * PROUD, floor * FLOOR_HEIGHT + EYE_LEVEL, z + nz * PROUD)
  }))
}

function drawClip(brush: CanvasRenderingContext2D) {
  const steel = brush.createLinearGradient(0, 4, 0, 62)
  steel.addColorStop(0, '#4c4e4d')
  steel.addColorStop(0.45, '#7c7d79')
  steel.addColorStop(1, '#2f3130')
  brush.fillStyle = steel
  brush.beginPath()
  brush.moveTo(76, 62)
  brush.quadraticCurveTo(80, 42, 128, 38)
  brush.lineTo(134, 8)
  brush.lineTo(186, 8)
  brush.lineTo(192, 38)
  brush.quadraticCurveTo(240, 42, 244, 62)
  brush.fill()
  brush.fillStyle = WOOD
  brush.beginPath()
  brush.arc(WIDTH / 2, 18, 7, 0, TAU)
  brush.fill()
}

function drawBoard(brush: CanvasRenderingContext2D, { title, hand, nights }: (typeof strings.clipboards)[AreaName], night: number) {
  brush.fillStyle = WOOD
  brush.fillRect(0, 0, WIDTH, HEIGHT)
  brush.fillStyle = '#7a766b'
  brush.fillRect(14, 34, WIDTH - 28, HEIGHT - 48)
  drawClip(brush)
  writeText(brush, title, { ...TEXT, y: 72, height: 40 }, { size: 30, weight: 700 })
  writeRows(brush, nights[night - 1], { ...TEXT, y: 118, height: 306 }, hand ? { size: 56, font: HAND, weight: 700, color: '#101830', leading: 0.8 } : { size: 30, font: MONO, leading: 1.1 })
}

export class Clipboards {
  readonly root: THREE.Mesh
  private readonly sheet = canvasOf(WIDTH * COLUMNS, HEIGHT * ROWS)
  private readonly texture = textureOf(this.sheet.canvas)

  constructor() {
    this.root = new THREE.Mesh(createBoards(), new THREE.MeshStandardMaterial({ map: this.texture, roughness: 0.75 }))
    this.root.matrixAutoUpdate = false
  }

  setNight(night: number) {
    this.draw(night)
    void typefaces.then(() => this.draw(night))
  }

  private draw(night: number) {
    const { context } = this.sheet
    clipboardSpots.forEach(({ area }, index) => {
      const [column, row] = cellOf(index)
      context.save()
      context.translate(column * WIDTH, row * HEIGHT)
      drawBoard(context, strings.clipboards[area], night)
      context.restore()
    })
    this.texture.needsUpdate = true
  }
}
