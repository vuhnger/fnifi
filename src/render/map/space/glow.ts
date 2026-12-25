import * as THREE from 'three'
import { HUB } from '../../../../shared/map/universe.ts'
import { output, spaceNoise, time } from './glsl.ts'

const shapes = ['strip', 'hub', 'beam'] as const
type Shape = (typeof shapes)[number]

export const createGlow = (shape: Shape, tint = new THREE.Color()) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { time, shape: { value: shapes.indexOf(shape) }, tint: { value: tint } },
  blending: shape === 'beam' ? THREE.AdditiveBlending : THREE.NormalBlending,
  vertexShader: `
    varying vec2 spot;
    varying float away;
    void main() {
      spot = uv;
      vec4 place = modelViewMatrix * vec4(position, 1.0);
      away = length(place.xz);
      gl_Position = projectionMatrix * place;
    }`,
  fragmentShader: `
    uniform float time;
    uniform int shape;
    uniform vec3 tint;
    varying vec2 spot;
    varying float away;
    ${spaceNoise}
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
      float radius = length(place);
      float rim = smoothstep(${(HUB.radius - 0.16).toFixed(2)}, ${(HUB.radius - 0.08).toFixed(2)}, radius);
      float rings = smoothstep(0.035, 0.0, abs(fract(radius) - 0.5));
      float spokes = smoothstep(0.03, 0.0, abs(fract(atan(place.y, place.x) * ${(12 / Math.PI).toFixed(4)}) - 0.5) * radius * 0.26);
      vec3 color = vec3(0.02, 0.07, 0.11) + vec3(0.3, 0.8, 1.0) * (rings * 0.16 + spokes * 0.16 + rim * 1.2);
      return vec4(color, 0.62 + rim * 0.38);
    }
    vec4 beamColor() {
      float glow = pow(1.0 - spot.y, 2.0) * smoothstep(0.0, 0.05, spot.y) * (0.6 + 0.5 * grain(vec3(spot.x * 12.0, spot.y * 30.0 - time * 1.5, 1.0)));
      return vec4(tint * glow * mix(0.05, 0.4, smoothstep(5.0, 26.0, away)), 1.0);
    }
    void main() {
      gl_FragColor = shape == 0 ? stripColor() : shape == 1 ? discColor() : beamColor();
      ${output}
    }`,
})
