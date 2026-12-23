import * as THREE from 'three'
import { groundHeight, LAMP_HEIGHT, site } from './site.ts'

const HALO_SIZE = 5

export function createHalos() {
  const geometry = new THREE.BufferGeometry().setFromPoints(site.lamps.map(([x, z]) => new THREE.Vector3(x, groundHeight(z) + LAMP_HEIGHT, z)))
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { viewport: { value: new THREE.Vector4() } },
    vertexShader: `
      uniform vec4 viewport;
      varying float shine;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(projectionMatrix[1][1] * ${HALO_SIZE}.0 / gl_Position.w * viewport.w * 0.5, 3.0, 256.0);
        shine = exp(view.z * 0.009);
      }`,
    fragmentShader: `
      varying float shine;
      void main() {
        float spread = length(gl_PointCoord - 0.5) * 2.0;
        float halo = pow(max(0.0, 1.0 - spread), 3.0) * 0.4 + smoothstep(0.12, 0.0, spread) * 0.8;
        gl_FragColor = vec4(vec3(1.0, 0.6, 0.27) * halo * shine, 1.0);
      }`,
  })
  const halos = new THREE.Points(geometry, material)
  halos.onBeforeRender = (renderer) => renderer.getCurrentViewport(material.uniforms.viewport.value)
  return halos
}
