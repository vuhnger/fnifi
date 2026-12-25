import * as THREE from 'three'
import type { Creature } from './creature.ts'
import { across, alongArm, isArm, isTrunk, offset, ring, smooth, swingWithLegs } from '../characters/drapery.ts'
import { Tailor, dress } from './garment.ts'
import { rod, slab } from '../engine/shapes.ts'
import { CROWN, HAIRLINE, NECKLINE, hairline } from './agedSkin.ts'
import { emboss, patchMaterial } from '../characters/skin.ts'
import type { Side } from '../characters/limb.ts'

const WOOL = 0x8d7a86
const TWEED = 0x4a3f38
const CORD = 0x27406a
const CARD = 0xd8d2be
const CURL_LAYERS = [0x4b4b4b, 0x747474, 0x9b9b9b, 0xbdbdbd, 0xd8d8d8]
const TRUNK_Z = -0.03
const HEM = 0.33

const { lerp, smoothstep } = THREE.MathUtils
const isHead = (part: string, at: THREE.Vector3) => /Head/.test(part) && at.y > 1.55

function drapeCardigan(tailor: Tailor) {
  const topOf = (angle: number) => lerp(NECKLINE.back, NECKLINE.front, smoothstep(Math.cos(angle), NECKLINE.wide, 1))
  tailor.drape({
    color: WOOL,
    rows: 26,
    columns: 48,
    holds: isTrunk,
    frame: (along, angle) => ring(lerp(topOf(angle), 0.76, along), TRUNK_Z)(angle),
    shape: (radii) => {
      for (let i = 15; i < radii.length; i++) radii[i] = radii[i].map((radius, j) => Math.max(radius, radii[i - 1][j]))
      smooth(radii, 2)
      offset(radii, (along, angle) => {
        const loose = smoothstep(along, 0.05, 0.4)
        const sagged = smoothstep(along, 0.6, 0.95)
        const band = smoothstep(along, 0.93, 0.97)
        const folds = Math.sin(angle * 5 + along * 6) * 0.6 + Math.sin(angle * 11 - along * 9) * 0.4
        return 0.014 + loose * 0.012 + sagged * 0.026 - band * 0.012 + folds * 0.006 * loose
      })
    },
    grip: swingWithLegs,
  })
}

function drapeSkirt(tailor: Tailor) {
  const heightOf = (along: number) => lerp(0.83, HEM, along)
  tailor.drape({
    color: TWEED,
    rows: 16,
    columns: 48,
    holds: isTrunk,
    frame: (along, angle) => ring(heightOf(along), TRUNK_Z)(angle),
    shape: (radii) => {
      for (let i = 1; i < radii.length; i++) radii[i] = radii[i].map((radius, j) => Math.max(radius, radii[i - 1][j]))
      smooth(radii, 2)
      offset(radii, (along, angle) => 0.004 + along * (0.03 + 0.013 * Math.sin(angle * 8 + 0.7) + 0.007 * Math.sin(angle * 13 + along * 2)))
    },
    grip: swingWithLegs,
  })
}

function drapeSleeve(tailor: Tailor, joints: THREE.Vector3[], side: Side) {
  tailor.drape({
    color: WOOL,
    rows: 24,
    columns: 18,
    holds: isArm(side),
    frame: alongArm(joints),
    reach: 0.02,
    shape: (radii) => {
      smooth(radii, 2)
      radii.forEach((row, i) => row.forEach((radius, j) => (row[j] = Math.min(radius, 0.085) * lerp(0.72, 1, smoothstep(i, 0, 5)))))
      offset(radii, (along, angle) => {
        const cuff = smoothstep(along, 0.88, 0.92)
        return lerp(0.013 + Math.sin(along * 55 + Math.sin(angle) * 1.8) * 0.004 * smoothstep(along, 0.3, 0.8) + smoothstep(along, 0.6, 0.86) * 0.008, 0.005, cuff)
      })
    },
  })
}

function drapeCurls(tailor: Tailor) {
  CURL_LAYERS.forEach((color, layer) => tailor.drape({
    color,
    rows: 11,
    columns: 40,
    holds: isHead,
    frame: (along, angle) => {
      const ahead = Math.cos(angle)
      const rim = ahead > 0 ? lerp(HAIRLINE.side, HAIRLINE.front, ahead) : lerp(HAIRLINE.side, HAIRLINE.nape, Math.sqrt(-ahead))
      const height = lerp(rim, Math.PI / 2, along)
      return { origin: new THREE.Vector3(...CROWN), out: across(angle).multiplyScalar(Math.cos(height)).setY(Math.sin(height)) }
    },
    shape: (radii) => {
      smooth(radii, 1)
      offset(radii, (along, angle) => {
        const root = smoothstep(along, -0.05, 0.22)
        const waves = Math.sin(angle * 7 + along * 11) * 0.5 + Math.sin(angle * 12 - along * 17) * 0.5
        return 0.002 + (0.008 + layer * 0.0052 + waves * 0.0045) * root
      })
    },
  }))
}

