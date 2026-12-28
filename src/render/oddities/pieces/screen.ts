import * as THREE from 'three'
import { type Room, roomAt } from '../../../../shared/map/building.ts'
import { type Prop, props } from '../../../../shared/map/furniture/furniture.ts'
import type { OddityView } from '../../../../shared/oddities/oddity.ts'
import { noise } from '../../engine/noise.ts'
import { createCanvas, createTexture } from '../../engine/canvas.ts'
import { displaceShader } from '../../engine/displacement.ts'
import { at, getFloorLevel } from '../../engine/shapes.ts'

const HUNG = 0.14
const WIDTH = 1024
const HEIGHT = 410
const SCREEN_ASPECT = WIDTH / HEIGHT

const findBoard = (room: Room) => {
  const inside = (model: Prop['model']) => props.find((prop) => prop.model === model && prop.room === room.id && prop.floor === room.floor)
  return { board: inside('board') ?? inside('whiteboard'), projector: inside('projector') }
}

class Beam {
  readonly mesh: THREE.Mesh
  private readonly uniforms = { power: { value: 0 }, time: { value: 0 } }

  constructor() {
    const material = displaceShader(new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute float reach;
        varying float along;
        varying vec3 spot;
        varying float graze;
        void main() {
          along = reach;
          vec4 world = modelMatrix * vec4(position, 1.0);
          spot = world.xyz;
          graze = abs(dot(normalize(mat3(modelMatrix) * normal), normalize(cameraPosition - spot)));
          gl_Position = projectionMatrix * viewMatrix * world;
        }`,
      fragmentShader: `
        uniform float power, time;
        varying float along;
        varying vec3 spot;
        varying float graze;
        ${noise}
        void main() {
          float smoke = noise3(spot * 2.6 + vec3(time * 0.12, -time * 0.05, time * 0.07));
          gl_FragColor = vec4(vec3(0.55, 0.68, 0.76) * power * (0.3 + smoke) * mix(0.05, 0.0, smoothstep(0.0, 0.85, along)) * smoothstep(0.0, 0.45, graze), 1.0);
        }`,
    }))
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material)
    this.mesh.frustumCulled = false
  }

  aim(from: THREE.Vector3, corners: THREE.Vector3[]) {
    const sides = corners.flatMap((corner, index) => [from, corner, corners[(index + 1) % corners.length]])
    this.mesh.geometry.dispose()
    this.mesh.geometry = new THREE.BufferGeometry().setFromPoints(sides)
    this.mesh.geometry.computeVertexNormals()
    this.mesh.geometry.setAttribute('reach', new THREE.Float32BufferAttribute(sides.map((point) => (point === from ? 0 : 1)), 1))
  }

  shine(power: number, time: number) {
    this.uniforms.power.value = power
    this.uniforms.time.value = time % 1000
  }
}

export class Screen {
  readonly mesh: THREE.Mesh
  readonly context: CanvasRenderingContext2D
  private readonly beam = new Beam()
  private readonly canvas: HTMLCanvasElement
  private readonly texture: THREE.Texture
  private readonly uniforms

  constructor() {
    const { canvas, context } = createCanvas(WIDTH, HEIGHT)
    this.canvas = canvas
    this.context = context
    this.texture = createTexture(canvas)
    this.uniforms = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      words: { value: this.texture },
      power: { value: 0 },
      time: { value: 0 },
      chalk: { value: 0 },
      tear: { value: 0 },
    }
    const material = displaceShader(new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      fog: true,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      vertexShader: `
        #include <fog_pars_vertex>
        varying vec2 place;
        void main() {
          place = uv;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        #include <fog_pars_fragment>
        uniform sampler2D words;
        uniform float power, time, chalk, tear;
        varying vec2 place;
        ${noise}
        void main() {
          float row = floor(place.y * 60.0);
          float roll = fract(place.y * 0.7 - time * 0.11);
          float jolt = step(0.93 - tear * 0.5, hash13(vec3(row, floor(time * 9.0), 3.0)));
          vec2 at = vec2(place.x + jolt * (hash13(vec3(row, floor(time * 13.0), 7.0)) - 0.5) * (0.012 + tear * 0.09), place.y);
          float ink = texture2D(words, at).r;
          float ghost = texture2D(words, at + vec2(0.006 + tear * 0.02, 0.0)).r;
          float grain = hash13(vec3(floor(place * vec2(330.0, 130.0)), floor(time * 24.0)));
          float edge = smoothstep(0.0, 0.05, place.x) * smoothstep(0.0, 0.08, place.y) * smoothstep(0.0, 0.05, 1.0 - place.x) * smoothstep(0.0, 0.08, 1.0 - place.y);
          float hot = exp(-dot(place - 0.5, place - 0.5) * 3.2);
          float field = edge * hot * (0.62 + 0.3 * grain) * (0.82 + 0.18 * smoothstep(0.0, 0.12, roll));
          vec3 paper = vec3(0.62, 0.74, 0.8) * field;
          vec3 light = mix(paper * (1.0 - ink * 0.96) * vec3(1.0 - ghost * 0.3, 1.0, 1.0), paper * 0.42 + vec3(0.9, 0.93, 0.86) * ink * (0.6 + 0.4 * grain), chalk) * power;
          float cover = mix(edge * clamp(power * 1.4, 0.0, 1.0), clamp(max(ink * 0.95, edge * 0.35) * min(1.0, power * 2.0), 0.0, 1.0), chalk);
          gl_FragColor = vec4(light / max(cover, 0.001), cover);
          #include <fog_fragment>
        }`,
    }))
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), material)
  }

  get meshes() {
    return [this.mesh, this.beam.mesh]
  }

  hang({ floor, x, z }: Pick<OddityView, 'floor' | 'x' | 'z'>, isPaper = false): THREE.Vector3 | null {
    const room = roomAt(floor, x, z)
    const { board, projector } = room ? findBoard(room) : {}
    if (!board) return null
    const { mesh, beam } = this
    const chalk = board.model === 'board'
    const [width, height] = chalk ? [6.2, 1.7] : [2.9, 1.14]
    const forward = at(Math.sin(board.yaw), 0, Math.cos(board.yaw))
    const middle = at(board.x, getFloorLevel(board.floor) + board.y + (chalk ? 0.95 : 0.6), board.z)
    this.cover(width, height, chalk && !isPaper)
    mesh.position.copy(middle).addScaledVector(forward, isPaper ? HUNG : chalk ? 0.09 : 0.03)
    mesh.rotation.y = board.yaw
    const lens = projector ? at(projector.x, getFloorLevel(projector.floor) + projector.y + 0.02, projector.z) : middle.clone().addScaledVector(forward, 7.5).setY(getFloorLevel(board.floor) + 2.95)
    const { x: wide, y: tall } = mesh.scale
    const right = at(forward.z, 0, -forward.x)
    beam.aim(lens, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([side, up]) => mesh.position.clone().addScaledVector(right, (side * wide) / 2).setY(middle.y + (up * tall) / 2)))
    return middle.addScaledVector(forward, chalk ? 2.6 : 1.9).setY(getFloorLevel(board.floor) + 1.05)
  }

  private cover(width: number, height: number, chalk: boolean) {
    const wide = Math.min(width, height * SCREEN_ASPECT * 1.25)
    this.mesh.scale.set(wide, height, 1)
    this.uniforms.chalk.value = chalk ? 1 : 0
  }

  wipe() {
    this.context.fillStyle = '#000'
    this.context.fillRect(0, 0, this.canvas.width, this.canvas.height)
    this.context.fillStyle = this.context.strokeStyle = '#fff'
    this.changed()
  }

  changed() {
    this.texture.needsUpdate = true
  }

  shine(power: number, time: number, tear: number, haze = power) {
    this.uniforms.power.value = power
    this.uniforms.time.value = time % 1000
    this.uniforms.tear.value = tear
    this.beam.shine(haze, time)
  }
}
