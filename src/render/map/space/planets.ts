import * as THREE from 'three'
import { CAP_BASE, PLANET_RADIUS, planetNames, planets } from '../../../../shared/map/universe.ts'
import { HUB_CENTER, output, spaceNoise, sunlight, time } from './glsl.ts'

const AXES = [new THREE.Vector3(0.9, 0.2, 0.4), new THREE.Vector3(0.3, 0.8, 0.5), new THREE.Vector3(0.18, 1, 0.12), new THREE.Vector3(0.75, 0.25, -0.6)]
const RING = { inner: 21.5, outer: 27.5 }

const fragmentShader = `
  uniform int kind;
  uniform vec3 axis;
  uniform float time;
  varying vec3 place;
  varying vec3 world;
  ${spaceNoise}
  ${sunlight}

  const float RELIEF = ${PLANET_RADIUS.toFixed(1)};
  struct Ground { vec3 color; float height; };

  float craters(vec3 p, float footprint) {
    if (footprint > 0.12) return 0.0;
    vec3 q = p + 32.0;
    vec3 cell = floor(q);
    vec3 spot = cell + 0.35 + 0.3 * vec3(hash(cell + 3.0), hash(cell + 13.0), hash(cell + 29.0));
    float size = mix(0.08, 0.34, pow(hash(cell + 41.0), 2.0));
    float away = length(q - spot) / size;
    return step(0.35, hash(cell + 7.0)) * size * (0.55 * exp(-pow((away - 1.0) * 5.0, 2.0)) - smoothstep(1.0, 0.45, away));
  }

  float grit(vec3 p, float scale, int layers, float footprint) {
    return smoothstep(0.22, 0.78, layered(p * scale, layers, footprint * scale));
  }

  Ground mars(vec3 p, float latitude, float footprint) {
    float land = layered(p * 2.2, 6, footprint * 2.2);
    float fine = grit(p, 22.0, 6, footprint);
    float dark = smoothstep(0.42, 0.6, land + 0.2 * exp(-pow((latitude + 0.3) * 4.0, 2.0)) - 0.04);
    float pits = craters(p * 5.0, footprint * 5.0) * 0.05 + craters(p * 13.0, footprint * 13.0) * 0.022 + craters(p * 34.0, footprint * 34.0) * 0.009;
    vec3 color = mix(vec3(0.5, 0.15, 0.045), vec3(0.12, 0.06, 0.04), dark * 0.85);
    color = mix(color, vec3(0.62, 0.29, 0.13), smoothstep(0.5, 0.72, layered(p * 5.0 + 4.0, 4, footprint * 5.0)) * 0.6);
    color *= 0.5 + fine * 0.75 + pits * 9.0;
    color = mix(color, vec3(0.7, 0.66, 0.62), smoothstep(0.8, 0.86, abs(latitude) + (land - 0.5) * 0.2));
    return Ground(color, fine * 0.004 + pits);
  }

  Ground europa(vec3 p, float footprint) {
    float mottle = layered(p * 2.6 + 4.0, 6, footprint * 2.6);
    vec3 warp = vec3(grain(p * 3.0), grain(p * 3.0 + 9.0), grain(p * 3.0 + 17.0)) * 0.24 + vec3(grain(p * 17.0), grain(p * 17.0 + 9.0), grain(p * 17.0 + 21.0)) * 0.02;
    float stain = 0.0;
    float ridge = 0.0;
    for (int index = 0; index < 22; index++) {
      float seed = float(index);
      vec3 around = normalize(vec3(hash(vec3(seed, 1.0, 2.0)), hash(vec3(seed, 3.0, 4.0)), hash(vec3(seed, 5.0, 6.0))) - 0.5);
      float away = abs(dot(p + warp, around) + (hash(vec3(seed, 7.0, 8.0)) - 0.5) * 1.1);
      float width = mix(0.002, 0.009, pow(hash(vec3(seed, 9.0, 1.0)), 2.0));
      stain = max(stain, smoothstep(width * 2.2 + footprint, width * 0.5, away));
      ridge = max(ridge, exp(-pow((away - width * 0.7) / (width * 0.35 + footprint), 2.0)));
    }
    float fine = grit(p, 24.0, 6, footprint);
    vec3 ice = mix(vec3(0.24, 0.32, 0.38), vec3(0.5, 0.56, 0.58), fine);
    ice = mix(ice, vec3(0.27, 0.15, 0.08) * (0.6 + fine * 0.7), smoothstep(0.42, 0.62, mottle) * 0.85);
    return Ground(mix(ice, vec3(0.2, 0.075, 0.03), stain * 0.85), fine * 0.0035 + ridge * 0.003);
  }

  Ground saturn(vec3 p, float latitude, float footprint) {
    float angle = acos(clamp(latitude, -1.0, 1.0));
    float flow = angle + (layered(p * 3.0 + vec3(time * 0.01, 0.0, 0.0), 4, footprint * 3.0) - 0.5) * 0.09;
    float bands = 0.5 + 0.24 * sin(flow * 23.0) + 0.17 * sin(flow * 51.0 + 1.0) + 0.12 * sin(flow * 117.0);
    float wisps = grit(p + vec3(flow * 2.0), 14.0, 5, footprint);
    vec3 color = mix(vec3(0.27, 0.16, 0.07), vec3(0.62, 0.47, 0.26), clamp(bands, 0.0, 1.0));
    color = mix(color, vec3(0.23, 0.3, 0.3), smoothstep(0.34, 0.05, angle) * 0.75);
    return Ground(color * (0.7 + 0.5 * wisps), wisps * 0.002);
  }

  Ground earth(vec3 p, float latitude, float footprint, float glance) {
    float land = layered(p * 1.9 + 2.4, 7, footprint * 1.9);
    float isLand = smoothstep(0.482, 0.492, land);
    float fine = grit(p, 24.0, 6, footprint);
    float dry = smoothstep(0.42, 0.6, layered(p * 3.1 + 6.0, 4, footprint * 3.1) + 0.14 * exp(-pow((abs(latitude) - 0.35) * 6.0, 2.0)));
    vec3 ground = mix(vec3(0.025, 0.075, 0.018), vec3(0.3, 0.17, 0.075), dry) * (0.45 + fine * 0.9);
    vec3 sea = mix(vec3(0.004, 0.02, 0.07), vec3(0.01, 0.1, 0.15), smoothstep(0.41, 0.488, land)) * (0.8 + fine * 0.4) + vec3(0.7, 0.62, 0.5) * pow(glance, 90.0) * 0.5;
    vec3 color = mix(sea, ground, isLand);
    color = mix(color, vec3(0.62, 0.68, 0.74), smoothstep(0.84, 0.9, abs(latitude) + (land - 0.5) * 0.3));
    vec3 swirl = p * 2.4 + vec3(time * 0.006, 0.0, time * 0.004);
    swirl += 0.9 * vec3(grain(swirl * 1.3), grain(swirl * 1.3 + 5.0), grain(swirl * 1.3 + 9.0));
    float cloud = smoothstep(0.54, 0.74, layered(swirl * vec3(1.0, 1.6, 1.0), 6, footprint * 3.0));
    return Ground(mix(color, vec3(0.68, 0.71, 0.75), cloud * 0.85), fine * 0.004 * isLand * (1.0 - cloud) + isLand * 0.002);
  }

  vec3 relief(vec3 normal, float height) {
    vec3 across = dFdx(world);
    vec3 down = dFdy(world);
    vec3 side = cross(down, normal);
    vec3 up = cross(normal, across);
    float turn = dot(across, side);
    vec3 slope = sign(turn) * (dFdx(height) * side + dFdy(height) * up);
    return normalize(abs(turn) * normal - slope * RELIEF);
  }

  void main() {
    vec3 p = normalize(place);
    vec3 toEye = cameraPosition - world;
    float away = length(toEye);
    toEye /= away;
    float facing = max(0.0, dot(p, toEye));
    float footprint = away * 0.0016 / ${PLANET_RADIUS.toFixed(1)} / max(0.12, facing);
    float latitude = dot(p, axis);
    float edge = pow(1.0 - facing, 3.0) * smoothstep(12.0, 40.0, away);
    vec3 glare = normalize(toEye + sunDirection);
    Ground ground;
    if (kind == 0) ground = mars(p, latitude, footprint);
    else if (kind == 1) ground = europa(p, footprint);
    else if (kind == 2) ground = saturn(p, latitude, footprint);
    else ground = earth(p, latitude, footprint, max(0.0, dot(p, glare)));
    vec3 light = sunlight(relief(p, ground.height)) * smoothstep(-0.25, 0.1, dot(p, sunDirection));
    vec3 air = kind == 0 ? vec3(0.75, 0.42, 0.26) : kind == 3 ? vec3(0.22, 0.5, 1.1) : vec3(0.16);
    gl_FragColor = vec4(ground.color * (light + 0.02) + air * edge * sunlight(p) * 0.6, 1.0);
    ${output}
  }`

