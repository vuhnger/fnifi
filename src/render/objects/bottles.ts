import * as THREE from 'three'
import type { ItemKind } from '../../../shared/game/rules.ts'
import { canvasOf, textureOf } from '../engine/canvas.ts'
import { createInstantCamera } from './instantCamera.ts'
import { createLaptop } from './laptops.ts'
import { createAccessCard } from './accessCard.ts'
import { createSocks } from './socks.ts'
import { createUvLamp } from './uvLamp.ts'

type Shape = { profile: [number, number][]; material: THREE.Material; label?: THREE.Material; labelFrom?: number; labelTo?: number; radius?: number; foil?: [number, number][] }

function label(background: string, stripe: string, word: string) {
  const { canvas, context } = canvasOf(512, 128)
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
  return new THREE.MeshStandardMaterial({ map: textureOf(canvas), roughness: 0.55 })
}

const plastic = (color: number, opacity: number) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.12, transparent: true, opacity, side: THREE.DoubleSide, specularIntensity: 1, clearcoat: 0.6, depthWrite: false, forceSinglePass: true })

let shapes: Partial<Record<ItemKind, Shape>> | null = null

function build(): Partial<Record<ItemKind, Shape>> {
  const pet = (height: number, radius: number): [number, number][] => [
    [0, 0.004], [radius * 0.6, 0], [radius, 0.02], [radius, height * 0.3], [radius * 0.93, height * 0.34], [radius * 0.93, height * 0.58],
    [radius, height * 0.62], [radius * 0.92, height * 0.72], [radius * 0.42, height * 0.89], [radius * 0.38, height * 0.93], [radius * 0.38, height],
  ]
  const tin = new THREE.MeshStandardMaterial({ color: 0xb9bcc0, roughness: 0.28, metalness: 0.95 })
  return {
    bottle: { profile: pet(0.235, 0.033), material: plastic(0xbfe3df, 0.42), label: label('#b3221d', '#f3e9d2', 'Bris'), labelFrom: 0.082, labelTo: 0.135, radius: 0.0318 },
    large: { profile: pet(0.33, 0.045), material: plastic(0x4f9a63, 0.55), label: label('#e8c23a', '#1d4b2a', 'Sollys'), labelFrom: 0.115, labelTo: 0.19, radius: 0.0432 },
    can: {
      profile: [[0, 0.004], [0.022, 0], [0.0262, 0.008], [0.033, 0.018], [0.033, 0.104], [0.027, 0.114], [0.026, 0.117], [0.024, 0.113], [0, 0.112]],
      material: tin,
      label: label('#20365f', '#e9e4d8', 'Nordpils'),
      labelFrom: 0.02,
      labelTo: 0.102,
      radius: 0.0333,
    },
    drink: {
      profile: [[0, 0.004], [0.019, 0], [0.0225, 0.007], [0.0267, 0.016], [0.0267, 0.118], [0.0235, 0.129], [0.0245, 0.134], [0.022, 0.13], [0, 0.129]],
      material: tin,
      label: label('#16181a', '#d9e021', 'Våken'),
      labelFrom: 0.018,
      labelTo: 0.116,
      radius: 0.027,
    },
    cava: {
      profile: [[0, 0.012], [0.03, 0.002], [0.04, 0], [0.0435, 0.008], [0.0435, 0.14], [0.0405, 0.165], [0.033, 0.192], [0.0225, 0.222], [0.0165, 0.25], [0.0148, 0.29]],
      material: new THREE.MeshPhysicalMaterial({ color: 0x0b140c, roughness: 0.16, clearcoat: 0.7 }),
      label: label('#dcd3ba', '#6d5420', 'Cava'),
      labelFrom: 0.045,
      labelTo: 0.115,
      radius: 0.0436,
      foil: [[0.0228, 0.2225], [0.0174, 0.25], [0.0162, 0.283], [0.0182, 0.286], [0.0182, 0.293], [0.0162, 0.296], [0.0172, 0.306], [0.0165, 0.316], [0.01, 0.321], [0, 0.322]],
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

function batteries() {
  const group = new THREE.Group()
  const wrap = label('#c98a1b', '#15120c', 'VOLT')
  const metal = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, roughness: 0.3, metalness: 0.9 })
  for (const x of [-0.019, 0.019]) {
    const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 0.056, 20), wrap)
    shell.position.set(x, 0.029, 0)
    shell.castShadow = true
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.005, 12), metal)
    pole.position.set(x, 0.0595, 0)
    group.add(shell, pole)
  }
  return group
}

let paper: THREE.Material | null = null

function sheet() {
  if (!paper) {
    const { canvas, context } = canvasOf(256, 362)
    context.fillStyle = '#d8cfb4'
    context.fillRect(0, 0, 256, 362)
    context.strokeStyle = '#2b2a35'
    context.lineWidth = 2
    for (let row = 0; row < 14; row++) {
      context.beginPath()
      const length = row % 5 === 4 ? 110 : 205
      for (let x = 24; x < 24 + length; x += 4) context.lineTo(x, 38 + row * 21 + Math.sin(x * 0.9 + row * 7) * 4 * Math.sin(x * 0.13 + row))
      context.stroke()
    }
    const map = textureOf(canvas)
    paper = new THREE.MeshStandardMaterial({ map, roughness: 0.95, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.012 })
  }
  const geometry = new THREE.PlaneGeometry(0.21, 0.297, 6, 8).rotateX(-Math.PI / 2)
  const position = geometry.attributes.position
  for (let i = 0; i < position.count; i++) position.setY(i, 0.004 + (position.getX(i) * position.getX(i) + position.getZ(i) * position.getZ(i) * 0.5) * 0.7)
  geometry.computeVertexNormals()
  const page = new THREE.Mesh(geometry, paper)
  page.castShadow = true
  const group = new THREE.Group()
  group.add(page)
  return group
}

const latheOf = (profile: [number, number][]) => new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 24)

export function createItem(kind: ItemKind): THREE.Group {
  if (kind === 'battery') return batteries()
  if (kind === 'note') return sheet()
  if (kind === 'socks') return createSocks()
  if (kind === 'card') return createAccessCard()
  if (kind === 'laptop') return createLaptop(false)
  if (kind === 'camera') return createInstantCamera()
  if (kind === 'uvLamp') return createUvLamp()
  shapes ??= build()
  const group = new THREE.Group()
  const shape = shapes[kind]
  if (!shape) return group
  const body = new THREE.Mesh(latheOf(shape.profile), shape.material)
  body.castShadow = true
  group.add(body)
  if (shape.label && shape.labelFrom !== undefined && shape.labelTo !== undefined && shape.radius) {
    const height = shape.labelTo - shape.labelFrom
    const wrap = new THREE.Mesh(new THREE.CylinderGeometry(shape.radius + 0.0008, shape.radius + 0.0008, height, 24, 1, true), shape.label)
    wrap.position.y = shape.labelFrom + height / 2
    group.add(wrap)
  }
  if (shape.foil) group.add(new THREE.Mesh(latheOf(shape.foil), new THREE.MeshStandardMaterial({ color: 0xa98235, roughness: 0.38, metalness: 0.9 })))
  if (kind === 'bottle' || kind === 'large') {
    const top = shape.profile[shape.profile.length - 1]
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(top[0] + 0.002, top[0] + 0.002, 0.014, 16), new THREE.MeshStandardMaterial({ color: kind === 'large' ? 0x1d4b2a : 0xb3221d, roughness: 0.5 }))
    cap.position.y = top[1]
    group.add(cap)
  }
  return group
}
