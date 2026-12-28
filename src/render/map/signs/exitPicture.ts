import { TAU } from '../../../../shared/common/math.ts'
import { createDrawing } from '../../engine/canvas.ts'

const GREEN = '#0a7a3c'
const LIT = '#eafff0'
const FLOOR = 114

type Pen = { limb: (width: number, ...points: number[]) => void; head: (x: number, y: number, radius: number) => void }

function createPen(context: CanvasRenderingContext2D): Pen {
  return {
    limb(width, ...points) {
      context.lineWidth = width
      context.beginPath()
      for (let i = 0; i < points.length; i += 2) context.lineTo(points[i]!, points[i + 1]!)
      context.stroke()
    },
    head(x, y, radius) {
      context.beginPath()
      context.ellipse(x, y, radius, radius * 1.15, 0, 0, TAU)
      context.fill()
    },
  }
}

function run({ limb, head }: Pen, x: number, way: 1 | -1) {
  const at = (...points: number[]) => points.map((value, index) => (index % 2 ? value : x + way * value))
  head(...(at(16, 28) as [number, number]), 10)
  limb(12, ...at(8, 46, -4, 74))
  limb(12, ...at(-4, 74, 16, 88, 8, 112))
  limb(12, ...at(-4, 74, -18, 96, -42, 96))
  limb(12, ...at(8, 48, 28, 62, 44, 54))
  limb(12, ...at(6, 48, -16, 50, -26, 66))
}

function stand({ limb, head }: Pen, x: number, height: number, hand: [number, number]) {
  const top = FLOOR - height
  const shoulder = top + height * 0.27
  const hip = top + height * 0.56
  head(x - height * 0.05, top + height * 0.09, height * 0.075)
  limb(3, x - height * 0.04, top + height * 0.14, x, shoulder)
  limb(height * 0.11, x, shoulder + 3, x, hip)
  limb(4, x - 2, hip, x - height * 0.05, FLOOR)
  limb(4, x + 2, hip, x + height * 0.05, FLOOR)
  limb(3, x, shoulder, x + height * 0.12, top + height * 0.5, x + height * 0.1, top + height * 0.82)
  limb(3, x, shoulder, (x + hand[0]) / 2, Math.max(shoulder, hand[1]) + 4, ...hand)
}

function lie({ limb, head }: Pen) {
  head(58, 104, 10)
  limb(12, 74, 106, 104, 108)
  limb(12, 104, 108, 124, 100, 142, 110)
  limb(10, 80, 106, 96, 92)
}

const PICTURES: ((pen: Pen) => void)[] = [
  (pen) => run(pen, 96, 1),
  (pen) => (run(pen, 96, 1), stand(pen, 192, 62, [184, 104])),
  (pen) => (run(pen, 96, 1), stand(pen, 192, 88, [164, 74])),
  (pen) => (run(pen, 88, -1), stand(pen, 172, 100, [122, 52])),
  (pen) => (lie(pen), stand(pen, 128, 108, [72, 92])),
  (pen) => stand(pen, 120, 112, [60, 100]),
  (pen) => (stand(pen, 66, 96, [96, 70]), stand(pen, 128, 108, [98, 70])),
  (pen) => (lie(pen), stand(pen, 44, 100, [70, 94]), stand(pen, 142, 110, [104, 96])),
]

export function createExitPicture() {
  const { context, texture } = createDrawing(256, 128)
  const pen = createPen(context)
  return {
    texture,
    setNight(night: number) {
      context.fillStyle = GREEN
      context.fillRect(0, 0, 256, 128)
      context.fillStyle = context.strokeStyle = LIT
      context.lineCap = context.lineJoin = 'round'
      pen.limb(7, 168, 18, 214, 18, 214, 112, 168, 112, 168, 18)
      pen.limb(7, 18, 64, 44, 64)
      pen.limb(7, 30, 52, 18, 64, 30, 76)
      PICTURES[night - 1]!(pen)
      texture.needsUpdate = true
    },
  }
}
