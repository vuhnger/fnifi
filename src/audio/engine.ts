import { clamp } from '../../shared/math.ts'
import { admission, attenuation, type BusName, type Claim, muffle, nextVariant, type Quality, renderRateOf, SILENCE, traits, voiceLimit } from './blend.ts'
import { type Finished, Foundry } from './foundry.ts'
import { type Job, type LoopName, loopNames, type OneShotName, oneShotNames, screamNames, type SoundName, variantCount } from './synth.ts'
import { type Spot, Voice } from './voicing.ts'

export type { Quality } from './blend.ts'
export type { LoopName, OneShotName } from './synth.ts'

export type SoundOptions = { x?: number; y?: number; z?: number; gain?: number; rate?: number; occluded?: number }

export type LoopHandle = {
  move(x: number, y: number, z: number): void
  gain(value: number, seconds?: number): void
  rate(value: number): void
  occlude(amount: number): void
  stop(seconds?: number): void
}

type Sound = { name: SoundName; spot: Spot | null; gain: number; rate: number; occluded: number }
type LoopState = Sound & { name: LoopName; voice: Voice | null }
type Playing = { voice: Voice; claim: Claim; owner: LoopState | null }

const REBALANCE_SECONDS = 0.25
const CLEAR_HZ = 20000
const DEAFENED_HZ = 600
const SCREAM_HUSH_SECONDS = 1.6
const silencing: ReadonlySet<SoundName> = new Set(screamNames)
const first: SoundName[] = ['footstep', 'hvac', 'dread', 'heartbeat', 'pickup', 'clink', 'crinkle', 'lampBuzz', 'wind', 'breathing', 'doorCreak', 'doorLocked', 'monsterStep', 'freewheel', 'chain', 'chase', 'stingerCluster', 'scream']

export class AudioEngine {
  private readonly context = new AudioContext({ latencyHint: 'balanced' })
  private readonly master: GainNode
  private readonly buses: Record<BusName, GainNode>
  private readonly mixed: DynamicsCompressorNode
  private readonly ears: BiquadFilterNode
  private readonly foundry: Foundry
  private readonly buffers = new Map<SoundName, AudioBuffer[]>()
  private readonly lastVariant = new Map<SoundName, number>()
  private readonly loops = new Set<LoopState>()
  private readonly ear: Spot = { x: 0, y: 1.6, z: 0 }
  private playing: Playing[] = []
  private response: Float32Array<ArrayBuffer>[] = []
  private reverb: ConvolverNode | null = null
  private quality: Quality = 'low'
  private preparation: Promise<void> | null = null
  private finishPreparation = () => {}
  private outstanding = 0
  private rebalancedAt = 0

  constructor(volume: number) {
    const { context } = this
    this.master = new GainNode(context, { gain: volume })
    this.mixed = new DynamicsCompressorNode(context, { threshold: -9, knee: 5, ratio: 14, attack: 0.003, release: 0.22 })
    this.mixed.connect(this.master).connect(context.destination)
    this.ears = new BiquadFilterNode(context, { type: 'lowpass', frequency: CLEAR_HZ })
    this.ears.connect(this.mixed)
    const bus = (target: AudioNode) => {
      const node = new GainNode(context)
      node.connect(target)
      return node
    }
    this.buses = { effects: bus(this.ears), ambience: bus(this.ears), score: bus(this.mixed) }
    this.foundry = new Foundry((finished) => this.store(finished))
  }

  resume() {
    return this.context.resume()
  }

  suspend() {
    return this.context.suspend()
  }

  prepare(): Promise<void> {
    this.preparation ??= new Promise((resolve) => {
      this.finishPreparation = resolve
      const names = new Set<SoundName>([...first, ...oneShotNames, ...loopNames])
      const jobs = [...names].flatMap((name) => Array.from({ length: variantCount(name) }, (_, variant): Job => ({ name, variant, rate: renderRateOf(name) })))
      const responses = [0, 1].map((variant): Job => ({ name: 'impulse', variant, rate: this.context.sampleRate }))
      this.outstanding = jobs.length + responses.length
      this.foundry.order([...responses, ...jobs])
    })
    return this.preparation
  }

