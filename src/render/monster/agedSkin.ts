import type * as THREE from 'three'
import { type Uniforms, emboss, eyeWeight, patchMaterial } from '../characters/skin.ts'

export const CROWN = [0, 1.625, -0.035] as const
export const HAIRLINE = { front: 0.6, side: 0.26, nape: -0.8 }
export const NECKLINE = { back: 1.425, front: 1.225, wide: 0.7 }

export const hairline = `
vec3 fromCrown = vBind - vec3(${CROWN.map((value) => value.toFixed(3)).join()});
float faced = fromCrown.z / max(length(fromCrown.xz), 0.0001);
float hairRim = mix(${HAIRLINE.side}, faced > 0.0 ? ${HAIRLINE.front} : ${HAIRLINE.nape}, faced > 0.0 ? faced : sqrt(-faced));
float hairEdge = asin(clamp(fromCrown.y / length(fromCrown), -1.0, 1.0)) - hairRim;
`

const sag = `
vec3 beside = vec3(abs(vBind.x), vBind.yz);
float sideways = sign(vBind.x);
float ahead = smoothstep(-0.01, 0.035, vBind.z);
float hollow = 1.0 - smoothstep(0.0, 1.0, length((beside - vec3(0.052, 1.567, 0.035)) / vec3(0.026, 0.03, 0.04)));
float jowl = 1.0 - smoothstep(0.0, 1.0, length((beside - vec3(0.04, 1.522, 0.03)) / vec3(0.022, 0.022, 0.045)));
float socket = (1.0 - smoothstep(0.012, 0.03, distance(beside.xy, eyeAt.xy))) * ahead * (1.0 - step(0.5, vEye));
float lips = (1.0 - smoothstep(0.3, 1.0, length((vBind.xy - vec2(0.0, 1.546)) / vec2(0.034, 0.02)))) * smoothstep(0.03, 0.05, vBind.z);
float nose = (1.0 - smoothstep(0.2, 1.0, length((vBind.xy - vec2(0.0, 1.58)) / vec2(0.022, 0.024)))) * smoothstep(0.05, 0.07, vBind.z);
vec3 ear = beside - vec3(0.074, 1.6, -0.022);
float isEar = smoothstep(0.066, 0.073, beside.x) * smoothstep(0.052, 0.04, abs(ear.y)) * smoothstep(0.05, 0.036, abs(ear.z));
vec3 pull = vec3(sideways * (jowl * 0.005 - hollow * 0.012), -jowl * 0.011 - nose * 0.006, -hollow * 0.006 - socket * 0.007 - lips * 0.007 + nose * 0.005);
pull += vec3(sideways * (0.004 + ear.x * 0.9), ear.y * 0.55 - 0.004, ear.z * 0.5) * isEar;
transformed += (inverse(toBind) * vec4(pull, 0.0)).xyz;
`

const folds = `
vec3 beside = vec3(abs(vBind.x), vBind.yz);
float ahead = smoothstep(0.0, 0.03, vBind.z);
float eyeball = step(0.5, vEye);
float wander = fbm(vBind * 55.0) - 0.47;
float brow = smoothstep(1.63, 1.64, vBind.y) * smoothstep(1.69, 1.675, vBind.y) * smoothstep(0.066, 0.045, beside.x) * ahead;
float furrow = pow(abs(sin((vBind.y + wander * 0.007 + beside.x * beside.x * 1.4) * 415.0)), 7.0) * brow;
vec2 corner = beside.xy - vec2(0.046, 1.611);
float fan = pow(abs(cos(atan(corner.y, corner.x + 0.004) * 6.5 + wander * 3.0)), 6.0) * smoothstep(0.0, 0.008, corner.x) * smoothstep(0.03, 0.014, length(corner));
float below = distance(beside.xy, eyeAt.xy + vec2(0.0, 0.002));
float bag = (exp(-pow((below - 0.0175) / 0.0011, 2.0)) + 0.8 * exp(-pow((below - 0.0225) / 0.0013, 2.0))) * smoothstep(eyeAt.y - 0.003, eyeAt.y - 0.011, vBind.y) * ahead;
float purse = length((vBind.xy - vec2(0.0, 1.545)) / vec2(0.031, 0.021));
float pucker = pow(abs(sin(vBind.x * 610.0 + wander * 5.0)), 5.0) * smoothstep(1.15, 0.8, purse) * smoothstep(0.18, 0.4, purse) * smoothstep(0.02, 0.04, vBind.z);
float crease = abs(beside.x - mix(0.031, 0.0165, smoothstep(1.533, 1.58, vBind.y)) - wander * 0.003);
float smile = smoothstep(0.0026, 0.0003, crease) * smoothstep(1.522, 1.535, vBind.y) * smoothstep(1.586, 1.574, vBind.y) * smoothstep(0.01, 0.03, vBind.z);
float mesh = smoothstep(0.07, 0.0, abs(noise3(vBind * vec3(190.0, 150.0, 190.0) + wander * 4.0) - 0.5)) * 0.6 + smoothstep(0.06, 0.0, abs(noise3(vBind * vec3(330.0, 270.0, 330.0)) - 0.5)) * 0.4;
mesh *= mix(0.45, 1.0, smoothstep(0.02, 0.045, beside.x));
float throat = smoothstep(1.52, 1.5, vBind.y);
float rings = pow(abs(sin((vBind.y + wander * 0.03 + beside.x * 0.15) * 150.0)), 12.0) * throat * smoothstep(0.4, 0.6, noise3(vBind * 34.0));
float cord = pow(abs(cos(vBind.x * 78.0 + wander * 1.2)), 4.0) * throat;
float groove = clamp(furrow * 0.8 + fan * 0.7 + bag * 0.7 + pucker * 0.65 + smile + rings * 0.7 + mesh * 0.36, 0.0, 1.0) * (1.0 - eyeball);
`

