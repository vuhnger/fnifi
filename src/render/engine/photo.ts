import * as THREE from 'three'

export class Photo {
  readonly aspect: number
  private readonly target: THREE.WebGLRenderTarget
  private readonly copy: THREE.FramebufferTexture
  private readonly before = new THREE.Vector4()

  constructor(width: number, height: number) {
    this.aspect = width / height
    this.target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType })
    this.copy = new THREE.FramebufferTexture(width, height)
  }

  get blank(): THREE.Texture {
    return this.copy
  }

  take(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, effects: boolean): THREE.Texture {
    const { autoUpdate } = renderer.shadowMap
    renderer.shadowMap.autoUpdate = false
    if (effects) this.expose(renderer, scene, camera)
    else this.exposeOnCanvas(renderer, scene, camera)
    renderer.shadowMap.autoUpdate = autoUpdate
    return effects ? this.target.texture : this.copy
  }

  private expose(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    renderer.setRenderTarget(this.target)
    renderer.clear()
    renderer.render(scene, camera)
    renderer.setRenderTarget(null)
  }

  private exposeOnCanvas(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const ratio = renderer.getPixelRatio()
    renderer.getViewport(this.before)
    renderer.setViewport(0, 0, this.target.width / ratio, this.target.height / ratio)
    renderer.render(scene, camera)
    renderer.copyFramebufferToTexture(this.copy)
    renderer.setViewport(this.before)
  }
}
