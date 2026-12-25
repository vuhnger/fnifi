import * as THREE from 'three'
import { TAU } from '../../../shared/common/math.ts'
import { isSkull, isTrunk, offset, ring, smooth } from '../characters/drapery.ts'
import { type Chunks, complexion, emboss, patchMaterial } from '../characters/skin.ts'
import { at, merged, painted, rod } from '../oddities/pieces/shapes.ts'
import type { Creature } from './creature.ts'
import { dress, Tailor } from './garment.ts'

const NAVY = 0x141926
const HIDE = 0x1b110a
const PATENT = 0x0a0908
const BRASS = 0x7d6334
const DIAL = 0xb9b29a
const STEEL = 0x9a9a94

const { lerp } = THREE.MathUtils
const TAIL = new THREE.Vector3(0.5, -0.86, 0).normalize()
const EDGE = new THREE.Vector3(0.86, 0.5, 0).normalize()
const STRAP = { middle: at(0.052, 1.24, 0.01), half: 0.017 }
const VISOR = 1.05
const BAND = { low: 1.738, high: 1.782 }
const CLOCK = at(0.215, 0.99, 0.045)
const RING = at(-0.186, 0.93, 0.05)

const onHead = (_: THREE.Vector3, __: Map<number, number>, index: (bone: string) => number) => new Map([[index('Head'), 1]])

const crownProfile = [[0, 0], [0.012, 0.014], [0.034, 0.034], [0.047, 0.037], [0.055, 0.03], [0.06, -0.005], [0.063, -0.05], [0.064, -0.095]] as const

function drapeCap(tailor: Tailor) {
  const skull = { holds: isSkull, grip: onHead, columns: 40 }
  const rise = (angle: number) => 0.006 * Math.cos(angle)
  tailor.drape({
    ...skull,
    color: PATENT,
    rows: 3,
    frame: (along, angle) => ring(lerp(BAND.low, BAND.high, along) + rise(angle), 0.01)(angle),
    shape: (radii) => {
      const widest = radii[0].map((radius) => radius + 0.004)
      radii.forEach((row) => row.forEach((_, j) => (row[j] = widest[j])))
    },
  })
  let band: number[] = []
  tailor.drape({
    ...skull,
    color: NAVY,
    rows: crownProfile.length,
    frame: (along, angle) => {
      const [height] = crownProfile[Math.round(along * (crownProfile.length - 1))]
      return ring(BAND.high - 0.004 + rise(angle) + height * (1 + 0.45 * Math.cos(angle)), 0.01)(angle)
    },
    shape: (radii) => {
      band = radii[0].map((radius) => radius + 0.008)
      radii.forEach((row, i) => row.forEach((_, j) => (row[j] = Math.max(0.004, band[j] + crownProfile[i][1] * (1 + 0.04 * Math.sin(j * 2.1))))))
    },
  })
  tailor.drape({
    ...skull,
    color: PATENT,
    rows: 5,
    columns: 28,
    from: -VISOR,
    to: VISOR,
    frame: (along, angle) => ring(BAND.low + 0.012 - along * 0.034 * (1 - (angle / VISOR) ** 4), 0.01)(angle),
    shape: (radii) => {
      const rim = radii[0].map((radius) => radius + 0.005)
      radii.forEach((row, i) => row.forEach((_, j) => {
        const side = (j / (row.length - 1)) * 2 - 1
        row[j] = rim[j] + (i / (radii.length - 1)) * 0.056 * Math.sqrt(Math.max(0, 1 - side ** 4))
      }))
    },
  })
  const badge = at(0, BAND.high + 0.008, 0.136)
  tailor.pin(merged([
    rod(BRASS, badge, badge.clone().add(at(0, 0.001, 0.004)), 0.0125, 0.011, 8),
    painted(new THREE.TorusGeometry(0.0125, 0.0022, 6, 20).translate(badge.x, badge.y, badge.z + 0.003), BRASS),
    painted(new THREE.SphereGeometry(0.005, 8, 6).translate(badge.x, badge.y, badge.z + 0.004), BRASS),
  ]), BRASS, 'Head')
}

