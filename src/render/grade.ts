import { Effect } from 'postprocessing'
import * as THREE from 'three'

const shader = `
  uniform float dread;

  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec3 color = inputColor.rgb;
    float light = dot(color, vec3(0.2126, 0.7152, 0.0722));
    float vivid = max(max(color.r, color.g), color.b) - min(min(color.r, color.g), color.b);
    float keep = mix(0.68, 0.92, smoothstep(0.08, 0.45, vivid)) - dread * 0.3;
    color = mix(vec3(light), color, keep);
    vec3 shade = vec3(0.86, 1.0, 0.98);
    vec3 glare = vec3(1.05, 1.0, 0.86);
    color *= mix(shade, glare, smoothstep(0.02, 0.42, light));
    color = max(color - 0.0012 - dread * 0.004, 0.0);
    color *= mix(0.92, 1.06, smoothstep(0.0, 0.2, light));
    vec2 away = uv - 0.5;
    float edge = smoothstep(0.12, 0.5, dot(away, away) * 1.6);
    color = mix(color, vec3(light * 0.9 + 0.012, light * 0.12, light * 0.08), edge * dread * 0.75);
    outputColor = vec4(color, inputColor.a);
  }`

export class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', shader, { uniforms: new Map([['dread', new THREE.Uniform(0)]]) })
  }

  set dread(value: number) {
    this.uniforms.get('dread')!.value = value
  }
}