const flesh = `
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
float blotch = fbm(vBind * vec3(30.0, 24.0, 30.0));
vec3 aged = mix(vec3(grey), diffuseColor.rgb, 0.42) * mix(vec3(0.7, 0.56, 0.51), vec3(0.83, 0.76, 0.69), smoothstep(0.3, 0.65, blotch));
aged = mix(aged, vec3(0.42, 0.34, 0.27) * (0.6 + grey), smoothstep(0.2, 0.08, grey) * ahead * 0.75);
float spot = smoothstep(0.66, 0.84, noise3(vBind * 175.0 + 3.0)) * smoothstep(0.45, 0.6, blotch);
aged = mix(aged, aged * vec3(0.6, 0.46, 0.36), spot * 0.7);
aged *= mix(vec3(1.0), vec3(0.86, 0.5, 0.45), smoothstep(0.5, 0.7, fbm(vBind * vec3(85.0, 60.0, 85.0) + 8.0)) * smoothstep(0.05, 0.02, distance(beside.xy, vec2(0.03, 1.575))) * 0.6);
float rim = smoothstep(0.0185, 0.0125, below) * ahead;
aged = mix(aged, aged * vec3(0.72, 0.34, 0.31), rim * 0.75);
aged *= mix(vec3(1.0), vec3(0.4, 0.27, 0.23), groove * 0.7);
float strand = noise3(vec3(vBind.x * 420.0, vBind.y * 60.0, vBind.z * 420.0));
aged = mix(aged, vec3(0.34, 0.33, 0.31) * (0.4 + strand), smoothstep(-0.12, 0.05, hairEdge + (strand - 0.5) * 0.16) * (1.0 - smoothstep(0.066, 0.07, beside.x) * step(abs(beside.y - 1.595), 0.03)));
float canal = smoothstep(1.0, 0.45, length((beside.yz - vec2(1.597, -0.022)) / vec2(0.0125, 0.0085)) + wander * 0.7) * smoothstep(0.069, 0.074, beside.x);
aged = mix(aged, vec3(0.03, 0.006, 0.005), canal);
aged = mix(aged, vec3(0.17, 0.035, 0.028), smoothstep(1.9, 1.0, length((beside.yz - vec2(1.597, -0.022)) / vec2(0.0125, 0.0085))) * (1.0 - canal) * smoothstep(0.069, 0.074, beside.x) * 0.6);
vec2 off = beside.xy - eyeAt.xy;
float out2 = length(off);
float vessel = smoothstep(0.14, 0.0, abs(noise3(vec3(atan(off.y, off.x) * 5.0, out2 * 170.0, sign(vBind.x) * 3.0)) - 0.5)) * smoothstep(0.0055, 0.012, out2);
vec3 sclera = mix(vec3(0.3, 0.26, 0.21), vec3(0.26, 0.06, 0.05), vessel * 0.8) * mix(1.0, 0.25, smoothstep(0.007, 0.0135, out2));
float cloud = fbm(vec3(off * 420.0, sign(vBind.x) * 4.0));
vec3 lens = mix(vec3(0.17, 0.2, 0.21), vec3(0.34, 0.37, 0.37), smoothstep(0.3, 0.65, cloud + 0.25 - out2 * 45.0));
lens = mix(lens, vec3(0.07, 0.09, 0.1), smoothstep(iris * 0.5, iris, out2) * 0.8);
vec3 eye = mix(lens, sclera, smoothstep(iris - 0.0009, iris + 0.0006, out2));
diffuseColor.rgb = mix(aged, eye, eyeball);
`

