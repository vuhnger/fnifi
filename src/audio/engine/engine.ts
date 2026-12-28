import { clamp } from '../../../shared/common/math.ts'
import { admission, attenuation, type BusName, type Claim, muffle, nextVariant, getRenderRate, SILENCE, traits, VOICE_LIMIT } from './blend.ts'
import { type Finished, Foundry } from './foundry.ts'
import { type Job, type LoopName, loopNames, type OneShotName, oneShotNames, screamNames, type SoundName, variantCount } from './synth.ts'
import { type Spot, Voice } from './voicing.ts'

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
const SUBMERGED_HZ = 850
const SCREAM_HUSH_SECONDS = 1.2
const silencing: ReadonlySet<SoundName> = new Set(screamNames)
const first: SoundName[] = ['footstep', 'hvac', 'dread', 'heartbeat', 'pickup', 'clink', 'crinkle', 'lampBuzz', 'wind', 'breathing', 'doorCreak', 'doorLocked', 'monsterStep', 'freewheel', 'chain', 'chase', 'stingerCluster', 'scream']

function createBuffer(samples: Float32Array<ArrayBuffer>, sampleRate: number) {
  const buffer = new AudioBuffer({ length: samples.length, sampleRate, numberOfChannels: 1 })
  buffer.copyToChannel(samples, 0)
  return buffer
}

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
  private preparation: Promise<void> | null = null
  private finishPreparation = () => {}
  private outstanding = 0
  private rebalancedAt = 0
  private clearHz = CLEAR_HZ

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
    this.buses = { effects: bus(this.ears), ambience: bus(this.ears), score: bus(this.mixed), heart: bus(this.mixed) }
    this.foundry = new Foundry((finished) => this.store(finished))
  }

  resume() {
    return this.context.resume()
  }

  prepare(): Promise<void> {
    this.preparation ??= new Promise((resolve) => {
      this.finishPreparation = resolve
      const names = new Set<SoundName>([...first, ...oneShotNames, ...loopNames])
      const jobs = [...names].flatMap((name) => Array.from({ length: variantCount(name) }, (_, variant): Job => ({ name, variant, rate: getRenderRate(name) })))
      this.outstanding = jobs.length
      this.foundry.order(jobs)
    })
    return this.preparation
  }

  hasten(names: readonly SoundName[]) {
    void this.prepare()
    for (const name of [...new Set(names)].reverse()) this.foundry.hurry(name)
  }

  setVolume(volume: number) {
    this.master.gain.setTargetAtTime(clamp(volume, 0, 1), this.context.currentTime, 0.05)
  }

  hush(seconds: number) {
    this.silence(['ambience', 'score', 'heart'], seconds)
  }

  submerge(isUnder: boolean) {
    const clearHz = isUnder ? SUBMERGED_HZ : CLEAR_HZ
    if (clearHz === this.clearHz) return
    this.clearHz = clearHz
    const { currentTime } = this.context
    this.ears.frequency.cancelScheduledValues(currentTime)
    this.ears.frequency.setTargetAtTime(clearHz, currentTime, 0.05)
  }

  throb(strength: number) {
    const { currentTime } = this.context
    const { frequency } = this.ears
    frequency.cancelScheduledValues(currentTime)
    frequency.setTargetAtTime(this.clearHz * (DEAFENED_HZ / this.clearHz) ** strength, currentTime, 0.015)
    frequency.setTargetAtTime(this.clearHz, currentTime + 0.16, 0.14)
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
    if (silencing.has(name)) this.silence(['ambience', 'score'], SCREAM_HUSH_SECONDS)
    this.start({ ...sound, rate: sound.rate * (0.97 + Math.random() * 0.06) }, ready[variant], null)
  }

  playClip(name: OneShotName, samples: Float32Array<ArrayBuffer>, sampleRate: number, options: SoundOptions) {
    this.start(this.describe(name, options), createBuffer(samples, sampleRate), null)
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
        state.voice?.place(state.spot)
      },
      gain: (value, seconds = 0.2) => {
        if (value === state.gain || (value > SILENCE && Math.abs(value - state.gain) < 0.004)) return
        state.gain = value
        state.voice?.fade(this.getLevel(state), seconds)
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
        state.voice?.fade(this.getLevel(state), 0.2)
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

  private silence(names: readonly BusName[], seconds: number) {
    const { currentTime } = this.context
    for (const { gain } of names.map((name) => this.buses[name])) {
      gain.cancelScheduledValues(currentTime)
      gain.setTargetAtTime(0, currentTime, 0.05)
      gain.setTargetAtTime(1, currentTime + seconds, 0.02)
    }
  }

  private describe<Name extends SoundName>(name: Name, { x, y = this.ear.y, z, gain = 1, rate = 1, occluded = 0 }: SoundOptions) {
    return { name, spot: x === undefined || z === undefined ? null : { x, y, z }, gain, rate, occluded }
  }

  private measureDistance({ x, y, z }: Spot) {
    return Math.hypot(x - this.ear.x, y - this.ear.y, z - this.ear.z)
  }

  private getLevel({ name, gain, occluded }: Sound) {
    return gain * traits[name].gain * muffle(occluded).gain
  }

  private createClaim(sound: Sound): Claim {
    const { near, priority } = traits[sound.name]
    return { priority, loudness: this.getLevel(sound) * (sound.spot ? attenuation(this.measureDistance(sound.spot), near) : 1) }
  }

  private start(sound: Sound, buffer: AudioBuffer, owner: LoopState | null) {
    if (this.context.state !== 'running') return
    const claim = this.createClaim(sound)
    const { admit, evict } = admission(this.playing.map((entry) => entry.claim), claim, VOICE_LIMIT)
    if (!admit) return
    if (evict >= 0) this.evict(this.playing[evict])
    const { spot, rate, occluded } = sound
    const trait = traits[sound.name]
    const voice = new Voice(this.context, this.buses[trait.bus], { buffer, near: trait.near, spot, gain: sound.gain * trait.gain, rate, occluded, loop: owner !== null }, () => {
      this.playing = this.playing.filter((entry) => entry.voice !== voice)
    })
    this.playing.push({ voice, claim, owner })
    if (!owner) return
    owner.voice = voice
    voice.fade(this.getLevel(owner), 0.3)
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
    for (const entry of this.playing) if (entry.owner) entry.claim = this.createClaim(entry.owner)
    for (const loop of this.loops) {
      if (loop.voice && this.createClaim(loop).loudness < SILENCE / 2) this.detach(loop, 0.4)
      else if (!loop.voice) this.attach(loop)
    }
  }

  private store({ job, samples }: Finished) {
    this.buffers.set(job.name, [...(this.buffers.get(job.name) ?? []), createBuffer(samples, job.rate)])
    this.outstanding--
    if (this.outstanding === 0) this.finishPreparation()
  }
}
