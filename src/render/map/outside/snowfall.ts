import * as THREE from 'three'
import { createParticles } from '../../engine/geometry.ts'
import { decay } from '../../engine/materials.ts'

const FLAKES = 2600
const SLOWING = 1.7
const PATCH = new THREE.Vector3(56, 16, 26)

export const fallSpeed = (wrongness: number) => 1 - SLOWING * wrongness

export function createSnowfall(centerZ: number) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { decay, time: { value: 0 }, fallen: { value: 0 }, near: { value: 0 }, extent: { value: PATCH }, middle: { value: centerZ } },
    vertexShader: `
      uniform float time; uniform float fallen; uniform float near; uniform vec3 extent; uniform float middle;
      varying float shine;
      void main() {
        vec3 place = position * extent;
        place.y = mod(place.y - fallen * (0.7 + position.x * 0.5), extent.y);
        place.x += sin(time * 0.6 + position.z * 40.0) * 0.5 + time * 0.35;
        place.x = near - extent.x * 0.5 + mod(place.x - near, extent.x);
        place.z += middle - extent.z * 0.5;
        vec4 view = viewMatrix * vec4(place, 1.0);
        shine = 0.25 + 0.75 * smoothstep(16.0, 2.0, place.y);
        gl_PointSize = clamp(26.0 / -view.z, 1.0, 7.0);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying float shine;
      uniform float decay;
      void main() {
        float round = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(mix(vec3(0.42, 0.45, 0.52), vec3(0.3, 0.05, 0.035), smoothstep(0.75, 1.3, decay)) * shine, round * 0.6);
      }`,
  })
  return { points: createParticles(FLAKES, material), uniforms: material.uniforms }
}