const vertexShader = `
  varying vec3 place;
  varying vec3 world;
  void main() {
    place = position;
    vec4 point = modelMatrix * vec4(position, 1.0);
    world = point.xyz;
    gl_Position = projectionMatrix * viewMatrix * point;
  }`

function createRing() {
  const material = new THREE.ShaderMaterial({
    transparent: true, side: THREE.DoubleSide, depthWrite: false, vertexShader,
    fragmentShader: `
      varying vec3 place;
      ${spaceNoise}
      void main() {
        float along = (length(place.xy) - ${RING.inner.toFixed(1)}) / ${(RING.outer - RING.inner).toFixed(1)};
        float lanes = 0.45 + 0.35 * grain(vec3(along * 26.0, 1.0, 1.0)) + 0.25 * grain(vec3(along * 90.0, 5.0, 1.0));
        float gap = 1.0 - 0.94 * smoothstep(0.02, 0.0, abs(along - 0.66) - 0.022);
        float ends = smoothstep(0.0, 0.04, along) * smoothstep(1.0, 0.97, along);
        gl_FragColor = vec4(mix(vec3(0.42, 0.33, 0.23), vec3(0.78, 0.68, 0.5), lanes), lanes * gap * ends * mix(0.65, 1.0, smoothstep(0.0, 0.3, along)));
        ${output}
      }`,
  })
  const ring = new THREE.Mesh(new THREE.RingGeometry(RING.inner, RING.outer, 160, 1), material)
  ring.rotation.set(-Math.PI / 2 + 0.13, 0.1, 0)
  return ring
}

export function createPlanets() {
  const root = new THREE.Group()
  const sphere = new THREE.SphereGeometry(PLANET_RADIUS, 160, 100)
  planets.forEach(({ name, x, z }) => {
    const kind = planetNames.indexOf(name)
    const material = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { kind: { value: kind }, axis: { value: AXES[kind].normalize() }, time } })
    const planet = new THREE.Mesh(sphere, material)
    planet.position.set(x, HUB_CENTER.y - CAP_BASE, z)
    if (name === 'saturn') planet.add(createRing())
    root.add(planet)
  })
  return root
}
