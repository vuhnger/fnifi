import * as THREE from 'three'
import { TAU } from '../../../shared/common/math.ts'
import { type Rng, between, createRng } from '../../../shared/common/rng.ts'
import { alongArm, isArm, isTrunk, offset, ring, smooth, swingWithLegs, widenDownwards } from '../characters/drapery.ts'
import type { Side } from '../characters/limb.ts'
import { type Uniforms, emboss, patchMaterial } from '../characters/skin.ts'
import type { Creature } from './creature.ts'
import { COAT, HOOD, faintLight } from './frozenSkin.ts'
import { Tailor, armJoints, createCloth, dress } from './garment.ts'

const NYLON = 0x5f2620
const FUR = 0x808080
const TRUNK_Z = -0.02
const COLLAR = 1.515
const FAR = 2.6
const pelts = {
  near: { strands: 6500, thickness: 1, core: 0.019 },
  far: { strands: 420, thickness: 9, core: 0.042 },
}

const { lerp, smoothstep } = THREE.MathUtils

const rimAt = (angle: number) => {
  const up = Math.cos(angle)
  return new THREE.Vector3(Math.sin(angle) * HOOD.width * (up < 0 ? 1 - up * up * 0.25 : 1), up * (up > 0 ? HOOD.top : HOOD.bottom), 0)
}

function drapeBody(tailor: Tailor) {
  tailor.drape({
    color: NYLON,
    rows: 30,
    columns: 48,
    holds: isTrunk,
    frame: (along, angle) => ring(lerp(COLLAR, COAT.hem, along), TRUNK_Z)(angle),
    shape: (radii) => {
      widenDownwards(radii, 8)
      smooth(radii, 3)
      offset(radii, (along, angle) => {
        const loose = smoothstep(along, 0, 0.3)
        const baffle = Math.abs(Math.sin(along * Math.PI * 9)) ** 0.6
        const waist = Math.exp(-(((along - 0.58) / 0.05) ** 2))
        const folds = Math.sin(angle * 7 + along * 11) * 0.5 + Math.sin(angle * 13 - along * 17) * 0.5
        return 0.022 + loose * (0.022 + baffle * 0.012 + folds * 0.006) - waist * 0.016 + smoothstep(along, 0.6, 1) * 0.022
      })
    },
    grip: swingWithLegs,
  })
}

function drapeSleeve(tailor: Tailor, joints: THREE.Vector3[], side: Side) {
  tailor.drape({
    color: NYLON,
    rows: 28,
    columns: 20,
    holds: isArm(side),
    frame: alongArm(joints),
    reach: 0.02,
    shape: (radii) => {
      smooth(radii, 2)
      radii.forEach((row, i) => row.forEach((radius, j) => (row[j] = Math.min(radius, 0.09) * lerp(0.8, 1, smoothstep(i, 0, 5)))))
      offset(radii, (along, angle) => {
        const cuff = smoothstep(along, 0.93, 0.97)
        const baffle = Math.abs(Math.sin(along * Math.PI * 7)) ** 0.6
        return lerp(0.02 + baffle * 0.013 + Math.sin(angle * 3 + along * 40) * 0.003, 0.008, cuff)
      })
    },
  })
}

function drapeHood(tailor: Tailor) {
  tailor.drape({
    color: NYLON,
    rows: 16,
    columns: 40,
    holds: (part, at) => /Head|Neck/.test(part) || at.y > 1.42,
    frame: (along, angle) => ({ origin: new THREE.Vector3(0, HOOD.y, lerp(HOOD.z, HOOD.back, along)), out: rimAt(-angle).normalize() }),
    shape: (radii) => radii.forEach((row, i) => row.forEach((_, j) => {
      const along = i / (radii.length - 1)
      const angle = (j / row.length) * TAU
      const crumple = Math.sin(angle * 9 + along * 14) * 0.004 + Math.sin(angle * 4 - along * 9) * 0.004
      row[j] = rimAt(angle).length() * Math.sqrt(Math.max(0, 1 - along ** 3.2)) * (1 + 0.08 * Math.sin(along * Math.PI)) + crumple * (1 - along)
    })),
    grip: (at, _, index) => {
      const low = smoothstep(1.5 - at.y, 0, 0.09)
      return new Map([[index('Head'), 1 - low], [index('Spine2'), low]])
    },
  })
}

function growStrand(rng: Rng, thickness: number, points: number[], normals: number[]) {
  const angle = rng() * TAU
  const outward = rimAt(angle).normalize()
  const lean = between(rng, -0.45, 1.25)
  const root = rimAt(angle).addScaledVector(outward, between(rng, -0.014, 0.012)).add(new THREE.Vector3(0, HOOD.y, HOOD.z + between(rng, -0.014, 0.012)))
  const along = outward.clone().multiplyScalar(Math.sin(lean)).add(new THREE.Vector3(between(rng, -0.35, 0.35), between(rng, -0.4, 0.2), Math.cos(lean) * 0.75)).normalize()
  const length = between(rng, 0.045, 0.105) * lerp(0.55, 1, smoothstep(lean, -0.3, 0.7))
  const side = along.clone().cross(new THREE.Vector3(between(rng, -1, 1), between(rng, -1, 1), between(rng, -1, 1))).normalize().multiplyScalar(between(rng, 0.0007, 0.0016) * thickness)
  const middle = root.clone().addScaledVector(along, length * 0.55)
  const tip = root.clone().addScaledVector(along, length).add(new THREE.Vector3(0, -length * 0.25, 0))
  const [a, b, c, d] = [root.clone().sub(side), root.clone().add(side), middle.clone().sub(side), middle.clone().add(side)]
  const normal = outward.clone().multiplyScalar(0.7).add(new THREE.Vector3(0, 0.25, 0.7)).normalize()
  for (const point of [a, b, c, c, b, d, c, d, tip]) {
    points.push(...point.toArray())
    normals.push(...normal.toArray())
  }
}

