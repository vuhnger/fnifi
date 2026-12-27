import * as THREE from 'three'
import { noise } from '../../engine/noise.ts'

type Coat = { color: THREE.Color; length: number }
export type CoatAt = (spot: THREE.Vector3, normal: THREE.Vector3) => Coat

const SHELLS = { near: 12, far: 3 }

const vertex = `
#ifdef IS_SHELL
  vShell = (float(gl_InstanceID) + 1.0) / shells;
#else
  vShell = 0.0;
#endif
vRoot = position;
transformed += (normal * mix(1.0, 0.3, wet) + vec3(0.0, -0.55, -0.12) * vShell) * furLength * vShell;
`

const strands = `
float grain = mix(620.0, 260.0, wet);
vec3 place = mat3(0.8, 0.36, -0.48, -0.6, 0.48, -0.64, 0.0, 0.8, 0.6) * (vRoot * vec3(1.0, mix(0.7, 0.2, wet), 1.0)) * grain;
float tall = hash13(floor(place) + 71.0);
#ifdef IS_SHELL
  if (tall < vShell * 0.92 || length(fract(place) - 0.5) > mix(0.8, 0.22, vShell)) discard;
#endif
diffuseColor.rgb *= mix(0.4, 1.15, vShell) * mix(0.72, 1.2, tall) * mix(1.0, 0.3, wet);
`

export function dress(geometry: THREE.BufferGeometry, coatAt: CoatAt) {
  const { position, normal } = geometry.attributes
  const colors = new Float32Array(position.count * 3)
  const lengths = new Float32Array(position.count)
  const [spot, facing] = [new THREE.Vector3(), new THREE.Vector3()]
  for (let i = 0; i < position.count; i++) {
    const { color, length } = coatAt(spot.fromBufferAttribute(position, i), facing.fromBufferAttribute(normal, i))
    color.toArray(colors, i * 3)
    lengths[i] = length
  }
  return geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3)).setAttribute('furLength', new THREE.BufferAttribute(lengths, 1))
}

export class Fur {
  private readonly uniforms = { wet: { value: 0 }, shells: { value: SHELLS.near } }
  private readonly skin = this.createMaterial(false)
  private readonly hair = this.createMaterial(true)
  private readonly shells: THREE.InstancedMesh[] = []

  set wetness(wet: number) {
    this.uniforms.wet.value = wet
    this.skin.roughness = this.hair.roughness = 0.95 - wet * 0.55
  }

  set isNear(isNear: boolean) {
    this.uniforms.shells.value = isNear ? SHELLS.near : SHELLS.far
    for (const shell of this.shells) shell.count = this.uniforms.shells.value
  }

  cover(geometry: THREE.BufferGeometry) {
    const skin = new THREE.Mesh(geometry, this.skin)
    skin.castShadow = true
    const shell = new THREE.InstancedMesh(geometry, this.hair, SHELLS.near)
    this.shells.push(shell)
    skin.add(shell)
    return skin
  }

  private createMaterial(isShell: boolean) {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
    if (isShell) material.defines = { ...material.defines, IS_SHELL: '' }
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float furLength;\nuniform float wet;\nuniform float shells;\nvarying vec3 vRoot;\nvarying float vShell;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`)
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float wet;\nvarying vec3 vRoot;\nvarying float vShell;\n${noise}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${strands}`)
    }
    material.customProgramCacheKey = () => `fur ${isShell}`
    return material
  }
}
