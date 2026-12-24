import * as THREE from 'three'

export function createHalos(points: THREE.Vector3[], size: number, color: THREE.Color) {
  const geometry = new THREE.BufferGeometry().setFromPoints(points)
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { viewport: { value: new THREE.Vector4() }, size: { value: size }, color: { value: color } },
    vertexShader: `
      uniform vec4 viewport;
      uniform float size;
      varying float shine;
      void main() {
        vec4 view = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(projectionMatrix[1][1] * size / gl_Position.w * viewport.w * 0.5, 3.0, 256.0);
        shine = exp(view.z * 0.009);
      }`,
    fragmentShader: `
      uniform vec3 color;
      varying float shine;
      void main() {
        float spread = length(gl_PointCoord - 0.5) * 2.0;
        float halo = pow(max(0.0, 1.0 - spread), 3.0) * 0.4 + smoothstep(0.12, 0.0, spread) * 0.8;
        gl_FragColor = vec4(color * halo * shine, 1.0);
      }`,
  })
  const halos = new THREE.Points(geometry, material)
  halos.onBeforeRender = (renderer) => renderer.getCurrentViewport(material.uniforms.viewport.value)
  return halos
}
