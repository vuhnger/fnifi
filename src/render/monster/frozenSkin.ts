import type * as THREE from 'three'
import { type Uniforms, emboss, eyeWeight, patchMaterial } from '../characters/skin.ts'

export const HOOD = { y: 1.6, z: 0.115, back: -0.17, width: 0.108, top: 0.14, bottom: 0.17 } as const

export const faintLight = 'totalEmissiveRadiance += diffuseColor.rgb * 0.09;'

const sunken = `
vec3 beside = vec3(abs(vBind.x), vBind.yz);
vec2 spot = beside.xy - vec2(0.0, eyeAt.y);
float ahead = smoothstep(0.0, 0.04, vBind.z);
float cheek = 1.0 - smoothstep(0.0, 1.0, length(vec3((spot - vec2(0.05, -0.045)) / vec2(0.026, 0.034), (vBind.z - 0.04) / 0.06)));
float temple = 1.0 - smoothstep(0.0, 1.0, length(vec3((spot - vec2(0.066, 0.03)) / vec2(0.026, 0.034), (vBind.z - 0.03) / 0.05)));
float nose = (1.0 - smoothstep(0.2, 1.0, length((spot - vec2(0.0, -0.035)) / vec2(0.022, 0.022)))) * smoothstep(0.06, 0.085, vBind.z);
vec3 pull = vec3(-sign(vBind.x) * (cheek * 0.014 + temple * 0.007) - vBind.x * nose * 0.3, 0.0, -cheek * 0.008 - nose * 0.004);
transformed += (inverse(toBind) * vec4(pull, 0.0)).xyz;
`

const frozen = `
if (vBind.y > ${HOOD.y} && length((vBind.xy - vec2(0.0, ${HOOD.y})) / vec2(${HOOD.width}, ${HOOD.top})) > 0.97) discard;
vec3 beside = vec3(abs(vBind.x), vBind.yz);
vec2 spot = beside.xy - vec2(0.0, eyeAt.y);
float ahead = smoothstep(0.0, 0.04, vBind.z);
float eyeball = step(0.5, vEye);
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
float blotch = fbm(vBind * vec3(34.0, 28.0, 34.0));
float fine = fbm(vBind * vec3(150.0, 130.0, 150.0));
vec3 wax = mix(vec3(grey), diffuseColor.rgb, 0.12) * mix(vec3(0.42, 0.37, 0.31), vec3(0.78, 0.72, 0.56), smoothstep(0.3, 0.62, blotch));
wax = mix(wax, wax * vec3(0.56, 0.42, 0.5), smoothstep(0.48, 0.66, fbm(vBind * vec3(52.0, 44.0, 52.0) + 7.0)) * 0.8);
float nose = length((spot - vec2(0.0, -0.034)) / vec2(0.021, 0.025)) + (1.0 - smoothstep(0.055, 0.08, vBind.z)) * 2.0;
float cheek = length((spot - vec2(0.03, -0.034)) / vec2(0.036, 0.017)) + (1.0 - ahead) * 2.0 + step(vBind.x, 0.0) * 0.9;
float chin = length((spot - vec2(0.0, -0.106)) / vec2(0.022, 0.014)) + (1.0 - ahead) * 2.0;
float lip = length((spot - vec2(0.0, -0.068)) / vec2(0.036, 0.021)) + (1.0 - ahead) * 2.0;
float bitten = min(min(nose, cheek + 0.1), min(chin + 0.4, lip)) + (blotch - 0.47) * 1.7 + (fine - 0.47) * 0.7;
float necrosis = smoothstep(1.12, 0.92, bitten) * (1.0 - eyeball);
float inflamed = smoothstep(1.75, 1.1, bitten) * (1.0 - necrosis) * (1.0 - eyeball);
wax = mix(wax, vec3(0.12, 0.052, 0.05) * (0.5 + blotch), inflamed * 0.7);
vec3 crust = mix(vec3(0.007, 0.006, 0.007), vec3(0.05, 0.028, 0.02), smoothstep(0.45, 0.75, fine));
float isTooth = smoothstep(0.16, 0.3, grey) * step(lip, 0.95) * step(diffuseColor.r - diffuseColor.b, 0.22) * TEETH;
vec3 hide = mix(wax, crust, necrosis * (1.0 - isTooth));
hide = mix(hide, vec3(0.34, 0.27, 0.15) * (0.4 + grey), isTooth);
float hollow = smoothstep(0.034, 0.014, distance(beside.xy, eyeAt.xy) + (blotch - 0.47) * 0.02) * ahead;
hide *= mix(vec3(1.0), vec3(0.13, 0.075, 0.09), hollow);
float crystal = mix(noise3(vBind * vec3(600.0, 380.0, 600.0)), 0.5, smoothstep(0.3, 0.9, length(fwidth(vBind)) * 600.0));
float rime = crystal * 0.5 + noise3(vBind * vec3(230.0, 160.0, 230.0)) * 0.5;
float brow = smoothstep(0.013, 0.019, spot.y) * smoothstep(0.036, 0.028, spot.y) * smoothstep(0.056, 0.044, beside.x) * smoothstep(0.006, 0.013, beside.x) * ahead;
float lash = smoothstep(0.0185, 0.0135, distance(beside.xy, eyeAt.xy)) * smoothstep(0.0075, 0.0115, distance(beside.xy, eyeAt.xy)) * ahead;
float beard = smoothstep(-0.045, -0.06, spot.y) * smoothstep(1.5, 1.05, length(spot - vec2(0.0, -0.075)) / 0.045) * smoothstep(0.8, 1.05, lip);
float jaw = smoothstep(-0.03, -0.09, spot.y);
float ice = max(max(brow * smoothstep(0.3, 0.6, rime), lash * smoothstep(0.55, 0.75, rime) * 0.6), max(beard * smoothstep(0.52, 0.72, rime), jaw * smoothstep(0.66, 0.84, rime) * 0.5));
ice = max(ice * 0.8, smoothstep(0.55, 0.85, rime) * 0.25) * (1.0 - eyeball) * (1.0 - isTooth);
hide = mix(hide, vec3(0.34, 0.39, 0.43), ice);
vec2 off = beside.xy - eyeAt.xy;
float out2 = length(off);
float film = fbm(vec3(off * 520.0, sign(vBind.x) * 4.0));
vec3 sclera = mix(vec3(0.17, 0.16, 0.13), vec3(0.09, 0.05, 0.04), smoothstep(0.42, 0.66, film) * 0.6) * mix(1.0, 0.2, smoothstep(0.006, 0.012, out2));
vec3 lens = mix(vec3(0.05, 0.065, 0.07), vec3(0.13, 0.155, 0.16), smoothstep(0.36, 0.62, film + 0.12 - out2 * 28.0));
lens *= mix(1.0, 0.35, smoothstep(iris * 0.6, iris, out2));
vec3 eye = mix(lens, sclera, smoothstep(iris - 0.0008, iris + 0.0006, out2));
hide *= mix(0.12, 1.0, smoothstep(-0.02, 0.07, vBind.z)) * mix(0.3, 1.0, smoothstep(0.075, 0.025, spot.y)) * mix(0.35, 1.0, smoothstep(-0.15, -0.105, spot.y));
diffuseColor.rgb = mix(hide, eye * 0.8, eyeball);
`

