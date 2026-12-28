import { N8AOPostPass } from 'n8ao'
import { BlendFunction, BloomEffect, ChromaticAberrationEffect, EffectComposer, EffectPass, NoiseEffect, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing'
import * as THREE from 'three'
import { approach } from '../../../shared/common/math.ts'
import type { Assets } from './assets.ts'
import { withDepthMaterials } from './depth.ts'
import { followEye } from './displacement.ts'
import { createParticles } from './geometry.ts'
import { GradeEffect } from './grade.ts'
import type { Photo } from './photo.ts'
import { type Build, type Quality, type QualityName, buildOf, pixelRatioFor, qualities } from './quality.ts'
import { ambience } from './look.ts'
import { canvasOf, textureOf } from './canvas.ts'
import './shading.ts'

export type { QualityName }

const DUST_MOTES = 420
const AMBIENCE = { night: 0.16, camera: 2.6, space: 2.4 }
const DARKNESS = 0.065
const FOG = 0.17
const SOFT = { most: 0.35, steps: 3 }

function cookie() {
  const { canvas, context } = canvasOf(256, 256)
  context.fillStyle = '#000'
  context.fillRect(0, 0, 256, 256)
  const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 126)
  gradient.addColorStop(0, '#fff')
  gradient.addColorStop(0.22, '#efeadb')
  gradient.addColorStop(0.34, '#a39c8c')
  gradient.addColorStop(0.4, '#b4ad9b')
  gradient.addColorStop(0.62, '#4d4a42')
  gradient.addColorStop(1, '#000')
  context.fillStyle = gradient
  context.fillRect(0, 0, 256, 256)
  return textureOf(canvas)
}

function dust() {
  const uniforms = { time: { value: 0 }, eye: { value: new THREE.Vector3() }, beam: { value: 0 } }
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms,
    vertexShader: `
      uniform float time; uniform vec3 eye; uniform float beam;
      varying float shine;
      void main() {
        vec3 place = position * 6.0 + vec3(sin(time * 0.13 + position.y * 30.0), -time * 0.03, cos(time * 0.11 + position.x * 30.0)) * vec3(0.4, 1.0, 0.4);
        place = eye - 3.0 + mod(place - eye, 6.0);
        vec4 view = viewMatrix * vec4(place, 1.0);
        float cone = smoothstep(0.86, 0.98, dot(normalize(view.xyz), vec3(0.0, 0.0, -1.0)));
        shine = beam * cone * smoothstep(0.35, 0.9, -view.z) * smoothstep(3.6, 1.5, -view.z);
        gl_PointSize = clamp(5.0 / -view.z, 1.0, 5.0);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      varying float shine;
      void main() { gl_FragColor = vec4(vec3(0.55, 0.5, 0.42) * shine * smoothstep(0.5, 0.0, length(gl_PointCoord - 0.5)) * 0.5, 1.0); }`,
  })
  return { points: createParticles(DUST_MOTES, material), uniforms }
}

const plainLook = (beat: number) => `saturate(0.55) contrast(1.06) brightness(${(1 - beat * 0.15).toFixed(2)})`

