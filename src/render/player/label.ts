import * as THREE from 'three'

export type Label = THREE.Sprite

export const NAME_HEIGHT = 2.02

export function createLabel(text: string, height: number, scale = 1): Label {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 48
  const context = canvas.getContext('2d')!
  context.font = '500 30px "Sometype Mono Variable", monospace'
  context.textAlign = 'center'
  context.fillStyle = '#e9e4d6'
  context.fillText(text, 128, 34)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0.75 }))
  label.scale.set(0.9 * scale, 0.17 * scale, 1)
  label.position.y = height
  return label
}

export function removeLabel(label: Label) {
  label.removeFromParent()
  label.material.map?.dispose()
  label.material.dispose()
}
