import { type BusName, muffle, type Quality, roomShare, type Trait } from './blend.ts'

export type Spot = { x: number; y: number; z: number }

export type Desk = { context: AudioContext; buses: Record<BusName, GainNode>; reverb: AudioNode | null; quality: Quality }

export type VoiceSettings = { buffer: AudioBuffer; trait: Trait; spot: Spot | null; distance: number; gain: number; rate: number; occluded: number; loop: boolean }

const FADE_SECONDS = 0.05

export class Voice {
  readonly source: AudioBufferSourceNode
  private readonly context: AudioContext
  private readonly level: GainNode
  private readonly wall: BiquadFilterNode
  private readonly panner: PannerNode | null
  private readonly send: GainNode | null
  private readonly near: number

  constructor(desk: Desk, settings: VoiceSettings, onEnd: () => void) {
    const { context, buses, reverb, quality } = desk
    const { buffer, trait, spot, distance, gain, rate, occluded, loop } = settings
    this.context = context
    this.near = trait.near
    this.source = new AudioBufferSourceNode(context, { buffer, loop, playbackRate: rate })
    this.wall = new BiquadFilterNode(context, { type: 'lowpass', frequency: muffle(occluded).cutoff, Q: 0.5 })
    this.level = new GainNode(context, { gain: loop ? 0 : gain * muffle(occluded).gain })
    this.panner = spot && new PannerNode(context, { panningModel: quality === 'high' ? 'HRTF' : 'equalpower', distanceModel: 'inverse', refDistance: trait.near, rolloffFactor: 1.35, positionX: spot.x, positionY: spot.y, positionZ: spot.z })
    this.source.connect(this.wall).connect(this.level)
    if (this.panner) this.level.connect(this.panner).connect(buses[trait.bus])
    else this.level.connect(buses[trait.bus])
    this.send = reverb && trait.bus !== 'score' ? new GainNode(context, { gain: roomShare(distance, trait.near) * 0.5 }) : null
    if (this.send && reverb) this.level.connect(this.send).connect(reverb)
    this.source.addEventListener('ended', () => {
      this.disconnect()
      onEnd()
    })
    this.source.start(0, loop ? Math.random() * buffer.duration : 0)
  }

  fade(gain: number, seconds: number) {
    const now = this.context.currentTime
    this.level.gain.cancelScheduledValues(now)
    this.level.gain.setTargetAtTime(gain, now, Math.max(0.01, seconds / 3))
  }

  place(spot: Spot, distance: number) {
    if (!this.panner) return
    this.panner.positionX.value = spot.x
    this.panner.positionY.value = spot.y
    this.panner.positionZ.value = spot.z
    if (this.send) this.send.gain.value = roomShare(distance, this.near) * 0.5
  }

  speed(rate: number) {
    this.source.playbackRate.setTargetAtTime(rate, this.context.currentTime, 0.06)
  }

  occlude(cutoff: number) {
    this.wall.frequency.setTargetAtTime(cutoff, this.context.currentTime, 0.08)
  }

  end(seconds = FADE_SECONDS) {
    this.fade(0, seconds)
    this.source.stop(this.context.currentTime + seconds * 2 + 0.02)
  }

  private disconnect() {
    for (const node of [this.source, this.wall, this.level, this.panner, this.send]) node?.disconnect()
  }
}
