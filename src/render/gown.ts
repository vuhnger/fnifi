import * as THREE from 'three'
import { TAU } from '../../shared/math.ts'
import type { Creature } from './creature.ts'
import { dress, Tailor } from './garment.ts'
import { merged, rod } from './oddities/shapes.ts'
import { emboss, patchMaterial } from './skin.ts'

const GOWN = 0x5c7068
const CAP = 0x6f8580
const MASK = 0x9fa69c
const TIE = 0x78857d
const STEEL = 0x3a3d3f
const COLLAR = 0.084
const THROAT = 0.018
const LENS = new THREE.Vector3(0, 1.772, 0.165)

const { lerp, smoothstep } = THREE.MathUtils
const across = (angle: number) => new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle))
const upward = new THREE.Vector3(0, 1, 0)
const ring = (y: number, z = 0) => (angle: number) => ({ origin: new THREE.Vector3(0, y, z), out: across(angle), axis: upward })
const isTrunk = (part: string) => /Pelvis|Spine|Neck|Clavicle|Thigh/.test(part)
const isSkull = (_: string, at: THREE.Vector3) => at.y > 1.685 && Math.abs(at.x) < 0.2
const isFace = (_: string, at: THREE.Vector3) => at.y > 1.535 && at.y < 1.72 && Math.abs(at.x) < 0.2
const isHead = (_: string, at: THREE.Vector3) => at.y > 1.56 && Math.abs(at.x) < 0.2

function smooth(radii: number[][], rounds: number, isClosed = true) {
  for (let round = 0; round < rounds; round++) {
    const before = radii.map((row) => [...row])
    before.forEach((row, i) => row.forEach((radius, j) => {
      const left = isClosed ? row.at(j - 1)! : row[Math.max(0, j - 1)]
      const right = isClosed ? row[(j + 1) % row.length] : row[Math.min(row.length - 1, j + 1)]
      const above = before[Math.max(0, i - 1)][j]
      const below = before[Math.min(before.length - 1, i + 1)][j]
      radii[i][j] = radius * 0.4 + (left + right + above + below) * 0.15
    }))
  }
}

const offset = (radii: number[][], by: (along: number, angle: number) => number) =>
  radii.forEach((row, i) => row.forEach((_, j) => (row[j] += by(i / (radii.length - 1), (j / row.length) * TAU))))

function drapeTorso(tailor: Tailor) {
  const top = 1.572
  const hem = 0.36
  const heightOf = (along: number) => lerp(top, hem, along ** 1.25)
  tailor.drape({
    color: GOWN,
    rows: 40,
    columns: 52,
    holds: isTrunk,
    frame: (along, angle) => ring(heightOf(along))(angle),
    shape: (radii) => {
      const hips = radii.findIndex((_, i) => heightOf(i / (radii.length - 1)) < 0.93)
      for (let i = hips; i < radii.length; i++) radii[i] = radii[i].map((radius, j) => Math.max(radius, radii[i - 1][j]))
      smooth(radii, 2)
      offset(radii, (along, angle) => {
        const y = heightOf(along)
        const belt = Math.exp(-(((y - 1.05) / 0.035) ** 2))
        const skirt = smoothstep(1.03 - y, 0, 0.65)
        const loose = smoothstep(1.52 - y, 0, 0.16)
        const folds = Math.sin(angle * 9 + y * 2.4) * 0.6 + Math.sin(angle * 5 + 1.3 - y * 1.7) * 0.4 + Math.sin(angle * 17 + y * 6) * 0.22
        const blouse = Math.exp(-(((y - 1.13) / 0.06) ** 2)) * 0.016
        return 0.005 + loose * 0.014 + blouse - belt * 0.012 + skirt * 0.055 + folds * (0.003 * loose + skirt * 0.021) * (1 - belt * 0.5)
      })
      radii.forEach((row, i) => {
        const open = smoothstep(1.55 - heightOf(i / (radii.length - 1)), 0, 0.08)
        row.forEach((radius, j) => {
          const collar = COLLAR + THROAT * Math.cos((TAU * j) / row.length)
          row[j] = Math.max(collar * (1 - open), Math.min(radius, lerp(collar, 0.4, open)))
        })
      })
    },
    grip: (at, held, index) => {
      if (at.y > 0.98) return held
      const legs = smoothstep(0.98 - at.y, 0, 0.3) * 0.8
      const shin = smoothstep(0.62 - at.y, 0, 0.26) * 0.4
      const left = smoothstep(at.x, -0.22, 0.22)
      return new Map([
        [index('Pelvis'), 1 - legs],
        [index('L_Thigh'), legs * left * (1 - shin)],
        [index('R_Thigh'), legs * (1 - left) * (1 - shin)],
        [index(left > 0.5 ? 'L_Calf' : 'R_Calf'), legs * shin * Math.abs(left * 2 - 1)],
      ])
    },
  })
}

