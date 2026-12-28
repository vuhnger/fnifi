import * as THREE from 'three'
import type { Shading } from './quality.ts'

export const ambience = { value: 0 }

const SKY = 'mix(vec3(0.0139, 0.0078, 0.0043), vec3(0.1103, 0.1079, 0.1031), 0.5 + 0.5 * dot(normal, viewMatrix[1].xyz))'
const REFLECTANCE = new THREE.Color(0.04, 0.04, 0.04)
const METAL_SHADE = 0.55
const SMOOTHEST = 0.25
const MAPPED_ROUGHNESS = 0.7
const CLEAN = new THREE.Color(1, 1, 1)
const DECAYED = new THREE.Color(0.62, 0.42, 0.36)

const isWeathered = (material: THREE.Material) => material.customProgramCacheKey() === 'weather'

const pickSurface = ({ map, lightMap, lightMapIntensity, color, emissive, emissiveMap, emissiveIntensity, transparent, opacity, alphaTest, alphaMap, depthWrite, vertexColors }: THREE.MeshStandardMaterial) =>
  ({ map, lightMap, lightMapIntensity, color, emissive, emissiveMap, emissiveIntensity, transparent, opacity, alphaTest, alphaMap, depthWrite, vertexColors })

function flatten(rich: THREE.MeshStandardMaterial) {
  const flat = new THREE.MeshLambertMaterial({ ...pickSurface(rich), side: rich.transparent ? THREE.DoubleSide : rich.side, forceSinglePass: true })
  if (rich.metalness > 0.6) flat.color.multiplyScalar(0.7)
  return flat
}

function soften(rich: THREE.MeshStandardMaterial) {
  const { color, normalMap, normalScale, side, forceSinglePass } = rich
  const metalness = rich.metalnessMap ? 0 : rich.metalness
  const roughness = Math.max(SMOOTHEST, rich.roughnessMap ? rich.roughness * MAPPED_ROUGHNESS : rich.roughness)
  const soft = new THREE.MeshPhongMaterial({ ...pickSurface(rich), normalMap, normalScale, side, forceSinglePass, specular: REFLECTANCE.clone().lerp(color, metalness), shininess: 2 / roughness ** 4 - 2 })
  soft.color.multiplyScalar(1 - METAL_SHADE * metalness)
  soft.onBeforeCompile = (shader, renderer) => {
    if (isWeathered(rich)) rich.onBeforeCompile(shader, renderer)
    shader.uniforms.ambience = ambience
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float ambience;')
      .replace('#include <lights_fragment_maps>', `vec3 sky = ${SKY} * ambience;\nirradiance += sky * PI;\nreflectedLight.indirectSpecular += sky * specular;\n#include <lights_fragment_maps>`)
  }
  soft.customProgramCacheKey = () => `soft ${isWeathered(rich)}`
  return soft
}

const simplify = { soft: soften, flat: flatten }

export class Finish {
  private readonly root: THREE.Object3D
  private readonly simple = { soft: new Map<THREE.Material, THREE.Material>(), flat: new Map<THREE.Material, THREE.Material>() }
  private readonly rich = new Map<THREE.Material, THREE.Material>()
  private look: Shading = 'rich'
  private stained = 0

  constructor(root: THREE.Object3D) {
    this.root = root
  }

  set(look: Shading) {
    if (look === this.look) return
    this.look = look
    this.dress()
  }

  dress() {
    const swap = (worn: THREE.Material) => this.simplified(this.rich.get(worn) ?? worn)
    this.root.traverse((object) => {
      if (object instanceof THREE.Mesh) object.material = Array.isArray(object.material) ? object.material.map(swap) : swap(object.material)
    })
    this.stain(this.stained)
  }

  stain(share: number) {
    this.stained = share
    for (const [rich, flat] of this.simple.flat) {
      if (isWeathered(rich)) (flat as THREE.MeshLambertMaterial).color.copy((rich as THREE.MeshStandardMaterial).color).multiply(DECAYED.clone().lerp(CLEAN, 1 - Math.min(1, share)))
    }
  }

  private simplified(rich: THREE.Material) {
    if (this.look === 'rich' || !(rich instanceof THREE.MeshStandardMaterial)) return rich
    const known = this.simple[this.look]
    let simple = known.get(rich)
    if (!simple) {
      simple = simplify[this.look](rich)
      simple.name = rich.name
      ;(simple as THREE.MeshLambertMaterial).emissive = rich.emissive
      known.set(rich, simple)
      this.rich.set(simple, rich)
    }
    return simple
  }
}
