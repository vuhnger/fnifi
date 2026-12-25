import type { AudioEngine, LoopHandle } from '../engine/engine.ts'
import { type Listener, occlusionBetween, spotAbove } from '../engine/places.ts'
import type { LoopName } from '../engine/synth.ts'

export class MachineHum {
  private readonly engine: AudioEngine
  private readonly name: LoopName
  private readonly spot: Listener
  private hum: LoopHandle | null = null

  constructor(engine: AudioEngine, name: LoopName, spot: Listener) {
    this.engine = engine
    this.name = name
    this.spot = spot
  }

  update(isRunning: boolean, listener: Listener) {
    if (!isRunning) return this.end()
    this.hum ??= this.engine.loop(this.name, { ...spotAbove(this.spot, 1.1), gain: 0.8 })
    this.hum?.occlude(occlusionBetween(listener, this.spot))
  }

  end() {
    this.hum?.stop(0.08)
    this.hum = null
  }
}
