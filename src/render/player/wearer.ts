import * as THREE from 'three'
import type { Look } from '../../../shared/player/look.ts'
import { BACKPACK_DEPTH, type Torso, createBackpack } from './backpack.ts'
import { Character, type Cast } from '../characters/character.ts'
import { mergeInPlace } from '../engine/geometry.ts'
import { type Skull, createBeanie, createCap, createHeadband, createHood, createPompom } from './headwear.ts'
import { createGlasses, createGoggles } from './eyewear.ts'
import { createBeard } from './beards.ts'
import { getCostume, wornLook } from './costumes.ts'
import { createSweater } from './sweater.ts'
import { type Box, CAP, clothColor, repaintFigure } from './repaint.ts'
import { withoutParts } from './trim.ts'

const male: Torso = { shoulder: 1.5, front: 0.142, back: -0.135, width: 0.17 }
const female: Torso = { shoulder: 1.45, front: 0.1, back: -0.145, width: 0.15 }
const builds: { torso: Torso; skull: Skull }[] = [
  { torso: male, skull: { width: 0.106, depth: 0.124, top: 0.24, middle: -0.003 } },
  { torso: female, skull: { width: 0.092, depth: 0.115, top: 0.217, middle: 0.004 } },
  { torso: male, skull: { width: 0.096, depth: 0.112, top: 0.225, middle: 0.016 } },
  { torso: female, skull: { width: 0.1, depth: 0.114, top: 0.214, middle: 0.019 } },
]

const PONYTAIL: Box[] = [[0.7, 0.65, 1, 1], [0.6, 0.76, 1, 1], [0.48, 0.84, 1, 1]]
const hidden: Partial<Record<string, Box[]>> = { '1/3': PONYTAIL, '2/1': CAP, '2/2': CAP }
const SWEATER = 0x22304d
const PIN = { below: 0.24, gap: 0.03 }
const REACH = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6)

export class Wearer extends Character {
  private readonly owned: { dispose(): void }[]
  private readonly casters: THREE.Object3D[] = []
  private isCasting = true
  private readonly back = new THREE.Group()

  constructor(assets: Cast, chosen: Look) {
    super(assets, `student${chosen.figure + 1}` as 'student1')
    const look = wornLook(chosen)
    this.root.updateMatrixWorld(true)
    this.bound()
    this.owned = [...repaintFigure(this.root, this.materials, look), ...this.materials]
    const boxes = hidden[`${look.figure}/${look.headwear}`]
    if (boxes) this.hide(boxes)
    const { torso, skull } = builds[look.figure]
    this.back.position.set(0, torso.shoulder - PIN.below, torso.back - PIN.gap - (look.bag ? BACKPACK_DEPTH : 0))
    this.root.add(this.back)
    this.back.updateMatrixWorld()
    this.bone('Spine2').attach(this.back)
    this.wearHeadwear(look, skull)
    for (const { geometry, material } of createGlasses(look.glasses, skull)) this.fasten('Head', geometry, material, true, false)
    const beard = createBeard(look.beard, skull)
    if (beard) this.fasten('Head', beard, new THREE.MeshStandardMaterial({ color: clothColor('hair', look), roughness: 1 }), true, false)
    if (getCostume(look).hasSweater) this.fasten('Spine2', createSweater(torso), new THREE.MeshStandardMaterial({ color: SWEATER, roughness: 1 }), false)
    if (look.bag) this.fasten('Spine2', createBackpack(torso), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }), false)
    this.root.traverse((part) => part.castShadow && this.casters.push(part))
  }

  private wearHeadwear(look: Look, skull: Skull) {
    const cloth = (part: 'jacket' | 'trousers') => new THREE.MeshStandardMaterial({ color: clothColor(part, look), roughness: 0.95, side: THREE.DoubleSide })
    const { headwear } = look
    if (headwear === 1 || headwear === 4) this.fasten('Head', createBeanie(skull), cloth('trousers'), true)
    if (headwear === 4) this.fasten('Head', createPompom(skull), cloth('jacket'), true)
    if (headwear === 2) this.fasten('Head', mergeInPlace(createCap(skull)), cloth('trousers'), true)
    if (headwear === 3) this.fasten('Head', createHood(skull), cloth('jacket'), true)
    if (headwear === 5) this.fasten('Head', createHeadband(skull), cloth('jacket'), true, false)
    if (headwear === 6) for (const { geometry, material } of createGoggles(skull)) this.fasten('Head', geometry, material, true, false)
  }

  castShadows(isCasting: boolean) {
    if (this.isCasting === isCasting) return
    this.isCasting = isCasting
    for (const part of this.casters) part.castShadow = isCasting
  }

  private bound() {
    this.root.traverse((object) => {
      if (!(object instanceof THREE.SkinnedMesh)) return
      object.boundingSphere = REACH.clone().applyMatrix4(object.matrixWorld.clone().invert())
      object.frustumCulled = true
    })
  }

  dispose() {
    for (const part of this.owned) part.dispose()
  }

  private hide(boxes: Box[]) {
    this.root.traverse((object) => {
      if (object instanceof THREE.SkinnedMesh && (object.material as THREE.Material).name === 'head') object.geometry = withoutParts(object.geometry, boxes)
    })
  }

  pinOnBack(sheet: THREE.Object3D) {
    this.back.add(sheet)
  }

  private fasten(boneName: string, geometry: THREE.BufferGeometry, material: THREE.Material, isFromBone: boolean, castShadow = true) {
    const bone = this.bone(boneName)
    const mesh = new THREE.Mesh(geometry, material)
    if (isFromBone) mesh.position.copy(this.root.worldToLocal(bone.getWorldPosition(new THREE.Vector3())))
    Object.assign(mesh, { castShadow, receiveShadow: true })
    this.root.add(mesh)
    mesh.updateMatrixWorld()
    bone.attach(mesh)
    this.owned.push(geometry, material)
  }
}
