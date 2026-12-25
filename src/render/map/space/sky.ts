import * as THREE from 'three'
import { HUB_CENTER, output, spaceNoise, starlight, suns, time } from './glsl.ts'

const SKY_RADIUS = 200
const CORONA = 5

export function createSky() {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(SKY_RADIUS, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: `
      varying vec3 ray;
      void main() {
        ray = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      varying vec3 ray;
      ${spaceNoise}
      ${starlight}
      void main() {
        gl_FragColor = vec4(skyColor(normalize(ray)), 1.0);
        ${output}
      }`,
  }))
  sky.renderOrder = -1
  return sky
}

export function createSuns() {
  const root = new THREE.Group()
  const quad = new THREE.PlaneGeometry(2, 2)
  for (const { offset, radius, color } of suns) {
    const sun = new THREE.Mesh(quad, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { tint: { value: color }, time },
      vertexShader: `
        varying vec2 place;
        void main() {
          place = position.xy * ${CORONA.toFixed(1)};
          vec4 center = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          center.xy += place * ${radius.toFixed(1)};
          gl_Position = projectionMatrix * center;
        }`,
      fragmentShader: `
        uniform vec3 tint;
        uniform float time;
        varying vec2 place;
        ${spaceNoise}
        void main() {
          float away = length(place);
          float depth = sqrt(max(0.0, 1.0 - away * away));
          float cells = layered(vec3(place * 7.0, depth * 7.0 + time * 0.05), 4, 0.0);
          vec3 disc = tint * mix(0.9, 2.6, depth) * (0.65 + cells * 0.75);
          float rays = grain(vec3(normalize(place) * 5.0, time * 0.08));
          vec3 corona = tint * (0.4 * exp(-(away - 1.0) * 2.4) * (0.7 + rays * 0.6) + 0.07 * exp(-(away - 1.0) * 0.8)) * smoothstep(${CORONA.toFixed(1)}, 2.0, away);
          gl_FragColor = vec4(mix(disc, corona, smoothstep(0.985, 1.005, away)), 1.0);
          ${output}
        }`,
    }))
    sun.position.copy(HUB_CENTER).add(offset)
    sun.frustumCulled = false
    root.add(sun)
  }
  return root
}
