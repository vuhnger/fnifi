import * as THREE from 'three'

export type QualityName = 'potato' | 'low' | 'medium' | 'high'
export type QualityChoice = QualityName | 'auto'
export type Quality = {
  lamps: number
  shadows: boolean
  clutter: number
  view: number
  ratio: number
  megapixels: number
  occlusion: boolean
  torch: number
  effects: boolean
  fog: number
  fill: number
}

export const qualities: Record<QualityName, Quality> = {
  potato: { lamps: 2, shadows: false, clutter: 12, view: 34, ratio: 0.6, megapixels: 0.6, occlusion: false, torch: 0, effects: false, fog: 0.04, fill: 0.3 },
  low: { lamps: 3, shadows: false, clutter: 18, view: 46, ratio: 0.8, megapixels: 1.2, occlusion: false, torch: 512, effects: true, fog: 0.034, fill: 0 },
  medium: { lamps: 4, shadows: true, clutter: 28, view: 60, ratio: 0.85, megapixels: 2.1, occlusion: true, torch: 1024, effects: true, fog: 0.022, fill: 0 },
  high: { lamps: 5, shadows: true, clutter: 44, view: 60, ratio: 1.5, megapixels: 3.7, occlusion: true, torch: 2048, effects: true, fog: 0.022, fill: 0 },
}

export const qualityNames = Object.keys(qualities) as QualityName[]
export const lowerQuality = (name: QualityName) => qualityNames[qualityNames.indexOf(name) - 1]
export const isQuality = (value: string | null): value is QualityName => value !== null && Object.hasOwn(qualities, value)

const SOFTWARE = /swiftshader|llvmpipe|softpipe|basic render|software/i

export type Machine = { renderer: string; cores: number; memory: number }

const isSoftware = (renderer: string) => !renderer || SOFTWARE.test(renderer)

export function gradeMachine({ renderer, cores, memory }: Machine): QualityName {
  if (isSoftware(renderer)) return 'potato'
  if (/(hd|uhd) graphics|gma|mali-[4gt]|adreno.*[3-5]\d\d|powervr/i.test(renderer) || cores <= 2 || memory <= 2) return /uhd/i.test(renderer) && cores > 4 ? 'low' : 'potato'
  if (/iris|vega|radeon.*graphics|intel/i.test(renderer) || cores <= 4 || memory <= 4) return 'low'
  if (/rtx|rx [5-9]\d{3}/i.test(renderer)) return 'high'
  return 'medium'
}

function readRenderer() {
  const context = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' })
  const info = context?.getExtension('WEBGL_debug_renderer_info')
  const renderer = context ? String(context.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : context.RENDERER)) : ''
  context?.getExtension('WEBGL_lose_context')?.loseContext()
  return renderer
}

let renderer: string | null = null
const getRenderer = () => (renderer ??= readRenderer())

export const nameCard = (renderer: string) => (isSoftware(renderer) ? null : renderer.replace(/^ANGLE \([^,]*, (?:ANGLE Metal Renderer: )?(.*?)(?: \(0x| Direct3D| OpenGL|, |\)$).*$/, '$1'))
export const detectCard = () => nameCard(getRenderer())

export const chooseQuality = (choice: QualityChoice): QualityName =>
  choice !== 'auto' ? choice : gradeMachine({
    renderer: getRenderer(),
    cores: navigator.hardwareConcurrency || 4,
    memory: (navigator as { deviceMemory?: number }).deviceMemory ?? 8,
  })

const TARGET = 1 / 60
const SLOW = 1.25
const FAST = 1.07
const SLOWEST_CAP = 1 / 30
const FLOOR = 0.5
const SHARP_FLOOR = 0.75
const SETTLING_SECONDS = 2

export async function measureFrameCap(count = 20): Promise<number> {
  const nextFrame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))
  let last = await nextFrame()
  let shortest = Infinity
  for (let i = 0; i < count; i++) {
    const now = await nextFrame()
    shortest = Math.min(shortest, now - last)
    last = now
  }
  return shortest / 1000
}