const relief = `
float bumps = (fine * 0.0003 + necrosis * (blotch - 0.6) * 0.0014 + inflamed * 0.0005 + ice * rime * 0.0005) * (1.0 - eyeball);
normal = normalize(mix(normal, normalize(vNormal) * faceDirection, eyeball));
${emboss}`

const sheen = 'roughnessFactor = mix(mix(mix(0.38, 0.5, necrosis), 0.8, ice), 0.32, eyeball);'

export const patchFrozenHead = (material: THREE.Material, uniforms: Uniforms) =>
  patchMaterial(material, uniforms, { vertex: sunken, facing: eyeWeight, color: frozen.replace('TEETH', 'step(0.045, vBind.z)'), gloss: sheen, bump: relief, emissive: faintLight })

export const COAT = { hem: 0.7, cuff: 0.53 } as const

export const frozenBody = {
  cut: `if (vBind.y > ${COAT.hem + 0.12} && abs(vBind.x) < ${COAT.cuff - 0.03}) discard;`,
  color: `
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
float grain = fbm(vBind * vec3(60.0, 46.0, 60.0));
float fine = mix(noise3(vBind * 260.0), 0.5, smoothstep(0.3, 0.9, length(fwidth(vBind)) * 260.0));
float isHand = step(${COAT.cuff - 0.03}, abs(vBind.x));
float isShoe = step(vBind.y, 0.1);
float creep = abs(vBind.x) - 0.6 + (grain - 0.47) * 0.13;
float dead = smoothstep(-0.008, 0.012, creep);
vec3 wax = mix(vec3(grey), diffuseColor.rgb, 0.12) * vec3(0.7, 0.64, 0.52);
wax = mix(wax, vec3(0.2, 0.045, 0.04), smoothstep(-0.045, 0.0, creep) * 0.75);
vec3 hand = mix(wax, mix(vec3(0.006, 0.005, 0.006), vec3(0.05, 0.03, 0.022), smoothstep(0.5, 0.75, grain)), dead);
float snow = smoothstep(0.42, 0.05, vBind.y + (grain - 0.47) * 1.1) * mix(smoothstep(0.35, 0.8, grain + fine * 0.2), 0.4, smoothstep(0.5, 1.4, length(fwidth(vBind)) * 60.0));
vec3 trousers = vec3(0.06, 0.066, 0.085) * (0.5 + grain) * (0.6 + fine * 0.6);
vec3 boots = vec3(0.03, 0.022, 0.016) * (0.5 + grain);
vec3 clothes = mix(mix(trousers, boots, isShoe), vec3(0.2, 0.22, 0.25), snow * 0.7);
diffuseColor.rgb = mix(clothes, mix(hand, vec3(0.55, 0.6, 0.66), smoothstep(0.8, 0.95, fine) * 0.4), isHand);
`,
  emissive: faintLight,
  gloss: 'roughnessFactor = mix(0.9, mix(0.45, 0.34, dead), isHand);',
  bump: `
float bumps = isHand * dead * grain * 0.0016 + (1.0 - isHand) * (snow * fine * 0.0015 + grain * 0.004);
${emboss}`,
}