function drapeStrap(tailor: Tailor) {
  tailor.drape({
    color: HIDE,
    rows: 3,
    columns: 56,
    holds: isTrunk,
    frame: (along, angle) => ({
      origin: STRAP.middle.clone().addScaledVector(EDGE, (along * 2 - 1) * STRAP.half),
      out: new THREE.Vector3(0, 0, Math.cos(angle)).addScaledVector(TAIL, Math.sin(angle)),
      axis: EDGE,
    }),
    shape: (radii) => {
      smooth(radii, 1)
      offset(radii, () => 0.007)
    },
  })
  const face = CLOCK.clone().add(at(0.026, 0, 0))
  tailor.pin(rod(HIDE, CLOCK.clone().add(at(-0.03, 0, 0)), face, 0.058, 0.055, 22), HIDE, 'Pelvis')
  tailor.pin(rod(BRASS, face, face.clone().add(at(0.004, 0, 0)), 0.046, 0.044, 22), BRASS, 'Pelvis')
  tailor.pin(rod(DIAL, face, face.clone().add(at(0.006, 0, 0)), 0.036, 0.036, 22), DIAL, 'Pelvis')
}

function hangKeys(tailor: Tailor) {
  const hoop = painted(new THREE.TorusGeometry(0.038, 0.0028, 6, 26).rotateY(TAU / 4).translate(RING.x, RING.y, RING.z), STEEL)
  const keys = Array.from({ length: 9 }, (_, i) => {
    const swing = (i - 4) * 0.17
    const top = RING.clone().add(at((i % 3) * 0.004 - 0.004, -0.038 * Math.cos(swing), 0.038 * Math.sin(swing)))
    const tip = top.clone().add(at(0, -0.062 - (i % 4) * 0.007, 0.03 * Math.sin(swing)))
    return [rod(STEEL, top, top.clone().lerp(tip, 0.3), 0.0085, 0.007, 8), rod(STEEL, top, tip, 0.0025, 0.0025, 6), rod(STEEL, tip, tip.clone().add(at(0, 0.011, 0.009)), 0.0035, 0.0035, 6)]
  })
  tailor.pin(merged([hoop, ...keys.flat()]), STEEL, 'Pelvis')
}

let pattern: THREE.BufferGeometry | undefined

function cutUniform(creature: Creature) {
  const tailor = new Tailor(creature)
  drapeCap(tailor)
  drapeStrap(tailor)
  hangKeys(tailor)
  return tailor.sew()
}

export function sewUniform(creature: Creature) {
  pattern ??= cutUniform(creature)
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide, shadowSide: THREE.BackSide })
  patchMaterial(material, { toBind: { value: new THREE.Matrix4() } }, {
    color: `
float grain = fbm(vBind * vec3(60.0, 44.0, 60.0));
float isHide = step(vColor.b * 1.05, vColor.r);
diffuseColor.rgb *= 0.7 + 0.55 * grain;
`,
    gloss: 'roughnessFactor = mix(roughnessFactor, 0.28 + 0.3 * grain, isHide);',
    bump: `float bumps = fbm(vBind * 300.0) * 0.0006 * (1.0 - isHide * 0.7);${emboss}`,
  })
  return dress(creature, pattern, material)
}