function drapeSleeve(tailor: Tailor, joints: THREE.Vector3[], side: 'L' | 'R') {
  const [shoulder, elbow, wrist] = joints
  const upper = elbow.clone().sub(shoulder).normalize()
  const lower = wrist.clone().sub(elbow).normalize()
  const head = shoulder.clone().addScaledVector(upper, -0.075)
  const bend = head.distanceTo(elbow) / (head.distanceTo(elbow) + elbow.distanceTo(wrist))
  tailor.drape({
    color: GOWN,
    rows: 28,
    columns: 20,
    holds: (part) => part === `${side}_UpperArm` || part === `${side}_Forearm` || part === `${side}_Hand` || part === `${side}_Clavicle`,
    frame: (along, angle) => {
      const origin = along < bend ? head.clone().lerp(elbow, along / bend) : elbow.clone().lerp(wrist, (along - bend) / (1 - bend))
      const axis = upper.clone().lerp(lower, smoothstep(along, bend - 0.15, bend + 0.15)).normalize()
      const first = new THREE.Vector3(0, 0, 1).addScaledVector(axis, -axis.z).normalize()
      const out = first.clone().multiplyScalar(Math.cos(angle)).addScaledVector(axis.clone().cross(first), Math.sin(angle))
      return { origin, out, axis }
    },
    reach: 0.02,
    shape: (radii) => {
      smooth(radii, 2)
      radii.forEach((row, i) => row.forEach((radius, j) => (row[j] = Math.min(radius, 0.1) * lerp(0.62, 1, smoothstep(i, 0, 5)))))
      offset(radii, (along, angle) => {
        const cuff = smoothstep(along, 0.82, 0.87)
        const bunched = Math.sin(along * 62 + Math.sin(angle) * 1.6) * smoothstep(along, 0.35, 0.8)
        const loose = 0.016 + 0.012 * Math.sin(angle * 2 + along * 7) + bunched * 0.006
        return lerp(loose, 0.004, cuff)
      })
    },
  })
}

function drapeCap(tailor: Tailor) {
  tailor.drape({
    color: CAP,
    rows: 12,
    columns: 36,
    holds: isSkull,
    frame: (along, angle) => {
      const rim = lerp(-0.5, 0.3, (1 + Math.cos(angle)) / 2)
      const height = lerp(rim, Math.PI / 2, along)
      return { origin: new THREE.Vector3(0, 1.705, 0.02), out: across(angle).multiplyScalar(Math.cos(height)).setY(Math.sin(height)) }
    },
    shape: (radii) => offset(radii, (along, angle) => 0.005 + Math.sin(along * Math.PI) * (0.008 + 0.0022 * Math.sin(angle * 11 + along * 4))),
  })
  for (const [front, back] of [[1.666, 1.74], [1.578, 1.63]]) {
    tailor.drape({
      color: TIE,
      rows: 2,
      columns: 22,
      from: 1.25,
      to: TAU - 1.25,
      holds: isHead,
      frame: (along, angle) => ring(lerp(back, front, (1 + Math.cos(angle)) / 1.4) + (0.5 - along) * 0.009, 0.01)(angle),
      shape: (radii) => offset(radii, () => 0.0065),
    })
  }
  tailor.drape({
    color: STEEL,
    rows: 2,
    columns: 36,
    holds: isSkull,
    frame: (along, angle) => ring(1.765 + 0.012 * Math.cos(angle) - along * 0.018, 0.02)(angle),
    shape: (radii) => offset(radii, () => 0.0155),
  })
  tailor.pin(merged([rod(STEEL, new THREE.Vector3(0, LENS.y, 0.115), LENS, 0.017, 0.023, 18), rod(STEEL, new THREE.Vector3(0, LENS.y - 0.02, 0.12), new THREE.Vector3(0, LENS.y + 0.02, 0.12), 0.012)]), STEEL, 'Head')
}

function stretchTaut(radii: number[][]) {
  const before = radii.map((row) => [...row])
  radii.forEach((row, i) => row.forEach((_, j) => {
    for (let above = 0; above <= i; above++) for (let below = i; below < radii.length; below++) {
      const share = above === below ? 0 : (i - above) / (below - above)
      row[j] = Math.max(row[j], lerp(before[above][j], before[below][j], share))
    }
  }))
}

function drapeMask(tailor: Tailor) {
  tailor.drape({
    color: MASK,
    rows: 16,
    columns: 34,
    from: -1.38,
    to: 1.38,
    holds: isFace,
    frame: (along, angle) => ring(lerp(1.674 - 0.012 * (1 - Math.cos(angle)), 1.556 + 0.02 * (1 - Math.cos(angle)), along))(angle),
    reach: 0.008,
    shape: (radii) => {
      stretchTaut(radii)
      smooth(radii, 1, false)
      offset(radii, (along) => 0.004 + Math.sin(along * Math.PI) * 0.003 - smoothstep(along, 0.85, 1) * 0.004)
    },
  })
}

