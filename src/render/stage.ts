import { N8AOPostPass } from 'n8ao'
import { BlendFunction, BloomEffect, ChromaticAberrationEffect, EffectComposer, EffectPass, NoiseEffect, RenderPass, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing'
import * as THREE from 'three'
import type { Assets } from './assets.ts'
import { GradeEffect } from './grade.ts'
import { type Build, type Quality, type QualityName, buildOf, qualities } from './quality.ts'

export type { QualityName }

function cookie() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const context = canvas.getContext('2d')!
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
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function dust() {
  const count = 420
  const seeds = new Float32Array(count * 3)
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3))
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
  const points = new THREE.Points(geometry, material)
  points.frustumCulled = false
  return { points, uniforms }
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(74, 1, 0.05, 220)
  readonly torch: THREE.SpotLight
  private readonly bounce = new THREE.PointLight(0xe8d9bd, 0, 7, 1.4)
  quality: Quality
  private composer: EffectComposer | null = null
  private occlusion: N8AOPostPass | null = null
  private effects: boolean
  private readonly fog = new THREE.FogExp2(0x060707, 0)
  private readonly vignette = new VignetteEffect({ darkness: 0.78, offset: 0.2 })
  private readonly noise = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: false })
  private readonly fringe = new ChromaticAberrationEffect({ offset: new THREE.Vector2(), radialModulation: true, modulationOffset: 0.3 })
  private readonly grade = new GradeEffect()
  private readonly dust = dust()
  private readonly aim = new THREE.Quaternion()
  private readonly direction = new THREE.Vector3()
  private time = 0
  private scale = 1
  beam = 0
  throw = 12
  private iris = 210
  dread = 0

  constructor(canvas: HTMLCanvasElement, assets: Assets, name: QualityName) {
    this.quality = qualities[name]
    this.renderer = new THREE.WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false, stencil: false, depth: true })
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.info.autoReset = false
    this.scene.background = this.scene.environment = assets.night
    this.scene.backgroundIntensity = 0.25
    this.scene.environmentIntensity = 0.16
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

  wear({ effects, torch }: Build) {
    this.renderer.shadowMap.enabled = torch
    this.torch.castShadow = torch
    this.renderer.toneMapping = effects ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping
  }

  tune(name: QualityName) {
    this.quality = qualities[name]
    this.fog.density = this.quality.fog
    const { shadow } = this.torch
    if (this.quality.torch && shadow.mapSize.x !== this.quality.torch) {
      shadow.mapSize.setScalar(this.quality.torch)
      shadow.map?.dispose()
      shadow.map = null
      shadow.needsUpdate = true
    }
    if (this.quality.effects) this.occlude(name)
    this.resize()
  }

  route(effects: boolean) {
    this.effects = effects
    this.renderer.autoClear = !effects
    this.renderer.domElement.style.filter = effects ? '' : 'saturate(0.55) contrast(1.06)'
    this.resize()
  }

  private occlude(name: QualityName) {
    this.composer ??= this.compose()
    if (this.quality.occlusion && !this.occlusion) {
      this.occlusion = new N8AOPostPass(this.scene, this.camera)
      this.occlusion.configuration.aoRadius = 0.9
      this.occlusion.configuration.distanceFalloff = 0.8
      this.occlusion.configuration.intensity = 2.6
      this.occlusion.configuration.gammaCorrection = false
      this.composer.addPass(this.occlusion, 1)
    }
    if (!this.occlusion) return
    this.occlusion.enabled = this.quality.occlusion
    if (!this.quality.occlusion) return
    this.occlusion.configuration.halfRes = name === 'medium'
    this.occlusion.setQualityMode(name === 'high' ? 'Medium' : 'Low')
  }

  private compose() {
    const composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType })
    composer.addPass(new RenderPass(this.scene, this.camera))
    this.noise.blendMode.opacity.value = 0.13
    const bloom = new BloomEffect({ mipmapBlur: true, intensity: 0.5, luminanceThreshold: 0.85, luminanceSmoothing: 0.3, radius: 0.66 })
    composer.addPass(new EffectPass(this.camera, bloom, new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC })))
    composer.addPass(new EffectPass(this.camera, new SMAAEffect(), this.grade, this.vignette, this.noise))
    composer.addPass(new EffectPass(this.camera, this.fringe))
    this.renderer.autoClear = !this.effects
    return composer
  }

  compile(effects = this.effects) {
    const { renderer, scene, camera, composer } = this
    renderer.setRenderTarget(effects && composer ? composer.inputBuffer : null)
    renderer.compile(scene, camera)
    renderer.setRenderTarget(null)
    return this.linked()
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
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, this.quality.ratio) * this.scale)
    if (this.effects && this.composer) this.composer.setSize(width, height)
    else this.renderer.setSize(width, height)
    this.camera.aspect = width / height
    this.camera.fov = width < height ? 88 : 74
    this.camera.updateProjectionMatrix()
  }

  render(dt: number) {
    this.time += dt
    this.renderer.info.reset()
    this.camera.updateMatrixWorld()
    this.aim.slerp(this.camera.quaternion, 1 - Math.exp(-dt * 13))
    this.torch.position.set(0.2, -0.22, 0.06).applyQuaternion(this.camera.quaternion).add(this.camera.position)
    this.torch.target.position.copy(this.torch.position).add(this.direction.set(-0.012, 0.012, -1).applyQuaternion(this.aim))
    this.iris += (Math.min(210, 6.5 * Math.max(0.7, this.throw) ** 1.45) - this.iris) * (1 - Math.exp(-dt * 7))
    this.torch.intensity = this.beam * this.iris
    this.torch.shadow.autoUpdate = this.beam > 0
    this.bounce.intensity = this.beam * 1.3
    this.bounce.position.copy(this.camera.position).addScaledVector(this.direction, 0.9)
    this.dust.uniforms.time.value = this.time
    this.dust.uniforms.eye.value.copy(this.camera.position)
    this.dust.uniforms.beam.value = this.beam
    this.vignette.darkness = 0.78 + this.dread * 0.25
    this.noise.blendMode.opacity.value = 0.13 + this.dread * 0.25
    this.fringe.offset.setScalar(0.0006 + this.dread * 0.0035)
    this.grade.dread = this.dread
    if (this.effects && this.composer) this.composer.render(dt)
    else this.renderer.render(this.scene, this.camera)
  }

  snap() {
    this.aim.copy(this.camera.quaternion)
  }
}
