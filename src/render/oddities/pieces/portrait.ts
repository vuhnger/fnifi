import * as THREE from 'three'
import type { Assets } from '../../engine/assets.ts'
import { noise } from '../../engine/noise.ts'
import { Pantemannen } from '../../monster/pantemannen.ts'
import { UP } from '../../engine/geometry.ts'
import { displaceShader } from '../../engine/displacement.ts'

const SIZE = 256

export class Portrait {
  readonly mesh: THREE.Mesh
  private readonly target = new THREE.WebGLRenderTarget(SIZE, Math.round(SIZE / 1.6))
  private readonly uniforms

  constructor(width: number, height: number) {
    this.uniforms = { face: { value: this.target.texture }, power: { value: 0 }, time: { value: 0 }, near: { value: 0 }, look: { value: 0 } }
    const material = displaceShader(new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        varying vec2 place;
        void main() {
          place = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D face;
        uniform float power, time, near, look;
        varying vec2 place;
        ${noise}
        void main() {
          float beat = floor(time * 11.0);
          float row = floor(place.y * 100.0);
          float torn = step(0.965, hash13(vec3(floor(place.y * 14.0), beat, 2.0)));
          vec2 at = (place - 0.5) * mix(1.0, 0.72, near) + 0.5;
          at.x += torn * (hash13(vec3(beat, 5.0, 1.0)) - 0.5) * 0.22 + (hash13(vec3(row, beat, 9.0)) - 0.5) * 0.006 - look * 0.05;
          vec3 seen = texture2D(face, at).rgb;
          float grey = pow(dot(seen, vec3(0.36, 0.52, 0.12)), 0.62) * 1.25;
          float grain = hash13(vec3(floor(place * vec2(200.0, 125.0)), floor(time * 24.0))) - 0.5;
          float lines = 0.72 + 0.28 * step(0.5, fract(place.y * 62.0));
          float corner = smoothstep(0.78, 0.3, length((place - 0.5) * vec2(1.0, 0.95)));
          float lit = max(0.0, grey + grain * (0.09 + grey * 0.12) + 0.02) * lines * corner;
          gl_FragColor = vec4(lit * vec3(0.78, 0.9, 0.84) * power, 1.0);
        }`,
    }))
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material)
    this.mesh.visible = false
  }

  take(renderer: THREE.WebGLRenderer, assets: Assets) {
    const scene = new THREE.Scene()
    const sitter = new Pantemannen(assets, 'grin')
    const camera = new THREE.PerspectiveCamera(17, 1.6, 0.05, 5)
    const lamp = new THREE.PointLight(0xffffff, 0.32, 6, 2)
    scene.add(sitter.root, lamp)
    sitter.play('idle', 0)
    sitter.update(0.4)
    const head = sitter.headPosition(new THREE.Vector3())
    camera.position.set(head.x + 0.05, head.y - 0.16, head.z + 1.05)
    sitter.watch(camera.position)
    sitter.glint(1)
    sitter.update(0.05)
    sitter.headPosition(head)
    const crown = new THREE.Vector3(1, 0, 0).transformDirection(sitter.bone('Head').matrixWorld)
    camera.up.copy(crown).lerp(UP, 0.3).normalize()
    camera.lookAt(head.addScaledVector(crown, 0.075))
    lamp.position.set(head.x + 0.12, head.y - 0.42, head.z + 0.72)
    const before = renderer.getRenderTarget()
    renderer.setRenderTarget(this.target)
    renderer.clear()
    renderer.render(scene, camera)
    renderer.setRenderTarget(before)
    for (const material of sitter.materials) material.dispose()
  }

  shine(power: number, time: number, near: number, look: number) {
    this.mesh.visible = power > 0
    this.uniforms.power.value = power
    this.uniforms.time.value = time % 1000
    this.uniforms.near.value = near
    this.uniforms.look.value = look
  }
}
