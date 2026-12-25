import * as THREE from 'three'
import { float } from '../../engine/noise.ts'
import { HUB } from '../../../../shared/map/universe.ts'
import { FLOOR_HEIGHT } from '../../../../shared/map/building.ts'

export const HUB_CENTER = new THREE.Vector3(HUB.x, HUB.floor * FLOOR_HEIGHT, HUB.z)

export const suns = [
  { offset: new THREE.Vector3(82, 96, -78), radius: 15, color: new THREE.Color(1, 0.8, 0.5) },
  { offset: new THREE.Vector3(-128, 44, 62), radius: 8, color: new THREE.Color(1, 0.34, 0.14) },
  { offset: new THREE.Vector3(26, 58, 142), radius: 3.4, color: new THREE.Color(0.55, 0.74, 1) },
]

export const time = { value: 0 }

export const spaceNoise = `
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float grain(vec3 p) {
    p += 64.0;
    vec3 cell = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(cell), hash(cell + vec3(1, 0, 0)), f.x), mix(hash(cell + vec3(0, 1, 0)), hash(cell + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(cell + vec3(0, 0, 1)), hash(cell + vec3(1, 0, 1)), f.x), mix(hash(cell + vec3(0, 1, 1)), hash(cell + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float layered(vec3 p, int layers, float footprint) {
    float sum = 0.0;
    float weight = 0.5;
    for (int layer = 0; layer < layers; layer++) {
      if (footprint > 0.7) { sum += weight; break; }
      sum += weight * grain(p);
      p = p * 2.07 + 7.3;
      footprint *= 2.07;
      weight *= 0.5;
    }
    return sum;
  }`

export const starlight = `
  float starsIn(vec3 ray, float scale, float rarity) {
    vec3 p = ray * scale + 128.0;
    vec3 cell = floor(p);
    float seed = hash(cell);
    float isStar = step(rarity, seed);
    vec3 spot = cell + 0.25 + 0.5 * vec3(hash(cell + 11.0), hash(cell + 23.0), hash(cell + 37.0));
    float size = mix(0.05, 0.17, pow(hash(cell + 51.0), 5.0));
    return isStar * smoothstep(size, 0.0, length(p - spot)) * mix(0.4, 3.0, hash(cell + 5.0));
  }
  vec3 skyColor(vec3 ray) {
    float plane = dot(ray, normalize(vec3(0.5, 0.75, 0.32)));
    float cloud = layered(ray * 4.0 + 3.0, 5, 0.0);
    float band = exp(-plane * plane * 16.0);
    float dust = smoothstep(0.42, 0.68, layered(ray * 7.0 + 9.0, 4, 0.0));
    float haze = layered(ray * 1.7 + 20.0, 4, 0.0);
    vec3 color = band * smoothstep(0.25, 0.8, cloud) * mix(vec3(0.3, 0.25, 0.27), vec3(0.035, 0.02, 0.016), dust) * 0.42;
    color += pow(smoothstep(0.48, 0.85, haze), 1.6) * mix(vec3(0.2, 0.03, 0.1), vec3(0.02, 0.09, 0.22), smoothstep(0.35, 0.65, cloud)) * 0.8;
    float stars = starsIn(ray, 38.0, 0.86) * 1.8 + starsIn(ray, 90.0, 0.8 - band * 0.25);
    vec3 tint = mix(vec3(1.0, 0.82, 0.62), vec3(0.72, 0.85, 1.0), hash(floor(ray * 38.0) + 3.0));
    return color + stars * tint + vec3(0.0015, 0.002, 0.004);
  }`

export const output = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`

const [sun, , blue] = suns.map(({ offset }) => offset.clone().normalize())
const format = ({ x, y, z }: THREE.Vector3) => `vec3(${[x, y, z].map(float).join()})`
export const sunlight = `
  const vec3 sunDirection = ${format(sun)};
  vec3 sunlight(vec3 normal) {
    return vec3(1.0, 0.93, 0.82) * 1.5 * smoothstep(-0.12, 0.9, dot(normal, sunDirection)) + vec3(0.35, 0.5, 0.8) * 0.22 * max(0.0, dot(normal, ${format(blue)})) + 0.012;
  }`
