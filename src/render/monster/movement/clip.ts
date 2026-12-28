import * as THREE from 'three'
import type { Character } from '../../characters/character.ts'

const turn = new THREE.Quaternion()
const place = new THREE.Vector3()
const SAMPLES = 60
const starts = new WeakMap<THREE.AnimationClip, number>()

type Track = { bone: THREE.Object3D; isTurn: boolean; read: (time: number) => ArrayLike<number> }

export class Clip {
  private readonly tracks: Track[]
  private readonly duration: number
  private readonly start: number

  constructor(figure: Character, clip: THREE.AnimationClip) {
    this.duration = clip.duration
    this.tracks = clip.tracks.flatMap((track) => {
      const [name, property] = track.name.split('.')
      const bone = figure.root.getObjectByName(name)
      const { createInterpolant } = track as unknown as { createInterpolant: () => THREE.Interpolant }
      const interpolant = createInterpolant.call(track)
      return bone ? [{ bone, isTurn: property === 'quaternion', read: (time: number) => interpolant.evaluate(time) as ArrayLike<number> }] : []
    })
    this.start = starts.get(clip) ?? this.findStep(figure)
    starts.set(clip, this.start)
  }

  private findStep(figure: Character) {
    const { root } = figure
    const foot = figure.bone('L_Foot')
    let start = 0
    let furthest = -Infinity
    for (let i = 0; i < SAMPLES; i++) {
      this.poseAt(i / SAMPLES, 1)
      root.updateMatrixWorld(true)
      const { z } = root.worldToLocal(foot.getWorldPosition(place))
      if (z <= furthest) continue
      furthest = z
      start = i / SAMPLES
    }
    return start
  }

  pose(phase: number, weight: number, isWanted?: (bone: THREE.Object3D) => boolean) {
    if (weight > 0) this.poseAt(phase + this.start, weight, isWanted)
  }

  private poseAt(share: number, weight: number, isWanted: (bone: THREE.Object3D) => boolean = () => true) {
    const time = (share - Math.floor(share)) * this.duration
    for (const { bone, isTurn, read } of this.tracks) {
      if (!isWanted(bone)) continue
      const value = read(time)
      if (isTurn) bone.quaternion.slerp(turn.fromArray(value as number[]), weight)
      else bone.position.lerp(place.fromArray(value as number[]), weight)
    }
  }
}