export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(74, 1, 0.05, 220)
  readonly torch: THREE.SpotLight
  private readonly bounce = new THREE.PointLight(0xe8d9bd, 0, 7, 1.4)
  quality: Quality
  private readonly depth = new THREE.WebGLRenderTarget(1, 1)
  private composer: EffectComposer | null = null
  private occlusion: N8AOPostPass | null = null
  private effects: boolean
  private readonly fog = new THREE.FogExp2(0x060707, DARKNESS)
  private readonly vignette = new VignetteEffect({ darkness: 0.78, offset: 0.2 })
  private readonly noise = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false })
  private readonly fringe = new ChromaticAberrationEffect({ offset: new THREE.Vector2(), radialModulation: true, modulationOffset: 0.3 })
  private readonly grade = new GradeEffect()
  private readonly dust = dust()
  private readonly aim = new THREE.Quaternion()
  private readonly direction = new THREE.Vector3()
  private readonly drawn = new WeakSet<object>()
  private time = 0
  private scale = 1
  private sharpness = 1
  beam = 0
  throw = 12
  private iris = 210
  dread = 0
  beat = 0
  focus = 0
  daze = 0

  constructor(canvas: HTMLCanvasElement, assets: Assets, name: QualityName) {
    this.quality = qualities[name]
    this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false, stencil: false, depth: true })
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    followEye(this.renderer.shadowMap)
    this.renderer.info.autoReset = false
    const gl = this.renderer.getContext()
    this.renderer.capabilities.maxTextures = gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS)
    this.scene.background = this.scene.environment = assets.night
    this.scene.backgroundIntensity = 0.25
    this.setAmbience('night')
    this.scene.fog = this.fog

    this.torch = new THREE.SpotLight(0xfff1dc, 0, 38, 0.56, 0.6, 1.45)
    this.torch.map = cookie()
    this.torch.shadow.camera.near = 0.15
    this.torch.shadow.bias = -0.0006
    this.torch.shadow.normalBias = 0.02
    this.scene.add(this.torch, this.torch.target, this.bounce, this.camera, this.dust.points)

    this.renderer.toneMappingExposure = 1.15
    this.effects = this.quality.effects
    this.wear(buildOf(this.quality))
    this.tune(name)
    this.route(this.effects)
  }

  setAmbience(name: keyof typeof AMBIENCE) {
    this.scene.environmentIntensity = ambience.value = AMBIENCE[name]
  }

  setFog(isThick: boolean) {
    this.fog.density = isThick ? FOG : DARKNESS
    this.fog.color.setHex(isThick ? 0x262e2f : 0x060707)
  }

  wear({ effects, torch }: Build) {
    this.renderer.shadowMap.enabled = torch
    this.torch.castShadow = torch
    this.renderer.toneMapping = effects ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping
  }

  tune(name: QualityName) {
    this.quality = qualities[name]
    const { shadow } = this.torch
    if (this.quality.torch && shadow.mapSize.x !== this.quality.torch) {
      shadow.mapSize.setScalar(this.quality.torch)
      shadow.map?.dispose()
      shadow.map = null
      shadow.needsUpdate = true
    }
    this.resize()
  }

  route(effects: boolean) {
    this.effects = effects
    if (effects) this.occlude(this.getComposer())
    this.renderer.autoClear = !effects
    this.renderer.domElement.style.filter = effects ? '' : plainLook(0)
    this.resize()
  }

  private getComposer() {
    return (this.composer ??= this.compose())
  }

  private occlude(composer: EffectComposer) {
    if (this.quality.occlusion && !this.occlusion) {
      this.occlusion = new N8AOPostPass(this.scene, this.camera)
      this.occlusion.configuration.aoRadius = 0.9
      this.occlusion.configuration.distanceFalloff = 0.8
      this.occlusion.configuration.intensity = 2.6
      this.occlusion.configuration.gammaCorrection = false
      this.occlusion.configuration.transparencyAware = false
      this.occlusion.configuration.halfRes = true
      composer.addPass(this.occlusion, 1)
    }
    if (!this.occlusion) return
    this.occlusion.enabled = this.quality.occlusion
    if (!this.quality.occlusion) return
    this.occlusion.setQualityMode(this.quality === qualities.high ? 'Low' : 'Performance')
  }

  private compose() {
    const composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType })
    composer.addPass(new RenderPass(this.scene, this.camera))
    this.noise.blendMode.opacity.value = 0.13
    const bloom = new BloomEffect({ mipmapBlur: true, intensity: 0.5, luminanceThreshold: 0.85, luminanceSmoothing: 0.3, radius: 0.66 })
    composer.addPass(new EffectPass(this.camera, this.fringe, bloom, new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })))
    composer.addPass(new EffectPass(this.camera, new SMAAEffect(), this.grade, this.vignette, this.noise))
    this.renderer.autoClear = !this.effects
    return composer
  }

  compile(effects = this.effects) {
    const { renderer, scene, camera } = this
    renderer.setRenderTarget(effects ? this.getComposer().inputBuffer : null)
    renderer.compile(scene, camera)
    if (renderer.shadowMap.enabled) {
      renderer.setRenderTarget(this.depth)
      scene.fog = null
      withDepthMaterials(scene, (casters) => renderer.compile(casters, camera, scene))
      scene.fog = this.fog
    }
    renderer.setRenderTarget(null)
    return this.linked()
  }

  sampleShaders() {
    const samples = new Map<unknown, THREE.Object3D>()
    this.scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const { currentProgram } = this.renderer.properties.get(object.material) as { currentProgram?: unknown }
      if (currentProgram && !this.drawn.has(currentProgram)) samples.set(currentProgram, object)
    })
    for (const program of samples.keys()) this.drawn.add(program as object)
    return [...samples.values()]
  }

  draw(effects: boolean) {
    const { renderer, scene, camera } = this
    renderer.shadowMap.autoUpdate = false
    renderer.setRenderTarget(effects ? this.getComposer().inputBuffer : null)
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
    renderer.shadowMap.autoUpdate = true
  }

  get hasEffects() {
    return this.effects
  }

  photograph(photo: Photo, camera: THREE.Camera) {
    return photo.take(this.renderer, this.scene, camera, this.effects)
  }

  private linked() {
    const pending = [...(this.renderer.info.programs ?? [])] as (THREE.WebGLProgram & { isReady(): boolean })[]
    return new Promise<void>((resolve) => {
      const poll = () => {
        while (pending.length && pending.at(-1)!.isReady()) pending.pop()
        if (pending.length) setTimeout(poll, 30)
        else resolve()
      }
      poll()
    })
  }

  rescale(scale: number) {
    this.scale = scale
    this.resize()
  }

  resize() {
    const { innerWidth: width, innerHeight: height } = window
    this.renderer.setPixelRatio(pixelRatioFor(this.quality, width, height, devicePixelRatio) * Math.min(this.scale, this.sharpness))
    if (this.effects && this.composer) this.composer.setSize(width, height)
    else this.renderer.setSize(width, height)
    this.camera.aspect = width / height
    this.camera.fov = width < height ? 88 : 74
    this.camera.updateProjectionMatrix()
  }

  private squeeze() {
    const zoom = 1 + this.beat * 0.045 + this.focus
    if (Math.abs(zoom - this.camera.zoom) < 0.0005) return
    this.camera.zoom = zoom
    this.camera.updateProjectionMatrix()
    if (!this.effects) this.renderer.domElement.style.filter = plainLook(this.beat)
  }

  private soften() {
    const sharpness = 1 - (SOFT.most * Math.ceil(this.daze * SOFT.steps)) / SOFT.steps
    if (sharpness === this.sharpness) return
    this.sharpness = sharpness
    this.resize()
  }

  render(dt: number) {
    this.soften()
    this.time += dt
    this.renderer.info.reset()
    this.camera.updateMatrixWorld()
    this.aim.slerp(this.camera.quaternion, approach(dt, 13))
    this.torch.position.set(0.2, -0.22, 0.06).applyQuaternion(this.camera.quaternion).add(this.camera.position)
    this.torch.target.position.copy(this.torch.position).add(this.direction.set(-0.012, 0.012, -1).applyQuaternion(this.aim))
    this.iris += (this.irisFor(this.throw) - this.iris) * approach(dt, 7)
    this.torch.intensity = this.beam * this.iris
    this.torch.shadow.autoUpdate = this.beam > 0
    this.bounce.intensity = this.beam * 1.3
    this.bounce.position.copy(this.camera.position).addScaledVector(this.direction, 0.9)
    this.dust.uniforms.time.value = this.time
    this.dust.uniforms.eye.value.copy(this.camera.position)
    this.dust.uniforms.beam.value = this.beam
    this.vignette.darkness = 0.78 + this.dread * 0.25 + this.beat * 0.3
    this.noise.blendMode.opacity.value = 0.13 + this.dread * 0.25
    this.fringe.offset.setScalar(0.0006 + this.dread * 0.0035 + this.beat * 0.012 + this.daze * 0.014)
    this.grade.dread = this.dread
    this.grade.beat = this.beat
    this.squeeze()
    if (this.effects && this.composer) this.composer.render(dt)
    else this.renderer.render(this.scene, this.camera)
  }

  snap() {
    this.aim.copy(this.camera.quaternion)
    this.iris = this.irisFor(this.throw)
  }

  private irisFor(reach: number) {
    return Math.min(210, 6.5 * Math.max(0.7, reach) ** 1.45)
  }
}