function sewRuff(tailor: Tailor, { strands, thickness, core }: (typeof pelts)['near']) {
  const rim = new THREE.CatmullRomCurve3(Array.from({ length: 24 }, (_, index) => rimAt((index / 24) * TAU)), true)
  tailor.pin(new THREE.TubeGeometry(rim, 40, core, 6, true).toNonIndexed().translate(0, HOOD.y, HOOD.z), FUR, 'Head')
  const rng = createRng(11)
  const points: number[] = []
  const normals: number[] = []
  for (let strand = 0; strand < strands; strand++) growStrand(rng, thickness, points, normals)
  const fur = new THREE.BufferGeometry()
  fur.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  fur.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  tailor.pin(fur, FUR, 'Head')
}

const weathered = `
float isFur = step(abs(vColor.r - vColor.g) + abs(vColor.g - vColor.b), 0.002);
float grain = fbm(vBind * vec3(26.0, 20.0, 26.0));
float fine = mix(noise3(vBind * 240.0), 0.5, smoothstep(0.3, 0.9, length(fwidth(vBind)) * 240.0));
float isArmed = step(0.24, abs(vBind.x));
vec2 rim = (vBind.xy - vec2(0.0, ${HOOD.y})) / vec2(${HOOD.width}, vBind.y > ${HOOD.y} ? ${HOOD.top} : ${HOOD.bottom});
float reach = max(length(rim) - 1.0, (vBind.z - ${HOOD.z}) * 9.0) + (noise3(vBind * vec3(60.0, 60.0, 30.0)) - 0.5) * 0.35;
vec3 fur = mix(vec3(0.09, 0.066, 0.05), vec3(0.44, 0.37, 0.28), smoothstep(-0.1, 0.18, reach));
float clump = noise3(vBind * vec3(48.0, 48.0, 20.0) + 3.0);
fur = mix(fur, vec3(0.72, 0.75, 0.78), smoothstep(0.1, 0.38, reach + (clump - 0.5) * 0.7));
float zip = smoothstep(0.012, 0.009, abs(vBind.x)) * step(0.0, vBind.z) * (1.0 - isArmed) * step(vBind.y, 1.47);
float worn = smoothstep(0.45, 0.7, fbm(vBind * vec3(11.0, 8.0, 11.0) + 5.0));
vec3 nylon = diffuseColor.rgb * mix(vec3(0.95, 1.1, 1.15), vec3(0.62, 0.9, 1.05), worn) * (0.7 + grain * 0.6);
nylon = mix(nylon, vec3(0.02), zip * 0.85);
vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
float laid = dot(normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0), up);
float frost = smoothstep(0.35, 0.95, laid + (grain - 0.47) * 2.6 + (fine - 0.5) * 0.5);
frost = max(frost, smoothstep(0.17, 0.0, distance(vBind, vec3(0.0, 1.44, 0.14))) * smoothstep(0.3, 0.6, fine) * 0.8);
nylon = mix(nylon, vec3(0.52, 0.57, 0.62), frost * (0.45 + fine * 0.5));
nylon *= gl_FrontFacing || isArmed > 0.5 ? 1.0 : 0.12;
diffuseColor.rgb = mix(nylon, fur, isFur);
`

const creased = `
float bumps = (1.0 - isFur) * (grain * 0.007 + frost * fine * 0.0015 + noise3(vBind * vec3(70.0, 46.0, 70.0)) * 0.0009 + zip * 0.002);
${emboss}`

function cutCoat(creature: Creature) {
  const tailor = new Tailor(creature)
  drapeBody(tailor)
  for (const side of ['L', 'R'] as const) drapeSleeve(tailor, armJoints(creature, side), side)
  drapeHood(tailor)
  return tailor.sew()
}

function cutRuff(creature: Creature, pelt: keyof typeof pelts) {
  const tailor = new Tailor(creature)
  sewRuff(tailor, pelts[pelt])
  return tailor.sew()
}

let pattern: Record<'coat' | keyof typeof pelts, THREE.BufferGeometry> | undefined

export function sewParka(creature: Creature) {
  pattern ??= { coat: cutCoat(creature), near: cutRuff(creature, 'near'), far: cutRuff(creature, 'far') }
  const material = createCloth(0.72)
  const uniforms: Uniforms = { toBind: { value: new THREE.Matrix4() } }
  patchMaterial(material, uniforms, { color: weathered, gloss: 'roughnessFactor = mix(mix(0.5, 0.95, frost), 0.9, isFur);', bump: creased, emissive: faintLight })
  const ruff = new THREE.LOD()
  for (const [pelt, distance] of [['near', 0], ['far', FAR]] as const) {
    const fur = dress(creature, pattern[pelt], material)
    fur.castShadow = fur.receiveShadow = false
    ruff.addLevel(fur, distance)
  }
  return [dress(creature, pattern.coat, material), ruff]
}
