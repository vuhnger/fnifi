import * as THREE from 'three'
import { TAU, bearing } from '../../../../shared/common/math.ts'
import { QUESTIONS_PER_PLANET } from '../../../../shared/objectives/voyage.ts'
import type { PlanetView } from '../../../../shared/game/state.ts'
import { HUB, PLANET_RADIUS, CAP_BASE, planets } from '../../../../shared/map/universe.ts'
import { strings } from '../../../locales/strings.ts'
import { createCanvas, createTexture } from '../../engine/canvas.ts'
import { mergeGeometries } from '../../engine/geometry.ts'
import { createGlow } from './glow.ts'
import { HUB_CENTER, output, sunlight } from './glsl.ts'

const SCREEN = { width: 0.62, height: 0.4, y: 1.2, tilt: -0.42 }
const BEAM_HEIGHT = 26

function createBody() {
  const part = (geometry: THREE.BufferGeometry, y: number, z: number, tilt = 0) => ({ geometry, matrix: new THREE.Matrix4().makeRotationX(tilt).setPosition(0, y, z) })
  return mergeGeometries([
    part(new THREE.CylinderGeometry(0.42, 0.5, 0.1, 24), 0.03, 0),
    part(new THREE.CylinderGeometry(0.09, 0.15, 1.05, 16), 0.58, -0.02),
    part(new THREE.BoxGeometry(SCREEN.width + 0.08, SCREEN.height + 0.08, 0.06), SCREEN.y, 0, SCREEN.tilt),
    part(new THREE.BoxGeometry(0.62, 0.035, 0.2), 0.95, 0.16, 0.18),
  ])
}

const createShell = () => new THREE.ShaderMaterial({
  vertexShader: `
    varying vec3 face;
    void main() {
      face = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: `
    varying vec3 face;
    ${sunlight}
    void main() {
      gl_FragColor = vec4(vec3(0.3, 0.31, 0.33) * (sunlight(normalize(face)) + 0.12), 1.0);
      ${output}
    }`,
})

function createBeam() {
  const tint = new THREE.Color()
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, BEAM_HEIGHT, 20, 1, true), createGlow('beam', tint))
  beam.position.y = BEAM_HEIGHT / 2 + 0.05
  return { beam, tint }
}

class Station {
  readonly root = new THREE.Group()
  private readonly screen = createCanvas(512, 330)
  private readonly texture = createTexture(this.screen.canvas)
  private readonly tint: THREE.Color
  private solved = -1

  constructor({ x, z }: (typeof planets)[number], body: THREE.BufferGeometry, shell: THREE.Material) {
    const { beam, tint } = createBeam()
    const face = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.width, SCREEN.height), new THREE.MeshBasicMaterial({ map: this.texture }))
    face.rotation.x = SCREEN.tilt
    face.position.set(0, SCREEN.y + 0.032 * Math.sin(-SCREEN.tilt), 0.032 * Math.cos(SCREEN.tilt))
    this.tint = tint
    this.root.add(new THREE.Mesh(body, shell), face, beam)
    this.root.position.set(x, HUB_CENTER.y + PLANET_RADIUS - CAP_BASE, z)
    this.root.rotation.y = bearing({ x, z }, HUB)
  }

  show({ name, solved }: PlanetView) {
    if (solved === this.solved) return
    this.solved = solved
    const isDone = solved >= QUESTIONS_PER_PLANET
    const { canvas, context } = this.screen
    const planet = strings.universe.planets[name]
    const ink = isDone ? '#7dffa8' : '#8fd8ff'
    this.tint.set(ink)
    context.fillStyle = '#03090d'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.textAlign = 'center'
    context.fillStyle = ink
    context.font = '900 104px "Doto Variable", monospace'
    context.fillText(planet.name, 256, 128)
    context.font = '500 38px "Sometype Mono Variable", monospace'
    context.fillText(planet.topic, 256, 196)
    for (let index = 0; index < QUESTIONS_PER_PLANET; index++) {
      context.beginPath()
      context.arc(256 + (index - (QUESTIONS_PER_PLANET - 1) / 2) * 56, 262, 16, 0, TAU)
      context.lineWidth = 5
      context.strokeStyle = ink
      context.stroke()
      if (index < solved) context.fill()
    }
    this.texture.needsUpdate = true
  }
}

export function createStations() {
  const body = createBody()
  const shell = createShell()
  return planets.map((planet) => new Station(planet, body, shell))
}
