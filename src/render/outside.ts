import * as THREE from 'three'
import { roomAt } from '../../shared/building.ts'
import type { Materials } from './materials.ts'
import type { Part } from './models.ts'

const FLAKES = 2600
const PATCH = new THREE.Vector3(56, 16, 26)

function glow(inner: string, outer: string) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, inner)
  gradient.addColorStop(0.35, outer)
  gradient.addColorStop(1, 'rgba(0,0,0,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function snowfall(centerZ: number) {
  const seeds = new Float32Array(FLAKES * 3)
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3))
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 }, near: { value: 0 }, extent: { value: PATCH }, middle: { value: centerZ } },
    vertexShader: `
      uniform float time; uniform float near; uniform vec3 extent; uniform float middle;
      varying float shine;
      void main() {
        vec3 place = position * extent;
        place.y = mod(place.y - time * (0.7 + position.x * 0.5), extent.y);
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
      void main() {
        float round = smoothstep(0.5, 0.1, length(gl_PointCoord - 0.5));
        gl_FragColor = vec4(vec3(0.42, 0.45, 0.52) * shine, round * 0.6);
      }`,
  })
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  return { points, uniforms: material.uniforms }
}

const isOpen = (x: number, z: number) => ![-2.5, 0, 2.5].some((east) => [-2.5, 0, 2.5].some((south) => roomAt(0, x + east, z + south) || roomAt(1, x + east, z + south)))

export function buildOutside(materials: Materials, tree: Part[]) {
  const root = new THREE.Group()
  const ground = new THREE.PlaneGeometry(320, 180)
  const uv = ground.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 80, uv.getY(i) * 45)
  const snow = new THREE.Mesh(ground, materials.snow)
  snow.rotation.x = -Math.PI / 2
  snow.position.set(50, -0.06, 4)
  snow.receiveShadow = true
  root.add(snow)

  let state = 11
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  const places: THREE.Matrix4[] = []
  for (let i = 0; i < 70; i++) {
    const south = i % 3 !== 0
    const position = new THREE.Vector3(-35 + random() * 175, -0.1, south ? 25 + random() * 22 : -18 - random() * 20)
    const size = 0.8 + random() * 0.9
    if (!isOpen(position.x, position.z)) continue
    places.push(new THREE.Matrix4().compose(position, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), random() * 6), new THREE.Vector3(size, size * (0.9 + random() * 0.4), size)))
  }
  for (const part of tree) {
    const mesh = new THREE.InstancedMesh(part.geometry, part.material, places.length)
    places.forEach((place, index) => mesh.setMatrixAt(index, place.clone().multiply(part.matrix)))
    mesh.computeBoundingSphere()
    root.add(mesh)
  }

  const posts = [-20, 6, 32, 58, 84, 110].map((x) => new THREE.Vector3(x, 0, 22.4)).concat(new THREE.Vector3(80, 0, -7), new THREE.Vector3(97, 0, -16)).filter(({ x, z }) => isOpen(x, z))
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.07, 4.4, 8), materials.frame, posts.length)
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3, 1.3) }), posts.length)
  const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(13, 13), new THREE.MeshBasicMaterial({ map: glow('rgb(255,190,110)', 'rgb(70,42,16)'), blending: THREE.AdditiveBlending, transparent: true, opacity: 0.5, depthWrite: false }), posts.length)
  const flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2)
  const one = new THREE.Vector3(1, 1, 1)
  posts.forEach((post, index) => {
    pole.setMatrixAt(index, new THREE.Matrix4().makeTranslation(post.x, 2.2, post.z))
    head.setMatrixAt(index, new THREE.Matrix4().makeTranslation(post.x, 4.45, post.z))
    pool.setMatrixAt(index, new THREE.Matrix4().compose(new THREE.Vector3(post.x, -0.04, post.z), flat, one))
  })
  for (const mesh of [pole, head, pool]) mesh.computeBoundingSphere()
  root.add(pole, head, pool)

  const falls = [snowfall(33), snowfall(-26)]
  for (const { points } of falls) root.add(points)

  const update = (time: number, x: number) => {
    for (const { uniforms } of falls) {
      uniforms.time.value = time
      uniforms.near.value = x
    }
  }
  return { root, update }
}
