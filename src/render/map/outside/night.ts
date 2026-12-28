import * as THREE from 'three'
import { decay } from '../../engine/materials.ts'
import { noise } from '../../engine/noise.ts'
import { HILL, LAMP_HEIGHT, type Spot, site, WATER_LEVEL } from './site.ts'
import { createCanvas } from '../../engine/canvas.ts'

const MAP = { x: -226, z: -266, metres: 512, pixels: 1024 }
const LAMP_REACH = 30
const ROAD_WIDTH = 4
const HAZE = 0.13

function drawSiteMap() {
  const { canvas, context } = createCanvas(MAP.pixels, MAP.pixels)
  context.fillStyle = '#000'
  context.fillRect(0, 0, MAP.pixels, MAP.pixels)
  context.scale(MAP.pixels / MAP.metres, MAP.pixels / MAP.metres)
  context.translate(-MAP.x, -MAP.z)
  context.lineJoin = context.lineCap = 'round'
  const trace = (points: Spot[]) => {
    context.beginPath()
    for (const [x, z] of points) context.lineTo(x, z)
  }
  context.fillStyle = '#00f'
  trace(site.water)
  context.fill()
  for (const { width, points } of site.roads) {
    context.strokeStyle = width < ROAD_WIDTH ? '#070' : '#0f0'
    context.lineWidth = width
    trace(points)
    context.stroke()
  }
  context.strokeStyle = '#0f0'
  context.lineWidth = 2.4
  for (const { kind, points } of site.rails) {
    if (kind !== 'tram') continue
    trace(points)
    context.stroke()
  }
  context.globalCompositeOperation = 'lighter'
  for (const [x, z] of site.lamps) {
    const pool = context.createRadialGradient(x, z, 0, x, z, LAMP_REACH)
    for (let i = 0; i <= 12; i++) {
      const spread = (i / 12) * (LAMP_REACH / LAMP_HEIGHT)
      pool.addColorStop(i / 12, `rgb(${255 * (1 + spread * spread) ** -1.5 * (1 - i / 12)}, 0, 0)`)
    }
    context.fillStyle = pool
    context.fillRect(x - LAMP_REACH, z - LAMP_REACH, LAMP_REACH * 2, LAMP_REACH * 2)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.flipY = false
  texture.anisotropy = 4
  return texture
}

const shared = `
  ${noise}
  uniform sampler2D siteMap;
  uniform float disturbed;
  uniform float decay;
  uniform float time;
  uniform vec3 swimmer;
  varying vec3 vPlace;
  varying vec2 vWall;
  varying vec4 vFacade;
  const vec3 LAMPLIGHT = vec3(1.0, 0.6, 0.27);
  const vec3 SNOW = vec3(0.6, 0.66, 0.76);
  vec4 siteAt(vec2 spot) { return texture2D(siteMap, (spot - vec2(${MAP.x}.0, ${MAP.z}.0)) / ${MAP.metres}.0); }
  vec3 lampsOn(vec3 facing) {
    vec2 spot = vPlace.xz + facing.xz;
    float light = siteAt(spot).r;
    vec2 toward = vec2(siteAt(spot + vec2(1.5, 0.0)).r, siteAt(spot + vec2(0.0, 1.5)).r) - light;
    float height = vPlace.y - ${HILL.height}.0 * (1.0 - smoothstep(${HILL.top}.0, ${HILL.foot}.0, vPlace.z));
    float above = max(0.0, height - 3.5);
    return LAMPLIGHT * light * max(0.0, dot(facing, normalize(vec3(toward.x * 8.0, 0.7, toward.y * 8.0)) + vec3(0.0, 0.15, 0.0))) / (1.0 + above * above * 0.12);
  }`

const ground = `
  float ruts = noise3(vec3(vPlace.xz * 0.9, 1.0)) * 0.6 + noise3(vec3(vPlace.xz * 4.0, 5.0)) * 0.4;
  vec4 marks = siteAt(vPlace.xz + (ruts - 0.5) * 0.3);
  float road = smoothstep(0.5, 0.95, marks.g + (ruts - 0.5) * 0.3);
  float trodden = smoothstep(0.08, 0.4, marks.g) * (1.0 - road);
  float water = step(vPlace.y, ${WATER_LEVEL + 0.01});
  float shore = smoothstep(0.02, 0.3, marks.b) * (1.0 - water);
  float slick = max(road * smoothstep(0.35, 0.65, ruts), water);
  if (water > 0.5) normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  vec3 facing = normalize(mix(inverseTransformDirection(normal, viewMatrix), vec3(0.0, 1.0, 0.0), road * 0.8));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.045, 0.047, 0.052) * (0.6 + ruts), road);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.19, 0.18) * (0.5 + ruts), trodden * (0.45 + ruts * 0.4));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.044, 0.036) * (0.5 + ruts), shore * 0.85);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.017, 0.015), water);
  vec2 off = vPlace.xz - swimmer.xy;
  float away = length(off) + 0.001;
  float ring = sin(away * 11.0 - time * 3.2) * exp(-away * 0.8) * swimmer.z;
  vec2 swell = vec2(noise3(vec3(vPlace.xz * 1.1, time * 0.22)), noise3(vec3(vPlace.zx * 1.7, time * 0.27 + 9.0))) - 0.5;
  vec2 tilt = mix(vec2((ruts - 0.5) * 0.06, 0.0), swell * 0.05 + off / away * ring * 0.09, water);
  vec3 toEye = cameraPosition - vPlace;
  vec3 ray = reflect(-normalize(toEye), normalize(vec3(tilt.x, 1.0, tilt.y)));
  vec2 mirrored = vPlace.xz + ray.xz * min(60.0, ${LAMP_HEIGHT} / max(ray.y, 0.02));
  float glint = pow(siteAt(mirrored).r, 3.0) * pow(1.0 - max(ray.y, 0.0), 3.0);
  float covered = smoothstep(0.24, 0.12, length(off + ray.xz * (0.14 / max(ray.y, 0.02)))) * swimmer.z;
  totalEmissiveRadiance += slick * (1.0 - covered * 0.9) * (LAMPLIGHT * glint * 1.6 + vec3(0.045, 0.042, 0.037) * pow(1.0 - max(ray.y, 0.0), 4.0));
  float mist = 0.0;
  for (float height = 0.2; height < 1.1; height += 0.35) {
    vec3 spot = vPlace + toEye * height / max(toEye.y, 1.2);
    mist += siteAt(spot.xz).b * smoothstep(0.45, 0.9, noise3(vec3(spot.xz * 0.28 + vec2(time * 0.05, 0.0), height + time * 0.03))) * (1.2 - height);
  }
  totalEmissiveRadiance += vec3(0.03, 0.035, 0.04) * mist;`

const scenery = `
  vec3 facing = inverseTransformDirection(normal, viewMatrix);
  float grain = noise3(vPlace * vec3(0.5, 1.7, 0.5)) * 0.6 + noise3(vPlace * 5.0) * 0.4;
  bool isWet = vFacade.x < 0.0;
  if (vFacade.w > 1.0) {
    totalEmissiveRadiance += diffuseColor.rgb * vFacade.w;
  } else {
    diffuseColor.rgb = mix(diffuseColor.rgb * (0.7 + grain * 0.6), SNOW * 0.5, isWet ? 0.0 : smoothstep(0.45, 0.7, facing.y + (grain - 0.5) * 0.4));
    if (isWet) totalEmissiveRadiance += vec3(0.05, 0.056, 0.062) * pow(1.0 - abs(dot(normalize(cameraPosition - vPlace), facing)), 3.0);
    if (vFacade.x > 0.0) {
      vec2 cell = vWall / vFacade.xy;
      vec2 number = floor(cell);
      vec2 spot = cell - number;
      vec2 soft = fwidth(cell) * 0.7 + 0.004;
      vec2 reach = vec2(vFacade.z, 0.5) * 0.5;
      vec2 inside = 1.0 - smoothstep(reach - soft, reach + soft, abs(spot - vec2(0.5, 0.55)));
      float bar = smoothstep(0.02, 0.03 + soft.x, abs(spot.x - 0.5));
      float pane = inside.x * inside.y * mix(0.35, 1.0, bar);
      float chance = hash13(vec3(number, 7.0));
      float mood = hash13(vec3(number, 23.0));
      float watched = step(hash13(vec3(number, 41.0)), smoothstep(0.2, 0.9, decay) * 0.07);
      float lit = max(max(step(chance, vFacade.w * (1.0 - smoothstep(0.1, 0.85, decay))), watched), step(chance, (decay - 0.98) * 1.6));
      if (abs(chance - disturbed) < 0.0012) lit = 1.0 - lit;
      float blind = smoothstep(0.0, 0.03, 0.8 - mood * 0.45 - spot.y) * 0.75 + 0.25;
      vec3 lamp = mix(vec3(0.95, 0.56, 0.22), vec3(0.62, 0.72, 0.66), step(0.62, mood)) * (0.3 + 0.5 * smoothstep(0.3, 0.8, spot.y)) * blind;
      lamp = mix(lamp, vec3(0.24, 0.016, 0.008) * (0.12 + smoothstep(0.1, 1.0, spot.y)) * (0.35 + mood), smoothstep(0.7, 1.0, decay));
      vec2 person = (spot - vec2(0.35 + mood * 0.3, 0.3)) * vFacade.xy;
      float body = min(length((person - vec2(0.0, 1.12)) * vec2(1.15, 0.9)) - 0.115, max(abs(person.x) - 0.24 + max(0.0, person.y - 0.75) * 0.7, person.y - 0.95));
      lamp *= 1.0 - max(watched, step(hash13(vec3(number, 43.0)), (decay - 0.8) * 1.3)) * smoothstep(0.04, -0.02, body) * 0.95;
      float ledge = inside.x * smoothstep(0.05, 0.03, abs(spot.y - 0.28));
      diffuseColor.rgb = mix(mix(diffuseColor.rgb, vec3(0.012, 0.015, 0.02), pane), SNOW * 0.5, ledge);
      vec3 look = normalize(cameraPosition - vPlace);
      totalEmissiveRadiance += pane * mix(vec3(0.02, 0.024, 0.03) * (1.2 - abs(dot(look, facing))), lamp, lit);
    }
  }`

const ambient = (sky: number, lamps: number) => `
  totalEmissiveRadiance += diffuseColor.rgb * (vec3(0.8, 0.9, 1.1) * ${sky} * (0.65 + 0.35 * facing.y) + lampsOn(facing) * ${lamps});`

export function createNight({ map, normalMap }: THREE.MeshStandardMaterial) {
  const uniforms = { decay, siteMap: { value: drawSiteMap() }, disturbed: { value: -1 }, time: { value: 0 }, swimmer: { value: new THREE.Vector3() } }
  const patch = (material: THREE.MeshLambertMaterial, name: string, surface: string) => {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 facade;\nvarying vec3 vPlace;\nvarying vec2 vWall;\nvarying vec4 vFacade;')
        .replace(
          '#include <fog_vertex>',
          `#include <fog_vertex>
          vFogDepth *= ${HAZE};
          vWall = uv;
          vFacade = facade;
          vec4 placed = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            placed = instanceMatrix * placed;
          #endif
          vPlace = (modelMatrix * placed).xyz;`,
        )
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${shared}`).replace('#include <emissivemap_fragment>', surface)
    }
    material.customProgramCacheKey = () => name
    return material
  }
  return {
    uniforms,
    ground: patch(new THREE.MeshLambertMaterial({ map, normalMap }), 'outside-ground', ground + ambient(0.1, 0.9)),
    scenery: patch(new THREE.MeshLambertMaterial({ vertexColors: true }), 'outside-scenery', scenery + ambient(0.24, 2.4)),
  }
}
