import * as THREE from 'three'
import { WALL_THICKNESS } from '../../../../shared/map/building.ts'
import { createRng } from '../../../../shared/common/rng.ts'
import { BLISS, BLISS_DOOR } from '../../../../shared/map/bliss.ts'
import { strings } from '../../../locales/strings.ts'
import { createCanvas, createTexture } from '../../engine/canvas.ts'
import { createParticles } from '../../engine/geometry.ts'
import { type Pen, fillArea, fillDisc, stainPaper, writeText } from '../memes/pen.ts'
import { HAND } from '../../engine/fonts.ts'
import { getFloorLevel } from '../../engine/shapes.ts'
import { plate } from '../signs/signs.ts'
import { displaceShader } from '../../engine/displacement.ts'

const SHEET = 512
const NOTE = { x: 0, y: 0, width: 256, height: 340 }
const STAIN = { x: 256, y: 0, size: 256 }
const STAINS: [x: number, z: number, size: number][] = [[67.3, 5.1, 2.6], [71.6, 2.4, 1.9], [77.6, 5.2, 2.2], [78.9, 8.2, 2.1], [79.1, 11.1, 1.7]]
const PUFFS = 130
const VISIBLE_RANGE = 34
const LEVEL = getFloorLevel(BLISS.floor)
const [HALL] = BLISS.rects

function drawNote(pen: Pen, [title, ...lines]: string[]) {
  fillArea(pen, '#d9d1b0', NOTE)
  writeText(pen, title, { x: 16, y: 14, width: 224, height: 124 }, { size: 74, font: HAND, weight: 700, color: '#7c1a14', align: 'center', leading: 0.8 })
  lines.forEach((line, index) => writeText(pen, line, { x: 18, y: 146 + index * 104, width: 220, height: 92 }, { size: 42, font: HAND, weight: 700, color: '#0c1226', leading: 0.8 }))
  stainPaper(pen, 7, NOTE.width, NOTE.height)
}

function drawStain(pen: Pen) {
  const random = createRng(26)
  const middle = STAIN.x + STAIN.size / 2
  for (let i = 0; i < 70; i++) {
    const reach = random() * 74
    const angle = random() * 6.3
    fillDisc(pen, `rgba(${34 + random() * 26},${32 + random() * 20},8,0.13)`, middle + Math.cos(angle) * reach, STAIN.size / 2 + Math.sin(angle) * reach, 8 + random() * 36, 8 + random() * 28, angle)
  }
}

const createCell = (x: number, y: number, width: number, height: number): [number, number, number, number] => [x / SHEET, y / SHEET, width / SHEET, height / SHEET]

export function buildBliss() {
  const { canvas, context } = createCanvas(SHEET, SHEET)
  drawNote(context, strings.reek)
  drawStain(context)
  const material = new THREE.MeshStandardMaterial({ map: createTexture(canvas), roughness: 0.55, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
  const note = plate(0.48, 0.64, createCell(NOTE.x, NOTE.y, NOTE.width, NOTE.height))
  note.rotateZ(0.05)
  note.translate(BLISS_DOOR.x - 0.96, LEVEL + 1.55, BLISS_DOOR.z + WALL_THICKNESS / 2 + 0.008)
  const stains = STAINS.map(([x, z, size], index) => {
    const stain = plate(size, size * 0.8, createCell(STAIN.x, STAIN.y, STAIN.size, STAIN.size))
    stain.rotateX(-Math.PI / 2)
    stain.rotateY(index * 1.9)
    return stain.translate(x, LEVEL + 0.006, z)
  })
  const group = new THREE.Group()
  for (const geometry of [note, ...stains]) {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    group.add(mesh)
  }
  return group
}

const createMiasma = () =>
  displaceShader(new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 }, glow: { value: 1 } },
    vertexShader: `
      uniform float time;
      varying float density;
      void main() {
        float age = fract(position.y + time * (0.035 + position.x * 0.02));
        vec3 place = vec3(mix(${HALL.x0.toFixed(1)}, ${HALL.x1.toFixed(1)}, position.x), 0.3 + age * 1.8, mix(${HALL.z0.toFixed(1)}, ${HALL.z1.toFixed(1)}, position.z));
        if (position.z > 0.62) {
          float along = (position.z - 0.62) / 0.38;
          place = vec3(${BLISS_DOOR.x.toFixed(2)} + (position.x - 0.5 + along * 0.3) * (0.7 + along * 2.4), 0.3 + age * (1.8 - along * 0.7), ${(BLISS_DOOR.z - 2).toFixed(1)} + along * 4.2);
        }
        place.xz += vec2(sin(time * 0.31 + position.z * 40.0), cos(time * 0.27 + position.x * 40.0)) * 0.3 * age;
        vec4 view = modelViewMatrix * vec4(place, 1.0);
        density = smoothstep(0.0, 0.25, age) * (1.0 - age) * smoothstep(0.4, 1.8, -view.z);
        gl_PointSize = clamp((520.0 + 620.0 * age) / -view.z, 4.0, 460.0);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform float glow;
      varying float density;
      void main() {
        float round = max(0.0, 1.0 - 2.0 * length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(mix(vec3(0.02, 0.022, 0.005), vec3(0.2, 0.21, 0.045), glow), round * round * density * 0.34);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), 'place')

export class Miasma {
  private readonly material = createMiasma()
  readonly root = createParticles(PUFFS, this.material)

  constructor() {
    this.root.position.y = LEVEL
  }

  setPower(on: boolean) {
    this.material.uniforms.glow.value = on ? 1 : 0
  }

  update(time: number, eye: THREE.Vector3) {
    this.root.visible = eye.y > LEVEL && eye.y < LEVEL + 3 && Math.hypot(eye.x - BLISS_DOOR.x, eye.z - BLISS_DOOR.z) < VISIBLE_RANGE
    this.material.uniforms.time.value = time
  }
}
