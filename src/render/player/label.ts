import * as THREE from 'three'

export type Label = THREE.Sprite

const NAME_HEIGHT = 2.02
const SIZE = { width: 0.9, height: 0.17 }
const ANCHOR = 1.98
const LEGIBLE = { pixels: 20, distance: 12 }
const canvasSize = new THREE.Vector2()
const position = new THREE.Vector3()

function keepLegible(label: Label, scale: number) {
  label.onBeforeRender = (renderer, _scene, camera) => {
    const distance = Math.min(LEGIBLE.distance, -label.getWorldPosition(position).applyMatrix4(camera.matrixWorldInverse).z)
    const pixelsPerMetre = (camera.projectionMatrix.elements[5] * renderer.getDrawingBufferSize(canvasSize).y) / (2 * distance)
    const size = scale * Math.max(1, LEGIBLE.pixels / (SIZE.height * pixelsPerMetre))
    label.scale.set(SIZE.width * size, SIZE.height * size, 1)
    label.updateMatrixWorld()
  }
  return label
}

export function createLabel(text: string, height = NAME_HEIGHT, scale = 1): Label {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 48
  const context = canvas.getContext('2d')!
  context.font = '500 30px "Sometype Mono Variable", monospace'
  context.textAlign = 'center'
  context.fillStyle = '#e9e4d6'
  context.strokeStyle = '#060707'
  context.lineWidth = 6
  context.lineJoin = 'round'
  context.strokeText(text, 128, 34)
  context.fillText(text, 128, 34)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0.75 }))
  label.scale.set(SIZE.width * scale, SIZE.height * scale, 1)
  label.position.y = ANCHOR
  label.center.y = 0.5 - (height - ANCHOR) / label.scale.y
  return keepLegible(label, scale)
}

export const copyName = (name: Label): Label => keepLegible(name.clone(), 1)

export function removeLabel(label: Label) {
  label.removeFromParent()
  label.material.map?.dispose()
  label.material.dispose()
}
