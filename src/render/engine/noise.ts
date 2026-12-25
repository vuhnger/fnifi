import * as THREE from 'three'

export const float = (value: number) => value.toFixed(4)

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
float fbm(vec3 p) {
  return noise3(p) * 0.5 + noise3(p * 2.03) * 0.25 + noise3(p * 4.1) * 0.125 + noise3(p * 8.3) * 0.0625;
}
`

const GRAIN_SIZE = 32
const CLOUD_SIZE = 64
const CLOUD_PERIOD = 8
const CLOUD_LAYERS = [0.5, 0.25, 0.125, 0.0625]

export const sampledNoise = `
uniform sampler3D grainVolume;
uniform sampler3D cloudVolume;
float noise3(vec3 p) {
  vec3 f = fract(p);
  return textureLod(grainVolume, (floor(p) + f * f * (3.0 - 2.0 * f) + 0.5) / ${GRAIN_SIZE.toFixed(1)}, 0.0).r;
}
float fbm(vec3 p) {
  return textureLod(cloudVolume, p / ${CLOUD_PERIOD.toFixed(1)}, 0.0).r;
}
`

function createVolume(size: number, values: Uint8Array<ArrayBuffer>) {
  const volume = new THREE.Data3DTexture(values, size, size, size)
  volume.format = THREE.RedFormat
  volume.minFilter = volume.magFilter = THREE.LinearFilter
  volume.wrapS = volume.wrapT = volume.wrapR = THREE.RepeatWrapping
  volume.needsUpdate = true
  return volume
}

const randomBytes = (size: number) => Uint8Array.from({ length: size ** 3 }, () => Math.random() * 256)

function addLayer(sums: Float32Array, cells: number, weight: number) {
  const lattice = randomBytes(cells)
  const steps = Array.from({ length: CLOUD_SIZE }, (_, i) => {
    const place = (i * cells) / CLOUD_SIZE
    const from = Math.floor(place)
    return { from, to: (from + 1) % cells, share: THREE.MathUtils.smoothstep(place - from, 0, 1) }
  })
  const { lerp } = THREE.MathUtils
  let i = 0
  for (const z of steps) for (const y of steps) for (const x of steps) {
    const alongX = (row: number) => lerp(lattice[row + x.from], lattice[row + x.to], x.share)
    const alongY = (slice: number) => lerp(alongX((slice + y.from) * cells), alongX((slice + y.to) * cells), y.share)
    sums[i++] += lerp(alongY(z.from * cells), alongY(z.to * cells), z.share) * weight
  }
}

export function createCloud() {
  const sums = new Float32Array(CLOUD_SIZE ** 3)
  CLOUD_LAYERS.forEach((weight, layer) => addLayer(sums, CLOUD_PERIOD * 2 ** layer, weight))
  return Uint8Array.from(sums)
}

export const createNoiseVolumes = () => ({
  grainVolume: { value: createVolume(GRAIN_SIZE, randomBytes(GRAIN_SIZE)) },
  cloudVolume: { value: createVolume(CLOUD_SIZE, createCloud()) },
})
