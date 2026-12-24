import * as THREE from 'three'

export function canvasOf(width: number, height: number, settings?: CanvasRenderingContext2DSettings) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return { canvas, context: canvas.getContext('2d', settings)! }
}

export function textureOf(canvas: HTMLCanvasElement) {
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

export function tilingTextureOf(canvas: HTMLCanvasElement) {
  const texture = textureOf(canvas)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

export function drawingOf(width: number, height: number) {
  const { canvas, context } = canvasOf(width, height)
  return { context, texture: textureOf(canvas) }
}
