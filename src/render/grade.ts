import { Effect } from 'postprocessing'
import * as THREE from 'three'

const shader = `
  uniform float dread;
  uniform float beat;

  float veins(vec2 p) {
    p += sin(p.yx * 1.7 + 0.6) * 0.55;
    p += sin(p.yx * 4.3 + 2.1) * 0.21;
    p += sin(p.yx * 9.1) * 0.08;
    return pow(1.0 - abs(sin(p.x * 2.2 + p.y * 1.3)), 14.0) + 0.6 * pow(1.0 - abs(sin(p.x * 3.1 - p.y * 4.2)), 18.0);
  }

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
    float edge = smoothstep(0.12 - beat * 0.1, 0.5 - beat * 0.16, dot(away, away) * 1.6);
    color = mix(color, vec3(light * 0.9 + 0.012, light * 0.12, light * 0.08), edge * min(1.0, dread * 0.75 + beat * 0.2));
    color += vec3(0.16, 0.004, 0.006) * veins(away * 9.0) * edge * beat;
    outputColor = vec4(color, inputColor.a);
  }`

export class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', shader, { uniforms: new Map([['dread', new THREE.Uniform(0)], ['beat', new THREE.Uniform(0)]]) })
  }

  set beat(value: number) {
    this.uniforms.get('beat')!.value = value
  }

  set dread(value: number) {
    this.uniforms.get('dread')!.value = value
  }
}