const relief = `
float bumps = (fbm(vBind * vec3(300.0, 340.0, 300.0)) * 0.0002 - groove * 0.0009 + cord * 0.0022 + bag * -0.0004 + spot * 0.0001) * (1.0 - eyeball);
normal = normalize(mix(normal, normalize(vNormal) * faceDirection, eyeball));
${emboss}`

const translucence = `
float wrap = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.0);
outgoingLight += outgoingLight * vec3(0.35, 0.1, 0.05) * wrap * (1.0 - eyeball);
`

export const patchAgedHead = (material: THREE.Material, uniforms: Uniforms) =>
  patchMaterial(material, uniforms, {
    vertex: sag,
    facing: eyeWeight,
    cut: 'if (vBind.z < -0.142 && vBind.y < 1.69 || vBind.z < -0.115 && vBind.y < 1.5) discard;',
    color: hairline + folds + flesh,
    gloss: 'roughnessFactor = mix(0.62 + groove * 0.2, 0.08, eyeball);',
    bump: relief,
    last: translucence,
  })

export const agedBody = {
  vertex: `
float height = smoothstep(0.05, 0.11, vBind.y) * smoothstep(0.5, 0.42, vBind.y);
vec2 shin = vec2(sign(vBind.x) * mix(0.118, 0.104, vBind.y * 2.0), mix(-0.063, -0.032, vBind.y * 2.0));
transformed += (inverse(toBind) * vec4(vec3((shin - vBind.xz) * 0.42 * height, 0.0).xzy, 0.0)).xyz;
`,
  cut: `
float neckline = mix(${NECKLINE.back}, ${NECKLINE.front}, smoothstep(${NECKLINE.wide}, 1.0, (vBind.z + 0.03) / max(length(vec2(vBind.x, vBind.z + 0.03)), 0.0001)));
if (vBind.y > 0.42 && abs(vBind.x) < 0.5 && (vBind.y < neckline - 0.06 || abs(vBind.x) > 0.185)) discard;
`,
  color: `
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
float grain = fbm(vBind * vec3(60.0, 40.0, 60.0));
float isHand = step(0.49, abs(vBind.x));
float isShoe = step(vBind.y, 0.07);
float ladder = noise3(vBind * vec3(420.0, 60.0, 420.0));
vec3 stocking = vec3(0.21, 0.145, 0.105) * (0.75 + grain * 0.4 + ladder * 0.2);
vec3 leather = vec3(0.022, 0.018, 0.016) * (0.6 + grain);
vec3 blouse = vec3(0.5, 0.47, 0.4) * (0.55 + grey * 3.5) * (0.85 + grain * 0.3);
float vein = smoothstep(0.09, 0.0, abs(noise3(vBind * vec3(60.0, 60.0, 34.0)) - 0.5));
float spot = smoothstep(0.64, 0.82, noise3(vBind * 160.0));
vec3 hand = mix(vec3(grey), diffuseColor.rgb, 0.45) * vec3(0.78, 0.68, 0.62);
hand *= mix(vec3(1.0), vec3(0.62, 0.66, 0.8), vein * 0.8) * mix(vec3(1.0), vec3(0.55, 0.4, 0.3), spot * 0.8);
diffuseColor.rgb = mix(mix(mix(blouse, stocking, step(vBind.y, 0.5)), leather, isShoe), hand, isHand);
`,
  gloss: 'roughnessFactor = mix(mix(0.9, 0.35, isShoe), 0.6, isHand);',
  bump: `
float bumps = vein * isHand * 0.0006 + smoothstep(0.1, 0.0, abs(noise3(vBind * 260.0) - 0.5)) * isHand * -0.0002;
${emboss}`,
}
