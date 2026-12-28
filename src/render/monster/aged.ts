import { emboss } from '../characters/skin.ts'

export const FACE_WARP = `
vec3 beside = vec3(abs(vBind.x), vBind.yz);
float outward = sign(vBind.x);
float ahead = smoothstep(0.0, 0.06, vBind.z);
float crown = smoothstep(1.71, 1.8, vBind.y);
float jowl = 1.0 - smoothstep(0.0, 1.0, length((beside - vec3(0.05, 1.585, 0.075)) / vec3(0.034, 0.034, 0.06)));
float hollow = 1.0 - smoothstep(0.0, 1.0, length((beside - vec3(0.058, 1.632, 0.07)) / vec3(0.03, 0.04, 0.06)));
float beak = 1.0 - smoothstep(0.0, 1.0, length((vBind - vec3(0.0, 1.652, 0.14)) / vec3(0.024, 0.036, 0.034)));
float bag = 1.0 - smoothstep(0.0, 1.0, length((beside - vec3(0.033, 1.665, 0.108)) / vec3(0.024, 0.014, 0.03)));
float ear = smoothstep(0.079, 0.09, beside.x) * smoothstep(1.6, 1.63, vBind.y) * smoothstep(1.73, 1.7, vBind.y);
vec3 pull = vec3(outward * (jowl * 0.005 - hollow * 0.014 + ear * 0.012), jowl * -0.017 - beak * 0.009 - bag * 0.004 + crown * 0.016 - ear * step(vBind.y, 1.655) * 0.012, beak * 0.014 + bag * 0.004 - hollow * 0.006 + crown * ahead * 0.008);
transformed += (inverse(toBind) * vec4(pull, 0.0)).xyz;
`

const stroke = (x0: number, y0: number, x1: number, y1: number) => `stroke(vBind.xy, vec2(${x0.toFixed(4)}, ${y0.toFixed(4)}), vec2(${x1.toFixed(4)}, ${y1.toFixed(4)}))`

