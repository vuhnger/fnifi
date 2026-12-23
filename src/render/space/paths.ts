import * as THREE from 'three'
import { BRIDGE_HALF_WIDTH, CAP_RADIUS, HUB, bridges } from '../../../shared/universe.ts'
import { createGeometry } from '../geometry.ts'
import { HUB_CENTER, noise, output, time } from './glsl.ts'

const EDGE_OVERLAP = 0.35

function stripBetween({ from, to }: (typeof bridges)[number]) {
  const length = Math.hypot(to.x - from.x, to.z - from.z)
  const [dx, dz] = [(to.x - from.x) / length, (to.z - from.z) / length]
  const [start, end] = [from === HUB ? HUB.radius - 0.05 : CAP_RADIUS - EDGE_OVERLAP, length - CAP_RADIUS + EDGE_OVERLAP]
  const corner = (along: number, side: number) => [from.x + dx * along - dz * side * BRIDGE_HALF_WIDTH, HUB_CENTER.y - 0.01, from.z + dz * along + dx * side * BRIDGE_HALF_WIDTH]
  return {
    positions: [...corner(start, -1), ...corner(start, 1), ...corner(end, -1), ...corner(end, 1)],
    uvs: [-1, 0, 1, 0, -1, end - start, 1, end - start],
  }
}

export function createPaths() {
  const strips = bridges.map(stripBetween)
  const geometry = createGeometry({
    positions: strips.flatMap(({ positions }) => positions),
    normals: strips.flatMap(() => [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
    uvs: strips.flatMap(({ uvs }) => uvs),
    indices: strips.flatMap((_, index) => [0, 1, 2, 2, 1, 3].map((corner) => corner + index * 4)),
  })
  const createMaterial = (isHub: boolean) => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time, isHub: { value: isHub } },
    vertexShader: `
      varying vec2 spot;
      void main() {
        spot = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float time;
      uniform bool isHub;
      varying vec2 spot;
      ${noise}
      vec4 stripColor() {
        float side = abs(spot.x);
        float rim = smoothstep(0.9, 0.97, side);
        float seam = smoothstep(0.04, 0.0, abs(fract(spot.y) - 0.5) - 0.46);
        float pulse = pow(0.5 + 0.5 * sin(spot.y * 0.7 - time * 2.4), 12.0);
        float shimmer = grain(vec3(spot * vec2(3.0, 1.4), time * 0.3));
        vec3 color = vec3(0.05, 0.16, 0.24) * (0.25 + shimmer * 0.5 + (1.0 - seam) * 0.5) + vec3(0.35, 0.9, 1.1) * (rim * (0.8 + pulse * 1.6) + pulse * 0.12);
        return vec4(color, 0.4 + rim * 0.5);
      }
      vec4 discColor() {
        vec2 place = (spot - 0.5) * ${(HUB.radius * 2).toFixed(1)};
        float away = length(place);
        float rim = smoothstep(${(HUB.radius - 0.16).toFixed(2)}, ${(HUB.radius - 0.08).toFixed(2)}, away);
        float rings = smoothstep(0.035, 0.0, abs(fract(away) - 0.5));
        float spokes = smoothstep(0.03, 0.0, abs(fract(atan(place.y, place.x) * ${(12 / Math.PI).toFixed(4)}) - 0.5) * away * 0.26);
        vec3 color = vec3(0.02, 0.07, 0.11) + vec3(0.3, 0.8, 1.0) * (rings * 0.16 + spokes * 0.16 + rim * 1.2);
        return vec4(color, 0.62 + rim * 0.38);
      }
      void main() {
        gl_FragColor = isHub ? discColor() : stripColor();
        ${output}
      }`,
  })
  const path = new THREE.Mesh(geometry, createMaterial(false))
  const hub = new THREE.Mesh(new THREE.CircleGeometry(HUB.radius, 72), createMaterial(true))
  hub.rotation.x = -Math.PI / 2
  hub.position.copy(HUB_CENTER)
  const root = new THREE.Group()
  root.add(path, hub)
  return root
}
