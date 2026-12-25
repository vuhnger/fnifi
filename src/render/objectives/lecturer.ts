import * as THREE from 'three'
import type { Look } from '../../../shared/player/look.ts'
import type { Cast } from '../characters/character.ts'
import { AHEAD, UP } from '../engine/geometry.ts'
import { Wearer } from '../player/wearer.ts'

type Take = { nod?: number; turn?: number; roll?: number; jaw?: number; eyes?: number; away?: number; isGone?: true }

const LOOK: Look = { figure: 3, costume: 0, skin: 0, hair: 5, beard: 0, glasses: 1, headwear: 0, jacket: 4, trousers: 3, bag: 0 }
const STUDIO = new THREE.Vector3(-160, -40, 0)
const WALL_BEHIND = 0.9
const NEAR = 0.8
const LENS_DROP = 0.03

const takes = {
  closed: {},
  half: { jaw: 0.22, nod: 0.03 },
  open: { jaw: 0.42, nod: -0.03 },
  notes: { nod: 0.42 },
  aside: { turn: 0.6, nod: 0.08 },
  stare: { nod: 0.06, eyes: -0.12 },
  mouthing: { nod: 0.06, eyes: -0.12, jaw: 0.6 },
  tilted: { roll: 0.62, eyes: -0.05, jaw: 0.3 },
  broken: { roll: 0.95, nod: -0.28, jaw: 1.1, eyes: 0.5 },
  gone: { isGone: true },
  near: { away: 0.5, nod: 0.12, jaw: 0.75, eyes: 0.6 },
  wide: { away: 0.4, roll: 0.16, jaw: 1.55, eyes: 0.85 },
} satisfies Record<string, Take>

export type TakeName = keyof typeof takes
export const takeNames = Object.keys(takes) as TakeName[]

export class Lecturer {
  readonly root = new THREE.Group()
  private readonly figure: Wearer
  private readonly rest: { bone: THREE.Object3D; turned: THREE.Quaternion }[]
  private readonly eye = new THREE.Vector3()

  constructor(assets: Cast) {
    this.figure = new Wearer(assets, LOOK)
    this.figure.play('idle', 0)
    this.figure.update(0.1)
    this.rest = ['Neck', 'Head', 'LEye', 'REye'].map((name) => ({ bone: this.figure.bone(name), turned: this.figure.bone(name).quaternion.clone() }))
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(6, 4), new THREE.MeshStandardMaterial({ color: 0x8d8f8a, roughness: 1 }))
    wall.position.set(0, 1.6, -WALL_BEHIND)
    this.root.add(this.figure.root, wall)
    this.root.position.copy(STUDIO)
    this.root.visible = false
  }

  pose(name: TakeName, camera: THREE.Camera) {
    const { nod = 0, turn = 0, roll = 0, jaw = 0, eyes = 0, away = NEAR, isGone }: Take = takes[name]
    const { figure } = this
    figure.root.visible = !isGone
    figure.mouth = Math.max(jaw, 0.001)
    figure.update(0)
    for (const { bone, turned } of this.rest) bone.quaternion.copy(turned)
    this.root.updateMatrixWorld(true)
    figure.headPosition(this.eye)
    camera.position.copy(this.eye).add(new THREE.Vector3(0, 0.08 - LENS_DROP, away))
    camera.rotation.set(0, 0, 0)
    figure.tilt(figure.bone('Neck'), nod * 0.5)
    figure.tilt(figure.bone('Head'), nod * 0.5)
    figure.tilt(figure.bone('Head'), turn, UP)
    figure.tilt(figure.bone('Head'), roll, AHEAD)
    for (const side of ['LEye', 'REye']) figure.tilt(figure.bone(side), -eyes)
  }
}
