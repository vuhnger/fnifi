import { complexion, emboss } from '../characters/skin.ts'

export const FABRIC = { tweed: 1, knit: 2, twill: 3, plastic: 4, shell: 5, fur: 6 }
export const FABRIC_STEP = 10
export const WHOLE = 1
export const threadAt = (fabric: number, angle: number, edge: number): [number, number] => [fabric * FABRIC_STEP + 1 + angle * 0.17, edge]

const color = `
float fabric = floor(vMapUv.x / ${FABRIC_STEP.toFixed(1)});
float isCloth = step(0.5, fabric);
float isTweed = step(abs(fabric - 1.0), 0.1);
float isKnit = step(abs(fabric - 2.0), 0.1);
float isTwill = step(abs(fabric - 3.0), 0.1);
float isPlastic = step(abs(fabric - 4.0), 0.1);
float isShell = step(abs(fabric - 5.0), 0.1);
float isFur = step(abs(fabric - 6.0), 0.1);
float isGrown = step(4.5, fabric);
float around = vMapUv.x - fabric * ${FABRIC_STEP.toFixed(1)};
float down = vBind.y - max(abs(vBind.x) - 0.17, 0.0) * 0.6;
float ravel = noise3(vec3(around * 34.0, vBind.y * 5.0, fabric)) * 0.65 + noise3(vec3(around * 210.0, vBind.y * 9.0, 4.0)) * 0.35;
if (isCloth > 0.5 && vMapUv.y < ravel * 0.055 - 0.012) discard;
float grain = fbm(vBind * vec3(16.0, 11.0, 16.0));
float tatter = fbm(vBind * vec3(34.0, 22.0, 34.0) + 9.1) - 0.47;
float blot = fbm(vBind * vec3(6.0, 4.5, 6.0) + 3.7);
float near = 1.0 - smoothstep(0.0012, 0.005, fwidth(around) + fwidth(down));
vec3 dye = max(vColor.rgb, vec3(0.002));
vec3 worn = dye;
float check = smoothstep(0.82, 0.96, abs(fract(around * 17.0) * 2.0 - 1.0)) + smoothstep(0.82, 0.96, abs(fract(down * 14.0) * 2.0 - 1.0));
float herring = abs(fract(around * 150.0 + abs(fract(down * 34.0) - 0.5) * 2.0) - 0.5) * 2.0;
worn = mix(worn, dye * (0.8 + 0.42 * mix(0.5, herring, near)) + check * dye * vec3(0.2, 0.15, 0.09), isTweed);
worn *= mix(1.0, 0.25 + 1.5 * noise3(vBind * vec3(160.0, 14.0, 160.0)), isFur);
float isTurned = isTweed * (gl_FrontFacing ? 0.0 : 1.0);
worn *= 1.0 + isTurned * 0.35;
float rib = mix(0.5, abs(fract(around * 72.0) - 0.5) * 2.0, 1.0 - smoothstep(0.2, 0.6, fwidth(around) * 72.0));
worn = mix(worn, dye * (0.5 + 0.75 * rib), isKnit);
vec3 beside = vec3(abs(vBind.x), vBind.yz);
float elbow = length((beside - vec3(0.44, 1.2, -0.055)) / vec3(0.05, 0.044, 0.06)) + (grain - 0.47) * 2.0 + tatter * 2.6 + step(0.0, vBind.x) * 0.3;
float hole = isTweed * smoothstep(0.86, 0.78, elbow);
float bald = isTweed * smoothstep(1.7, 0.8, elbow) + isTweed * smoothstep(0.62, 0.8, noise3(vBind * vec3(9.0, 5.0, 9.0) + 1.3)) * 0.6;
worn = mix(worn, dye * 1.75 + vec3(0.012, 0.01, 0.007), clamp(bald, 0.0, 1.0) * 0.6);
worn = mix(worn, vec3(0.052, 0.05, 0.026) * (0.7 + 0.5 * rib), hole);
vec2 kneeAt = vec2(vBind.x + 0.105, vBind.y - 0.5);
float knee = length(kneeAt / vec2(0.055, 0.032)) + (grain - 0.47) * 2.0 + tatter * 2.8 + smoothstep(0.03, 0.0, vBind.z) * 4.0;
worn = mix(worn, dye * 1.8, isTwill * smoothstep(1.5, 0.95, knee) * 0.8);
worn = mix(worn, vec3(0.03, 0.019, 0.013), isTwill * smoothstep(0.9, 0.8, knee));
vec2 patchAt = abs(vec2(vBind.x - 0.105 + vBind.y * 0.12 - 0.06, vBind.y - 0.52 - vBind.x * 0.2));
float isPatch = isTwill * step(patchAt.x, 0.052) * step(patchAt.y, 0.066) * step(0.02, vBind.z);
float seam = isPatch * step(0.044, max(patchAt.x, patchAt.y - 0.014)) * step(0.5, fract((patchAt.x + patchAt.y) * 60.0));
worn = mix(worn, dye * vec3(0.62, 0.66, 0.6), isPatch);
worn = mix(worn, vec3(0.12, 0.105, 0.08), seam * near);
float isLining = isTurned * smoothstep(1.02, 0.99, vBind.y) * step(abs(vBind.x), 0.4);
worn = mix(worn, vec3(0.13, 0.1, 0.066) * (0.6 + 0.8 * grain), isLining);
float stain = smoothstep(0.46, 0.6, blot) * 0.85;
float drip = smoothstep(0.55, 0.85, noise3(vec3(around * 30.0, vBind.y * 2.2, 5.0))) * 0.45;
worn *= mix(vec3(1.0), vec3(0.34, 0.27, 0.19), clamp(stain + drip, 0.0, 1.0) * (1.0 - isPlastic * 0.6 - isGrown * 0.75));
float salt = smoothstep(0.06, 0.0, abs(blot - 0.5)) * smoothstep(0.5, 0.7, grain) * isCloth * (1.0 - isGrown);
worn += dye * salt * 0.5;
worn *= 0.72 + 0.6 * grain;
float mud = smoothstep(0.5, 0.05, vBind.y + (grain - 0.47) * 0.7);
worn = mix(worn, vec3(0.04, 0.028, 0.017) * (0.6 + 0.9 * grain), mud * 0.85 * (1.0 - isGrown));
worn *= mix(1.0, 0.5, isCloth * smoothstep(0.012, 0.0, vMapUv.y - ravel * 0.055 + 0.012));
${complexion}
vec3 bare = hide * 0.5;
bare *= mix(vec3(1.0), vec3(0.4, 0.32, 0.26), smoothstep(0.5, 0.62, abs(vBind.x)));
float isShoe = smoothstep(0.16, 0.15, vBind.y);
float scuff = smoothstep(0.3, 0.8, fbm(vBind * vec3(48.0, 95.0, 30.0)));
vec3 leather = mix(vec3(0.045, 0.028, 0.017), vec3(0.105, 0.08, 0.055), scuff * smoothstep(0.02, 0.1, vBind.z)) * (0.5 + grain);
float split = length((vBind - vec3(-0.15, 0.03, 0.17)) / vec3(0.034, 0.02, 0.05)) + (grain - 0.47) * 0.8;
leather = mix(leather, vec3(0.006), smoothstep(1.15, 1.0, split));
leather = mix(leather, vec3(0.13, 0.095, 0.075), smoothstep(0.8, 0.65, split));
bare = mix(bare, leather, isShoe);
diffuseColor.rgb = mix(bare, worn / dye, isCloth);
`

const gloss = 'roughnessFactor = mix(roughnessFactor, mix(0.97, 0.38, isPlastic) - isShell * 0.77, isCloth);'

const bump = `
float crease = abs(noise3(vBind * vec3(19.0, 8.0, 19.0)) - 0.5) + abs(noise3(vBind * vec3(34.0, 21.0, 34.0) + 5.0) - 0.5) * 0.5;
float bumps = isCloth * (crease * mix(0.02, 0.012, isKnit) * (1.0 - isShell * 0.85) + rib * isKnit * 0.0016 + herring * near * isTweed * 0.0005 - (hole + isTwill * smoothstep(0.9, 0.8, knee)) * 0.003 + isPatch * 0.0025);
normal = isCloth > 0.5 ? nonPerturbedNormal * (dot(nonPerturbedNormal, vViewPosition) < 0.0 ? -1.0 : 1.0) : normal;
${emboss}`

export const threadbare = { color, gloss, bump }