export class Pacer {
  scale = 1
  exhausted = false
  private readonly target: number
  private average: number
  private slow = 0
  private fast = 0
  private patience = 6
  private settling = SETTLING_SECONDS
  private readonly isPicked: boolean

  constructor(frameCap = TARGET, isPicked = false) {
    this.isPicked = isPicked
    this.target = THREE.MathUtils.clamp(frameCap, TARGET, SLOWEST_CAP)
    this.average = this.target
  }

  frame(seconds: number): boolean {
    if (seconds > 0.5 || (this.settling -= seconds) > 0) return false
    this.average += (seconds - this.average) * 0.06
    this.slow = this.average > this.target * SLOW ? this.slow + seconds : 0
    this.fast = this.average < this.target * FAST ? this.fast + seconds : 0
    if (this.slow > 1.5) {
      this.slow = 0
      this.patience = Math.min(60, this.patience * 2)
      const floor = this.isPicked ? SHARP_FLOOR : FLOOR
      if (this.scale <= floor) {
        this.exhausted = true
        return false
      }
      this.scale = Math.max(floor, this.scale * THREE.MathUtils.clamp(Math.sqrt(this.target / this.average), 0.7, 0.9))
      this.average = this.target
      return true
    }
    if (this.fast > this.patience && this.scale < 1) {
      this.fast = 0
      this.scale = Math.min(1, this.scale * 1.1)
      return true
    }
    return false
  }
}

export const pixelRatioFor = ({ ratio, megapixels }: Quality, width: number, height: number, screenRatio: number) =>
  Math.min(screenRatio, ratio, Math.sqrt((megapixels * 1e6) / (width * height)))

export type Build = Pick<Quality, 'lamps' | 'shadows' | 'effects'> & { torch: boolean }

export const buildOf = ({ lamps, shadows, effects, torch }: Quality): Build => ({ lamps, shadows, effects, torch: torch > 0 })
export const sameBuild = (a: Build, b: Build) => a.lamps === b.lamps && a.shadows === b.shadows && a.effects === b.effects && a.torch === b.torch

const simplify = ({ map, color, emissive, emissiveMap, emissiveIntensity, transparent, opacity, side, alphaTest, alphaMap, depthWrite, vertexColors, metalness }: THREE.MeshStandardMaterial) => {
  const plain = new THREE.MeshLambertMaterial({ map, color, emissive, emissiveMap, emissiveIntensity, transparent, opacity, side: transparent ? THREE.DoubleSide : side, forceSinglePass: true, alphaTest, alphaMap, depthWrite, vertexColors })
  plain.emissive = emissive
  if (metalness > 0.6) plain.color.multiplyScalar(0.7)
  return plain
}

const CLEAN = new THREE.Color(1, 1, 1)
const DECAYED = new THREE.Color(0.62, 0.42, 0.36)

export class Finish {
  private readonly root: THREE.Object3D
  private readonly plain = new Map<THREE.Material, THREE.Material>()
  private readonly rich = new Map<THREE.Material, THREE.Material>()
  private flat = false
  private stained = 0

  constructor(root: THREE.Object3D) {
    this.root = root
  }

  set(flat: boolean) {
    if (flat === this.flat) return
    this.flat = flat
    const swap = (material: THREE.Material) => (flat ? this.flatten(material) : (this.rich.get(material) ?? material))
    this.root.traverse((object) => {
      if (object instanceof THREE.Mesh) object.material = Array.isArray(object.material) ? object.material.map(swap) : swap(object.material)
    })
    this.stain(this.stained)
  }

  stain(share: number) {
    this.stained = share
    for (const [rich, plain] of this.plain) {
      if (rich.customProgramCacheKey().startsWith('weather')) (plain as THREE.MeshLambertMaterial).color.copy((rich as THREE.MeshStandardMaterial).color).multiply(DECAYED.clone().lerp(CLEAN, 1 - Math.min(1, share)))
    }
  }

  private flatten(material: THREE.Material) {
    if (!(material instanceof THREE.MeshStandardMaterial)) return material
    let plain = this.plain.get(material)
    if (!plain) {
      plain = simplify(material)
      this.plain.set(material, plain)
      this.rich.set(plain, material)
    }
    return plain
  }
}
