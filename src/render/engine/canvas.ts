import * as THREE from 'three'

export function createCanvas(width: number, height: number, settings?: CanvasRenderingContext2DSettings) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return { canvas, context: canvas.getContext('2d', settings)! }
}

export function createTexture(canvas: HTMLCanvasElement) {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

export function createTilingTexture(canvas: HTMLCanvasElement) {
  const texture = createTexture(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

export function createDrawing(width: number, height: number) {
  const { canvas, context } = createCanvas(width, height)
  return { context, texture: createTexture(canvas) }
}