const soak = `
float grain = fbm(vBind * vec3(21.0, 13.0, 21.0));
float ahead = smoothstep(-0.02, 0.08, vBind.z);
float isPale = step(0.3, vColor.g);
float isGown = step(vBind.y, 1.6) * (1.0 - isPale);
float isMask = isPale * ahead;
float streak = noise3(vec3(vBind.x * 46.0, vBind.y * 1.1, 2.0)) * 0.65 + noise3(vec3(vBind.x * 120.0, vBind.y * 1.6, 7.0)) * 0.35;
float reachDown = 0.98 - smoothstep(0.35, 0.8, streak) * 0.5;
float bib = smoothstep(0.17, 0.1, abs(vBind.x - 0.02) + (grain - 0.47) * 0.16) * smoothstep(1.36, 1.27, vBind.y + (grain - 0.47) * 0.2);
float old = bib * smoothstep(reachDown - 0.05, reachDown + 0.08, vBind.y) * ahead;
float fresh = old * smoothstep(0.13, 0.05, abs(vBind.x + 0.01) + (grain - 0.47) * 0.2) * smoothstep(1.0, 1.1, vBind.y) * 0.9;
float arm = smoothstep(0.38, 0.52, abs(vBind.x) + (grain - 0.47) * 0.25);
float specks = smoothstep(0.74, 0.84, noise3(vBind * 88.0)) * smoothstep(0.42, 0.6, noise3(vBind * 7.0)) * ahead;
float mouthAt = length((vBind.xy - vec2(0.006, 1.604)) / vec2(0.034, 0.03)) + (fbm(vBind * 70.0) - 0.47) * 1.2;
old = mix(max(old, max(arm, specks * 0.7)), max(smoothstep(1.8, 1.1, mouthAt) * isMask * 0.7, specks * 0.5), 1.0 - isGown);
fresh = mix(max(max(fresh, specks * 0.75), arm * smoothstep(0.45, 0.54, abs(vBind.x))), smoothstep(1.1, 0.5, mouthAt) * isMask, 1.0 - isGown);
float belt = smoothstep(0.018, 0.015, abs(vBind.y - 1.05)) * step(abs(vBind.x), 0.3);
float hemDirt = smoothstep(0.62, 0.34, vBind.y + (grain - 0.47) * 0.35);
diffuseColor.rgb *= (0.86 + 0.26 * grain) * (1.0 - belt * 0.18);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.4, 0.35, 0.28), hemDirt * 0.75);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.085, 0.02, 0.012) * (0.7 + 0.6 * grain), clamp(old, 0.0, 1.0) * 0.93);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.006, 0.005), clamp(fresh, 0.0, 1.0) * 0.9);
`

const crease = `
float pleat = abs(fract((vBind.y - 1.575) * 38.0) - 0.5) * isMask * smoothstep(0.09, 0.07, abs(vBind.x));
float bumps = fbm(vBind * vec3(24.0, 7.0, 24.0)) * 0.012 * isGown + fbm(vBind * vec3(30.0, 44.0, 30.0)) * 0.003 + pleat * 0.0024 + belt * isGown * 0.003;
${emboss}`

const glow = `
totalEmissiveRadiance += vec3(1.0, 0.95, 0.82) * smoothstep(0.021, 0.018, distance(vBind.xy, vec2(${LENS.x.toFixed(3)}, ${LENS.y}))) * step(${LENS.z} - 0.001, vBind.z) * lamp * 6.0;
`

const suck = `
float drawn = step(1.55, vBind.y) * step(vBind.y, 1.68) * smoothstep(0.075, 0.11, vBind.z) * smoothstep(0.05, 0.0, distance(vBind.xy, vec2(0.0, 1.608)));
transformed.z -= drawn * breath * 0.011;
`

export const hiddenByGown = `if (vBind.y > 0.46 && abs(vBind.x) < 0.553 && (vBind.y < 1.54 || vBind.y < 1.573 && length(vBind.xz - vec2(0.0, ${THROAT})) > ${(COLLAR - 0.004).toFixed(3)})) discard;`

function cutGown(creature: Creature) {
  const tailor = new Tailor(creature)
  const jointAt = (name: string) => creature.bone(name).getWorldPosition(new THREE.Vector3())
  drapeTorso(tailor)
  for (const side of ['L', 'R'] as const) drapeSleeve(tailor, [`${side}_UpperArm`, `${side}_Forearm`, `${side}_Hand`].map(jointAt), side)
  drapeCap(tailor)
  drapeMask(tailor)
  return tailor.sew()
}

let pattern: THREE.BufferGeometry | undefined

export function sewGown(creature: Creature, breath: THREE.IUniform<number>, lamp: THREE.IUniform<number>) {
  pattern ??= cutGown(creature)
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, side: THREE.DoubleSide, shadowSide: THREE.BackSide })
  patchMaterial(material, { toBind: { value: new THREE.Matrix4() }, breath, lamp }, {
    vertex: suck,
    color: soak,
    gloss: 'roughnessFactor = mix(roughnessFactor, 0.48, clamp(fresh, 0.0, 1.0));',
    bump: crease,
    emissive: glow,
  })
  return dress(creature, pattern, material)
}