function pinKeepsakes(tailor: Tailor) {
  const chest = new THREE.Vector3(0.008, 1.1, 0.152)
  for (const x of [-0.072, 0.072]) tailor.pin(rod(CORD, new THREE.Vector3(x, 1.41, 0.004), new THREE.Vector3(x * 0.6, 1.25, 0.13), 0.0035, 0.0035, 5), CORD, 'Spine2')
  for (const x of [-0.0432, 0.0432]) tailor.pin(rod(CORD, new THREE.Vector3(x, 1.25, 0.13), chest, 0.0035, 0.0035, 5), CORD, 'Spine2')
  tailor.pin(slab(CARD, chest.x - 0.027, chest.y - 0.082, chest.z - 0.002, chest.x + 0.027, chest.y, chest.z + 0.002), CARD, 'Spine2')
}

const weave = `
${hairline}float grain = fbm(vBind * vec3(30.0, 22.0, 30.0));
float isHair = step(abs(vColor.r - vColor.g) + abs(vColor.g - vColor.b), 0.002);
float isTweed = (1.0 - isHair) * step(vColor.r, 0.075) * step(vColor.b, vColor.r);
float isWool = (1.0 - isHair) * step(vColor.g, vColor.b) * step(0.2, vColor.r);
float layer = smoothstep(0.06, 0.7, vColor.r);
float curl = noise3(vBind * 120.0 + fbm(vBind * 46.0) * 4.0) * 0.6 + noise3(vBind * vec3(420.0, 330.0, 420.0)) * 0.4;
if (isHair > 0.5 && curl < 0.14 + layer * 0.4 + smoothstep(0.2, 0.0, hairEdge) * (0.12 + layer * 0.5)) discard;
float around = atan(vBind.x, vBind.z + 0.03);
float isArmed = step(0.2, abs(vBind.x));
float wale = mix(around * 34.0, (vBind.y + abs(vBind.x)) * 34.0, isArmed);
float stitch = mix(abs(fract(wale) - 0.5) * 2.0, 0.5, smoothstep(0.25, 0.7, fwidth(wale)));
float placket = smoothstep(0.017, 0.015, abs(vBind.x)) * step(0.0, vBind.z) * isWool;
float button = smoothstep(0.0085, 0.0075, length(vec2(vBind.x, (fract(vBind.y / 0.085) - 0.5) * 0.085))) * placket;
float herring = mix(abs(fract(vBind.y * 60.0 + abs(fract(around * 9.0) - 0.5) * 3.0) - 0.5) * 2.0, 0.5, smoothstep(0.25, 0.7, fwidth(vBind.y) * 60.0));
float stain = smoothstep(0.52, 0.66, fbm(vBind * vec3(13.0, 9.0, 13.0) + 2.0));
diffuseColor.rgb *= mix(1.0, (0.72 + 0.4 * grain) * (0.72 + 0.28 * stitch), isWool);
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.52, 0.42), stain * isWool * 0.6);
diffuseColor.rgb *= mix(1.0, (0.55 + 0.9 * herring) * (0.7 + 0.6 * grain), isTweed);
diffuseColor.rgb *= 1.0 - placket * 0.22 - button * 0.5;
diffuseColor.rgb *= mix(vec3(1.0), vec3(1.0, 0.95, 0.84) * (0.6 + curl * 0.7), isHair);
`

const knit = `
float bumps = (stitch * 0.0016 + grain * 0.006) * isWool + herring * 0.0007 * isTweed + button * 0.002;
${emboss}`

function cutKnitwear(creature: Creature) {
  const tailor = new Tailor(creature)
  const jointAt = (name: string) => creature.bone(name).getWorldPosition(new THREE.Vector3())
  drapeCardigan(tailor)
  drapeSkirt(tailor)
  for (const side of ['L', 'R'] as const) drapeSleeve(tailor, [`${side}_UpperArm`, `${side}_Forearm`, `${side}_Hand`].map(jointAt), side)
  pinKeepsakes(tailor)
  return tailor.sew()
}

function cutHair(creature: Creature) {
  const tailor = new Tailor(creature)
  drapeCurls(tailor)
  return tailor.sew()
}

let patterns: { clothes: THREE.BufferGeometry; hair: THREE.BufferGeometry } | undefined

export function sewKnitwear(creature: Creature) {
  patterns ??= { clothes: cutKnitwear(creature), hair: cutHair(creature) }
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide, shadowSide: THREE.BackSide })
  patchMaterial(material, { toBind: { value: new THREE.Matrix4() } }, { color: weave, bump: knit })
  const hair = dress(creature, patterns.hair, material)
  hair.castShadow = false
  return [dress(creature, patterns.clothes, material), hair]
}
