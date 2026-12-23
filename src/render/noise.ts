import * as THREE from 'three'

const LAYERED = `
float fbm(vec3 p) {
  return noise3(p) * 0.5 + noise3(p * 2.03) * 0.25 + noise3(p * 4.1) * 0.125 + noise3(p * 8.3) * 0.0625;
}
`

export const noise = `
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float noise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}
${LAYERED}`

const VOLUME_SIZE = 32

export const sampledNoise = `
uniform sampler3D noiseVolume;
float noise3(vec3 p) {
  vec3 f = fract(p);
  return texture(noiseVolume, (floor(p) + f * f * (3.0 - 2.0 * f) + 0.5) / ${VOLUME_SIZE.toFixed(1)}).r;
}
${LAYERED}`

export function createNoiseVolume() {
  const values = Uint8Array.from({ length: VOLUME_SIZE ** 3 }, () => Math.random() * 256)
  const volume = new THREE.Data3DTexture(values, VOLUME_SIZE, VOLUME_SIZE, VOLUME_SIZE)
  volume.format = THREE.RedFormat
  volume.minFilter = volume.magFilter = THREE.LinearFilter
  volume.wrapS = volume.wrapT = volume.wrapR = THREE.RepeatWrapping
  volume.needsUpdate = true
  return volume
}
