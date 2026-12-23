import * as THREE from 'three'

export function canvasOf(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return { canvas, context: canvas.getContext('2d')! }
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
