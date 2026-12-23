import * as THREE from 'three'
import type { ItemKind } from '../../shared/rules.ts'

type Shape = { profile: [number, number][]; material: THREE.Material; label?: THREE.Material; labelFrom?: number; labelTo?: number; radius?: number }

function label(background: string, stripe: string, word: string) {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 128
  const context = canvas.getContext('2d')!
  context.fillStyle = background
  context.fillRect(0, 0, 512, 128)
  context.fillStyle = stripe
  context.fillRect(0, 12, 512, 8)
  context.fillRect(0, 108, 512, 8)
  context.font = 'italic 900 64px Georgia, serif'
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(word, 128, 66)
  context.fillText(word, 384, 66)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.55 })
}

const plastic = (color: number, opacity: number) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.12, transparent: true, opacity, side: THREE.DoubleSide, specularIntensity: 1, clearcoat: 0.6, depthWrite: false })

let shapes: Partial<Record<ItemKind, Shape>> | null = null

function build(): Partial<Record<ItemKind, Shape>> {
  const pet = (height: number, radius: number): [number, number][] => [
    [0, 0.004], [radius * 0.6, 0], [radius, 0.02], [radius, height * 0.3], [radius * 0.93, height * 0.34], [radius * 0.93, height * 0.58],
    [radius, height * 0.62], [radius * 0.92, height * 0.72], [radius * 0.42, height * 0.89], [radius * 0.38, height * 0.93], [radius * 0.38, height],
  ]
  return {
    bottle: { profile: pet(0.235, 0.033), material: plastic(0xbfe3df, 0.42), label: label('#b3221d', '#f3e9d2', 'Bris'), labelFrom: 0.082, labelTo: 0.135, radius: 0.0318 },
    large: { profile: pet(0.33, 0.045), material: plastic(0x4f9a63, 0.55), label: label('#e8c23a', '#1d4b2a', 'Sollys'), labelFrom: 0.115, labelTo: 0.19, radius: 0.0432 },
    can: {
      profile: [[0, 0.004], [0.022, 0], [0.0262, 0.008], [0.033, 0.018], [0.033, 0.104], [0.027, 0.114], [0.026, 0.117], [0.024, 0.113], [0, 0.112]],
      material: new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.28, metalness: 0.95 }),
      label: label('#20365f', '#e9e4d8', 'Nordpils'),
      labelFrom: 0.02,
      labelTo: 0.102,
      radius: 0.0333,
    },
    last: {
      profile: [[0, 0.004], [0.026, 0], [0.031, 0.012], [0.031, 0.125], [0.028, 0.15], [0.0135, 0.19], [0.0125, 0.225], [0.0145, 0.23], [0.0145, 0.24], [0.011, 0.24]],
      material: plastic(0x5b2f10, 0.82),
      label: label('#d9cda9', '#4a2413', '1989'),
      labelFrom: 0.045,
      labelTo: 0.105,
      radius: 0.0314,
    },
  }
}

export function createItem(kind: ItemKind): THREE.Group {
  shapes ??= build()
  const group = new THREE.Group()
  const shape = shapes[kind]
  if (!shape) return group
  const body = new THREE.Mesh(new THREE.LatheGeometry(shape.profile.map(([x, y]) => new THREE.Vector2(x, y)), 24), shape.material)
  body.castShadow = true
  group.add(body)
  if (shape.label && shape.labelFrom !== undefined && shape.labelTo !== undefined && shape.radius) {
    const height = shape.labelTo - shape.labelFrom
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(shape.radius + 0.0008, shape.radius + 0.0008, height, 24, 1, true), shape.label)
    wrap.position.y = shape.labelFrom + height / 2
    group.add(wrap)
  }
  if (kind === 'bottle' || kind === 'large') {
    const top = shape.profile[shape.profile.length - 1]
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(top[0] + 0.002, top[0] + 0.002, 0.014, 16), new THREE.MeshStandardMaterial({ color: kind === 'large' ? 0x1d4b2a : 0xb3221d, roughness: 0.5 }))
    cap.position.y = top[1]
    group.add(cap)
  }
  return group
}