  setVolume(volume: number) {
    this.master.gain.setTargetAtTime(clamp(volume, 0, 1), this.context.currentTime, 0.05)
  }

  hush(seconds: number) {
    const { currentTime } = this.context
    for (const { gain } of [this.buses.ambience, this.buses.score]) {
      gain.cancelScheduledValues(currentTime)
      gain.setTargetAtTime(0, currentTime, 0.05)
      gain.setTargetAtTime(1, currentTime + seconds, 0.02)
    }
  }

  throb(strength: number) {
    const { currentTime } = this.context
    const { frequency } = this.ears
    frequency.cancelScheduledValues(currentTime)
    frequency.setTargetAtTime(CLEAR_HZ * (DEAFENED_HZ / CLEAR_HZ) ** strength, currentTime, 0.015)
    frequency.setTargetAtTime(CLEAR_HZ, currentTime + 0.16, 0.14)
  }

  setQuality(quality: Quality) {
    if (quality === this.quality) return
    this.quality = quality
    this.refreshReverb()
    for (const { voice } of this.playing.filter(({ owner }) => owner)) voice.end()
    this.playing = this.playing.filter(({ owner }) => !owner)
    for (const loop of this.loops) loop.voice = null
    this.rebalance()
  }

  play(name: OneShotName, options: SoundOptions = {}) {
    const sound = this.describe(name, options)
    const ready = this.buffers.get(name)
    if (!ready?.length) {
      this.foundry.hurry(name)
      return
    }
    const variant = nextVariant(ready.length, this.lastVariant.get(name) ?? -1, Math.random())
    this.lastVariant.set(name, variant)
    if (silencing.has(name)) this.hush(SCREAM_HUSH_SECONDS)
    this.start({ ...sound, rate: sound.rate * (0.97 + Math.random() * 0.06) }, ready[variant], null)
  }

  loop(name: LoopName, options: SoundOptions = {}): LoopHandle {
    const state: LoopState = { ...this.describe(name, options), name, voice: null }
    this.loops.add(state)
    this.foundry.hurry(name)
    this.attach(state)
    return {
      move: (x, y, z) => {
        state.spot ??= { x, y, z }
        Object.assign(state.spot, { x, y, z })
        state.voice?.place(state.spot, this.distanceTo(state.spot))
      },
      gain: (value, seconds = 0.2) => {
        if (value === state.gain || (value > SILENCE && Math.abs(value - state.gain) < 0.004)) return
        state.gain = value
        state.voice?.fade(this.levelOf(state), seconds)
      },
      rate: (value) => {
        if (Math.abs(value - state.rate) < 0.004) return
        state.rate = value
        state.voice?.speed(value)
      },
      occlude: (amount) => {
        if (Math.abs(amount - state.occluded) < 0.01) return
        state.occluded = amount
        state.voice?.occlude(muffle(amount).cutoff)
        state.voice?.fade(this.levelOf(state), 0.2)
      },
      stop: (seconds = 0.3) => {
        this.loops.delete(state)
        this.detach(state, seconds)
      },
    }
  }