export const cloth: Chunks = {
  color: `
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
float weave = fbm(vBind * vec3(34.0, 20.0, 34.0));
float ahead = step(0.0, vBind.z);
float isHand = smoothstep(0.572, 0.582, abs(vBind.x));
float isShoe = smoothstep(0.125, 0.115, vBind.y);
float isJacket = step(0.86, vBind.y);
float isShirt = isJacket * step(1.75, diffuseColor.r / max(diffuseColor.g, 1e-4)) * step(abs(vBind.x), 0.13) * step(1.2, vBind.y);
float isButton = ahead * step(0.84, vBind.y) * step(vBind.y, 1.29) * smoothstep(0.02, 0.015, abs(vBind.x)) * smoothstep(1.12, 1.02, diffuseColor.r / max(diffuseColor.b, 1e-4)) * smoothstep(0.03, 0.07, grey);
vec3 wool = vec3(0.0105, 0.014, 0.026) * (0.62 + weave * 0.7 + grey * 1.4);
wool = mix(wool, wool * 0.72 + vec3(0.007, 0.006, 0.004), smoothstep(0.5, 0.05, vBind.y));
wool += vec3(0.02, 0.019, 0.017) * smoothstep(0.5, 0.68, fbm(vBind * 16.0)) * smoothstep(1.36, 1.5, vBind.y);
vec3 linen = vec3(0.3, 0.36, 0.43) * (0.45 + min(1.0, grey * 16.0) * 0.65) * (0.8 + 0.3 * weave);
linen = mix(linen, vec3(0.2, 0.17, 0.1), smoothstep(0.52, 0.7, fbm(vBind * 22.0)) * 0.55);
float tieHalf = mix(0.019, 0.034, smoothstep(1.465, 1.25, vBind.y)) + smoothstep(1.445, 1.47, vBind.y) * 0.006;
float isTie = isShirt * ahead * smoothstep(tieHalf + 0.001, tieHalf - 0.001, abs(vBind.x)) * smoothstep(1.497, 1.492, vBind.y);
linen = mix(linen, vec3(0.006, 0.006, 0.0075) * (0.7 + weave), isTie);
vec3 brass = vec3(0.33, 0.24, 0.1) * (0.5 + weave);
vec2 plate = abs(vBind.xy - vec2(0.118, 1.335));
float isPlate = ahead * step(plate.x, 0.03) * step(plate.y, 0.0085);
float engraved = step(0.5, noise3(vec3(vBind.x * 420.0, floor(vBind.y * 260.0), 3.0))) * step(plate.x, 0.025) * step(plate.y, 0.005);
vec3 fabric = mix(mix(wool, linen, isShirt), brass, isButton);
fabric = mix(fabric, vec3(0.36, 0.35, 0.32) * (1.0 - engraved * 0.85), isPlate);
fabric = mix(fabric, vec3(0.008, 0.0075, 0.007) * (0.6 + weave), isShoe);
vec3 palm = vec3(grey) * vec3(0.92, 0.95, 0.88) * (0.62 + weave * 0.5);
diffuseColor.rgb = mix(fabric, palm, isHand);
`,
  gloss: 'roughnessFactor = mix(mix(0.93, 0.3, max(isShoe, max(isButton, isPlate))), 0.5, isHand);',
}

export const skin: Chunks = {
  vertex: `
vec3 beside = vec3(abs(vBind.x), vBind.yz);
float sunken = 1.0 - smoothstep(0.0, 1.0, length((beside - vec3(0.054, 1.628, 0.07)) / vec3(0.034, 0.046, 0.06)));
float socket = (1.0 - smoothstep(0.012, 0.032, distance(beside.xy, eyeAt.xy))) * smoothstep(0.0, 0.05, vBind.z);
transformed += (inverse(toBind) * vec4(-sign(vBind.x) * sunken * 0.009, 0.0, -sunken * 0.005 - socket * 0.006, 0.0)).xyz;
`,
  color: `
float eyeball = step(0.5, vEye);
${complexion}
vec3 mirrored = vec3(abs(vBind.x), vBind.yz);
float faced = smoothstep(0.03, 0.07, vBind.z);
vec3 wax = mix(vec3(grey), diffuseColor.rgb, 0.22) * vec3(0.8, 0.84, 0.79) * mix(0.8, 1.05, mottle);
float hollow = (1.0 - smoothstep(0.5, 1.7, length((mirrored.xy - eyeAt.xy) / vec2(0.022, 0.017)))) * faced;
wax *= mix(vec3(1.0), vec3(0.42, 0.36, 0.42), hollow * 0.8);
float thread = abs(noise3(vBind * vec3(70.0, 48.0, 70.0) + fbm(vBind * 40.0) * 2.0) - 0.5);
wax *= mix(vec3(1.0), vec3(0.58, 0.55, 0.68), smoothstep(0.04, 0.0, thread) * smoothstep(0.45, 0.65, noise3(vBind * 19.0)) * 0.6);
float away = length(mirrored.xy - eyeAt.xy);
vec3 milk = mix(vec3(0.3, 0.31, 0.3), vec3(0.42, 0.41, 0.36), smoothstep(0.0045, 0.0062, away)) * mix(1.0, 0.25, smoothstep(0.007, 0.0135, away));
milk *= mix(0.55, 1.0, smoothstep(0.0011, 0.0022, away));
diffuseColor.rgb = mix(wax, milk, eyeball);
`,
  gloss: 'roughnessFactor = mix(0.36 + 0.34 * blotch, 0.08, eyeball);',
  bump: `
float bumps = (noise3(vBind * 900.0) * 0.00012 + fbm(vBind * vec3(240.0, 420.0, 240.0)) * 0.0003) * (1.0 - eyeball);
normal = normalize(mix(normal, normalize(vNormal) * faceDirection, eyeball));
${emboss}`,
  emissive: 'totalEmissiveRadiance += vec3(0.6, 0.6, 0.54) * eyeball * smoothstep(0.0045, 0.0062, away) * shine * 0.1;',
  last: '',
}
