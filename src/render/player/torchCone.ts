import * as THREE from 'three'
import { output } from '../map/space/glsl.ts'

const LENGTH = 6.5
const SPREAD = 0.4

const vertexShader = `
  varying vec3 place;
  varying vec3 facing;
  varying float along;
  void main() {
    along = position.z / ${LENGTH.toFixed(1)};
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    place = view.xyz;
    facing = normalMatrix * normal;
    gl_Position = projectionMatrix * view;
  }`

const fragmentShader = `
  varying vec3 place;
  varying vec3 facing;
  varying float along;
  void main() {
    float edge = abs(dot(normalize(facing), normalize(place)));
    float light = pow(edge, 1.6) * pow(1.0 - along, 2.2) * exp(place.z * 0.07) * smoothstep(0.3, 1.5, -place.z);
    gl_FragColor = vec4(vec3(0.042, 0.068, 0.054) * light, 1.0);
    ${output}
  }`

export function createTorchCone() {
  const geometry = new THREE.CylinderGeometry(LENGTH * SPREAD, 0.03, LENGTH, 64, 1, true).translate(0, LENGTH / 2, 0).rotateX(Math.PI / 2)
  const cone = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, blending: THREE.AdditiveBlending, vertexShader, fragmentShader }))
  cone.visible = false
  return cone
}