const face = `
#define stroke(p, a, b) distance(p, a + (b - a) * clamp(dot(p - a, b - a) / dot(b - a, b - a), 0.0, 1.0))
vec3 mirrored = vec3(abs(vBind.x), vBind.yz);
float eyeball = step(0.5, vEye);
float faced = smoothstep(0.02, 0.07, vBind.z);
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
float blotch = fbm(vBind * vec3(30.0, 24.0, 30.0));
float fine = fbm(vBind * vec3(210.0, 330.0, 210.0));
float sway = (fbm(vBind * vec3(26.0, 20.0, 26.0) + 3.0) - 0.47) * 0.02;
float brow = pow(abs(sin((vBind.y + sway * 1.6 + vBind.x * vBind.x * 1.6) * 290.0)), 14.0) * smoothstep(1.708, 1.722, vBind.y) * smoothstep(1.762, 1.735, vBind.y) * smoothstep(0.35, 0.6, noise3(vec3(vBind.x * 60.0, vBind.y * 95.0, 1.0)) + 0.12) * smoothstep(0.06, 0.03, abs(vBind.x)) * faced;
vec2 corner = mirrored.xy - vec2(0.05, 1.686);
float crow = pow(abs(sin(atan(corner.y, corner.x) * 9.0 + blotch * 3.0)), 8.0) * smoothstep(0.004, 0.01, corner.x) * smoothstep(0.032, 0.016, length(corner));
float fold = smoothstep(0.0042, 0.0, abs(distance(mirrored.xy, vec2(-0.004, 1.618)) - 0.044 + sway * 0.5)) * smoothstep(1.606, 1.622, vBind.y) * smoothstep(1.668, 1.655, vBind.y) * faced;
float pouch = smoothstep(0.0035, 0.0, abs(length((mirrored.xy - vec2(0.033, 1.681)) * vec2(0.9, 1.25)) - 0.0245 + sway * 0.3)) * step(vBind.y, 1.677) * faced;
float neckline = pow(abs(sin((vBind.x + sway * 2.0) * 330.0)), 6.0) * smoothstep(1.575, 1.55, vBind.y);
float crease = clamp(brow + crow * 0.8 + fold + pouch * 0.8 + neckline * 0.7, 0.0, 1.0);
vec3 hide = mix(vec3(grey), diffuseColor.rgb, 0.4) * vec3(0.6, 0.55, 0.47) * (0.66 + blotch * 0.68);
hide = mix(hide, hide * vec3(1.12, 0.74, 0.7), smoothstep(0.03, 0.008, distance(vBind.xy, vec2(0.0, 1.652))) * 0.5 + smoothstep(0.55, 0.7, blotch) * 0.35);
float spot = smoothstep(0.64, 0.7, fbm(vBind * vec3(75.0, 75.0, 75.0) + 11.0)) * smoothstep(1.66, 1.72, vBind.y + abs(vBind.x) * 0.3);
hide *= mix(vec3(1.0), vec3(0.5, 0.36, 0.26), spot);
hide *= mix(vec3(1.0), vec3(0.3, 0.2, 0.17), crease * 0.62);
float socket = (1.0 - smoothstep(0.5, 1.5, length((mirrored.xy - vec2(0.032, 1.683)) / vec2(0.022, 0.0165)) + (blotch - 0.5) * 0.4)) * faced;
hide *= mix(vec3(1.0), vec3(0.22, 0.12, 0.13), socket * 0.9);
float rim = 1.0 - smoothstep(0.0138, 0.0172, distance(mirrored, eyeAt));
hide = mix(hide, vec3(0.32, 0.035, 0.03), rim * 0.9);
float dusted = smoothstep(0.42, 0.85, fbm(vBind * vec3(38.0, 30.0, 38.0) + 7.0) + 0.12 * smoothstep(1.66, 1.6, vBind.y) + (fine - 0.5) * 0.7) * (1.0 - crease) * (1.0 - socket);
hide = mix(hide, vec3(0.5, 0.49, 0.45) * (0.7 + fine * 0.5), dusted * 0.55);
float jitter = (fine - 0.5) * 0.0022 + sway * 0.25;
float ink = min(${stroke(-0.062, 1.668, -0.012, 1.634)}, ${stroke(-0.066, 1.655, -0.02, 1.624)});
ink = min(ink, abs(length((vBind.xy - vec2(0.034, 1.684)) * vec2(0.86, 1.0)) - 0.0265));
ink = abs(ink + jitter) - 0.0004;
float cut = smoothstep(0.0009, 0.0, ink) * faced;
float sore = smoothstep(0.007, 0.0, ink) * faced;
hide = mix(hide, hide * vec3(1.2, 0.42, 0.38), sore * 0.75);
hide = mix(hide, vec3(0.085, 0.004, 0.005), cut);
float gutter = noise3(vec3(vBind.x * 330.0, 3.0, 1.0));
float run = smoothstep(0.7, 0.8, gutter) * smoothstep(1.663, 1.655, vBind.y) * step(0.012, vBind.x) * step(vBind.x, 0.056) * smoothstep(0.0, 0.02, vBind.y - 1.55 - noise3(vec3(vBind.x * 330.0, 8.0, 1.0)) * 0.1) * faced;
hide = mix(hide, vec3(0.12, 0.003, 0.004), run * 0.7);
float lips = smoothstep(1.35, 0.7, length((vBind.xy - vec2(0.0, 1.611)) / vec2(0.032, 0.0095))) * step(0.1, vBind.z);
hide = mix(hide, vec3(0.055, 0.02, 0.022) * (0.5 + fine), lips * 0.85);
float inside = step(vBind.z, 0.106) * step(0.02, vBind.z) * step(abs(vBind.x), 0.03) * step(1.585, vBind.y) * step(vBind.y, 1.628);
hide = mix(hide, vec3(0.022, 0.004, 0.005) + step(0.3, grey) * vec3(0.2, 0.17, 0.11) * (0.35 + fine), inside);
vec2 off = mirrored.xy - eyeAt.xy;
float radius = length(off);
float around = atan(off.y, off.x);
float vessel = smoothstep(0.2, 0.0, abs(noise3(vec3(around * 6.0, radius * 170.0, sign(vBind.x) * 3.0)) - 0.5)) * smoothstep(iris * 1.2, 0.012, radius);
vec3 sclera = mix(vec3(0.4, 0.35, 0.24), vec3(0.3, 0.02, 0.016), vessel * 0.9) * mix(1.0, 0.25, smoothstep(0.008, 0.0145, radius));
float fibre = noise3(vec3(around * 15.0, radius * 260.0, 5.0));
vec3 ring = mix(vec3(0.3, 0.34, 0.33), vec3(0.14, 0.17, 0.17), fibre) * mix(1.0, 0.2, smoothstep(iris * 0.7, iris, radius)) * smoothstep(pupil, pupil + 0.0007, radius);
diffuseColor.rgb = mix(hide, mix(ring, sclera, smoothstep(iris - 0.0003, iris + 0.0004, radius)), eyeball);
`

