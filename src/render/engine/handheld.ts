import type * as THREE from 'three'

export type Move = Partial<Record<'ahead' | 'side' | 'rise' | 'turn' | 'tilt' | 'shake', number>>
export type Mount = { x: number; y: number; z: number; pitch: number; heading: number }

export function holdCamera(camera: THREE.Camera, { x, y, z, pitch, heading }: Mount, time: number, { ahead = 0, side = 0, rise = 0, turn = 0, tilt = 0, shake = 0 }: Move) {
  const sway = 1 + shake * 2
  const quick = 1 + Math.min(shake, 3)
  const wave = (speed: number, offset: number) => (Math.sin(time * speed * quick + offset) + Math.sin(time * speed * quick * 2.3 + offset * 2)) * 0.5
  camera.position.set(
    x - Math.sin(heading) * ahead + Math.cos(heading) * side,
    y + rise + wave(1.9, 1) * 0.006 * sway,
    z - Math.cos(heading) * ahead - Math.sin(heading) * side,
  )
  camera.rotation.set(pitch + tilt + wave(1.6, 2) * 0.004 * sway, heading + turn + wave(1.3, 4) * 0.005 * sway, wave(1.1, 0) * 0.004 * sway, 'YXZ')
  camera.updateMatrixWorld()
}