  listener(x: number, y: number, z: number, yaw: number, pitch: number) {
    Object.assign(this.ear, { x, y, z })
    const { listener, currentTime } = this.context
    const ahead = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)] as const
    const above = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)] as const
    if ('positionX' in listener) {
      listener.positionX.value = x
      listener.positionY.value = y
      listener.positionZ.value = z
      listener.forwardX.value = ahead[0]
      listener.forwardY.value = ahead[1]
      listener.forwardZ.value = ahead[2]
      listener.upX.value = above[0]
      listener.upY.value = above[1]
      listener.upZ.value = above[2]
    } else {
      const legacy = listener as AudioListener
      legacy.setPosition(x, y, z)
      legacy.setOrientation(...ahead, ...above)
    }
    if (currentTime - this.rebalancedAt > REBALANCE_SECONDS) this.rebalance()
  }

  dispose() {
    this.foundry.dispose()
    this.loops.clear()
    this.playing = []
    this.buffers.clear()
    return this.context.close()
  }

  private describe<Name extends SoundName>(name: Name, { x, y = this.ear.y, z, gain = 1, rate = 1, occluded = 0 }: SoundOptions) {
    return { name, spot: x === undefined || z === undefined ? null : { x, y, z }, gain, rate, occluded }
  }

  private distanceTo({ x, y, z }: Spot) {
    return Math.hypot(x - this.ear.x, y - this.ear.y, z - this.ear.z)
  }

  private levelOf({ name, gain, occluded }: Sound) {
    return gain * traits[name].gain * muffle(occluded).gain
  }

  private claimOf(sound: Sound): Claim {
    const { near, priority } = traits[sound.name]
    return { priority, loudness: this.levelOf(sound) * (sound.spot ? attenuation(this.distanceTo(sound.spot), near) : 1) }
  }

  private start(sound: Sound, buffer: AudioBuffer, owner: LoopState | null) {
    if (this.context.state !== 'running') return
    const claim = this.claimOf(sound)
    const { admit, evict } = admission(this.playing.map((entry) => entry.claim), claim, voiceLimit[this.quality])
    if (!admit) return
    if (evict >= 0) this.evict(this.playing[evict])
    const { spot, rate, occluded } = sound
    const trait = traits[sound.name]
    const desk = { context: this.context, buses: this.buses, reverb: this.reverb, quality: this.quality }
    const voice = new Voice(desk, { buffer, trait, spot, distance: spot ? this.distanceTo(spot) : 0, gain: sound.gain * trait.gain, rate, occluded, loop: owner !== null }, () => {
      this.playing = this.playing.filter((entry) => entry.voice !== voice)
    })
    this.playing.push({ voice, claim, owner })
    if (!owner) return
    owner.voice = voice
    voice.fade(this.levelOf(owner), 0.3)
  }

  private evict(entry: Playing) {
    entry.voice.end()
    if (entry.owner) entry.owner.voice = null
    this.playing = this.playing.filter((other) => other !== entry)
  }

  private attach(state: LoopState) {
    const [buffer] = this.buffers.get(state.name) ?? []
    if (buffer) this.start(state, buffer, state)
  }

  private detach(state: LoopState, seconds: number) {
    const { voice } = state
    if (!voice) return
    voice.end(seconds)
    state.voice = null
    this.playing = this.playing.filter((entry) => entry.voice !== voice)
  }

  private rebalance() {
    this.rebalancedAt = this.context.currentTime
    for (const entry of this.playing) if (entry.owner) entry.claim = this.claimOf(entry.owner)
    for (const loop of this.loops) {
      if (loop.voice && this.claimOf(loop).loudness < SILENCE / 2) this.detach(loop, 0.4)
      else if (!loop.voice) this.attach(loop)
    }
  }

  private store({ job, samples }: Finished) {
    if (job.name === 'impulse') {
      this.response.push(samples)
      this.refreshReverb()
    } else {
      const buffer = new AudioBuffer({ length: samples.length, sampleRate: job.rate, numberOfChannels: 1 })
      buffer.copyToChannel(samples, 0)
      this.buffers.set(job.name, [...(this.buffers.get(job.name) ?? []), buffer])
    }
    this.outstanding--
    if (this.outstanding === 0) this.finishPreparation()
  }

  private refreshReverb() {
    if (this.quality === 'low') {
      this.reverb?.disconnect()
      this.reverb = null
      return
    }
    if (this.reverb || this.response.length < 2) return
    const buffer = new AudioBuffer({ length: this.response[0].length, sampleRate: this.context.sampleRate, numberOfChannels: 2 })
    this.response.forEach((channel, index) => buffer.copyToChannel(channel, index))
    this.reverb = new ConvolverNode(this.context, { buffer })
    this.reverb.connect(this.mixed)
  }
}