const cloth = `
float grey = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
float dirt = fbm(vBind * vec3(24.0, 16.0, 24.0));
float fine = fbm(vBind * vec3(190.0, 150.0, 190.0));
float isHand = smoothstep(0.572, 0.58, abs(vBind.x));
float isShoe = smoothstep(0.125, 0.115, vBind.y);
float isTrousers = smoothstep(0.875, 0.865, vBind.y) * (1.0 - isShoe) * (1.0 - isHand);
float isShirt = step(grey * 1.75, diffuseColor.r) * step(abs(vBind.x), 0.13) * step(1.12, vBind.y);
vec3 tweed = mix(vec3(grey), diffuseColor.rgb, 0.7) * vec3(1.15, 0.92, 0.66) * (0.7 + dirt * 0.6);
vec3 beside = vec3(abs(vBind.x), vBind.yz);
float elbow = smoothstep(1.0, 0.92, length((beside - vec3(0.43, 1.215, -0.05)) / vec3(0.062, 0.062, 0.05)));
tweed = mix(tweed, vec3(0.075, 0.036, 0.018) * (0.7 + fine * 0.6), elbow);
vec3 shirt = vec3(0.42, 0.39, 0.31) * (0.45 + grey * 7.0) * (0.75 + dirt * 0.5);
shirt *= mix(vec3(1.0), vec3(0.42, 0.32, 0.2), smoothstep(0.4, 0.62, dirt + smoothstep(1.46, 1.54, vBind.y) * 0.25));
float wale = 0.65 + 0.5 * abs(fract(vBind.x * 190.0) - 0.5) * 2.0;
vec3 corduroy = vec3(0.105, 0.07, 0.04) * wale * (0.6 + dirt * 0.8);
vec3 leather = vec3(0.06, 0.033, 0.02) * (0.5 + dirt);
float chalked = smoothstep(0.5, 0.72, fine * 0.5 + dirt * 0.6 + smoothstep(0.44, 0.58, abs(vBind.x)) * 0.3 - 0.16) * step(0.1, vBind.y);
vec3 suit = mix(mix(tweed, shirt, isShirt), corduroy, isTrousers);
suit = mix(mix(suit, leather, isShoe), vec3(0.5, 0.49, 0.46), chalked * 0.5 * (1.0 - isShoe));
vec2 pocket = vBind.xy - vec2(0.112, 1.275);
float drip = noise3(vec3(vBind.x * 150.0, 4.0, 2.0)) * 0.13;
float leak = max(smoothstep(0.036, 0.018, length(pocket) + (dirt - 0.5) * 0.06 + (fine - 0.5) * 0.03), smoothstep(0.024, 0.012, abs(pocket.x)) * step(pocket.y, 0.0) * smoothstep(0.0, 0.02, pocket.y + drip)) * step(0.0, vBind.z);
suit = mix(suit, vec3(0.07, 0.004, 0.005), leak * 0.9);
vec3 palm = mix(vec3(grey), diffuseColor.rgb, 0.4) * vec3(0.75, 0.68, 0.6);
palm = mix(palm, vec3(0.56, 0.55, 0.51), smoothstep(0.25, 0.6, fine * 0.7 + dirt * 0.4) * 0.9);
float worn = step(vBind.x, -0.622) * step(0.1085, vBind.z);
palm = mix(palm, vec3(0.13, 0.008, 0.007) * (0.5 + fine), worn * smoothstep(0.976, 0.95, vBind.y + (dirt - 0.5) * 0.03));
diffuseColor.rgb = mix(suit, palm, isHand);
`

const wornFingers = 'if (vBind.x < -0.622 && vBind.z > 0.1085 && vBind.y < 0.944 + (noise3(vBind * 260.0) - 0.5) * 0.012) discard;'

export const agedSkin = {
  vertex: FACE_WARP,
  emissive: 'totalEmissiveRadiance += vec3(0.5, 0.48, 0.42) * eyeball * smoothstep(iris, iris + 0.001, radius) * shine * 0.1;',
  last: 'outgoingLight += outgoingLight * vec3(0.5, 0.12, 0.05) * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.0) * (1.0 - eyeball);',
  color: face,
  gloss: 'roughnessFactor = mix(mix(0.5 + fine * 0.4, 0.25, max(cut, run)), 0.05, eyeball);',
  bump: `
float bumps = (fine * 0.0005 + noise3(vBind * 900.0) * 0.00012 - crease * 0.0018 + blotch * 0.0008 - cut * 0.001) * (1.0 - eyeball);
normal = normalize(mix(normal, normalize(vNormal) * faceDirection, eyeball));
${emboss}`,
}

export const professorial = {
  cut: wornFingers,
  color: cloth,
  gloss: 'roughnessFactor = mix(0.95, 0.45, max(isShoe, leak * 0.8));',
}
