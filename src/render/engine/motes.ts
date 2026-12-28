import * as THREE from 'three'
import { float } from './noise.ts'
import { createParticles } from './geometry.ts'

type MoteLook = { count: number; color: readonly [r: number, g: number, b: number]; fall: number; drift: number; size: number; reach: number; ambient: number }

export function createMotes({ count, color, fall, drift, size, reach, ambient }: MoteLook) {
  const uniforms = { time: { value: 0 }, eye: { value: new THREE.Vector3() }, beam: { value: 0 } }
  const box = float(reach * 2)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms,
    vertexShader: `
      uniform float time; uniform vec3 eye; uniform float beam;
      varying float shine;
      void main() {
        vec3 place = position * ${box} + vec3(sin(time * 0.13 + position.y * 30.0), -time * ${float(fall)}, cos(time * 0.11 + position.x * 30.0)) * vec3(${float(drift)}, 1.0, ${float(drift)});
        place = eye - ${float(reach)} + mod(place - eye, ${box});
        vec4 view = viewMatrix * vec4(place, 1.0);
        float cone = smoothstep(0.86, 0.98, dot(normalize(view.xyz), vec3(0.0, 0.0, -1.0)));
        shine = (beam * cone + ${float(ambient)}) * smoothstep(0.35, 0.9, -view.z) * smoothstep(${float(reach * 1.2)}, ${float(reach * 0.5)}, -view.z);
        gl_PointSize = clamp(${float(size)} * (0.6 + fract(position.x * 91.7) * 0.8) / -view.z, 1.0, ${float(size)});
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying float shine;
      void main() { gl_FragColor = vec4(vec3(${color.map(float).join()}) * shine * smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * 0.5, 1.0); }`,
  })
  const points = createParticles(count, material)
  return {
    points,
    update(seconds: number, eye: THREE.Vector3, beam: number) {
      uniforms.time.value = seconds
      uniforms.eye.value.copy(eye)
      uniforms.beam.value = beam
    },
  }
}
