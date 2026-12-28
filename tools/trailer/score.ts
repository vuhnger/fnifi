import { writeFileSync } from 'node:fs'
import { echo, level, saturate } from '../../src/audio/engine/dsp.ts'
import { hall } from '../../src/audio/engine/materials.ts'
import '../support/recordings.ts'
import { render } from '../../src/audio/engine/synth.ts'
import { type Cue, cues, CUTS, TRAILER_SECONDS } from './cues.ts'
import { HEADER_BYTES } from '../../src/audio/engine/recordings.ts'

const RATE = 48000
const BED_FADE = 0.12
const CUT_FADE = 0.015

const recordings = new Map<string, Float32Array>()

function getRecording({ sound, variant = 0 }: Cue) {
  const key = `${sound} ${variant}`
  if (!recordings.has(key)) recordings.set(key, render({ name: sound, variant, rate: RATE }))
  return recordings.get(key)!
}

function sampleAt(recording: Float32Array, place: number) {
  const index = Math.floor(place)
  const next = recording[(index + 1) % recording.length]
  return recording[index % recording.length] + (next - recording[index % recording.length]) * (place - index)
}

function layCue(channels: Float32Array[], cue: Cue) {
  const { start, gain, seconds, speed = 1, pan = 0, isReversed } = cue
  const recording = getRecording(cue)
  const length = recording.length / RATE / speed
  const cut = CUTS.find((time) => time > start) ?? TRAILER_SECONDS
  const end = Math.min(start + (seconds ?? length), cut)
  const [fadeIn, fadeOut] = seconds ? [BED_FADE, end === cut ? CUT_FADE : BED_FADE] : [0, end === cut ? CUT_FADE : 0]
  const sides = [Math.cos((pan + 1) * Math.PI / 4), Math.sin((pan + 1) * Math.PI / 4)]
  for (let i = Math.round(start * RATE); i < Math.round(end * RATE); i++) {
    const time = i / RATE
    const heard = isReversed ? length - (time - start) : time - start
    const fade = Math.min(1, fadeIn ? (time - start) / fadeIn : 1, fadeOut ? (end - time) / fadeOut : 1)
    const sample = sampleAt(recording, Math.max(0, heard) * speed * RATE) * gain * fade
    channels.forEach((channel, side) => { channel[i] += sample * sides[side] })
  }
}

function encodeWave(channels: Float32Array[]) {
  const frameBytes = channels.length * 2
  const wave = Buffer.alloc(HEADER_BYTES + channels[0].length * frameBytes)
  wave.write('RIFF', 0)
  wave.writeUInt32LE(wave.length - 8, 4)
  wave.write('WAVEfmt ', 8)
  wave.writeUInt32LE(16, 16)
  wave.writeUInt16LE(1, 20)
  wave.writeUInt16LE(channels.length, 22)
  wave.writeUInt32LE(RATE, 24)
  wave.writeUInt32LE(RATE * frameBytes, 28)
  wave.writeUInt16LE(frameBytes, 32)
  wave.writeUInt16LE(16, 34)
  wave.write('data', 36)
  wave.writeUInt32LE(wave.length - HEADER_BYTES, 40)
  channels.forEach((channel, side) => channel.forEach((sample, i) => wave.writeInt16LE(Math.round(sample * 32767), HEADER_BYTES + i * frameBytes + side * 2)))
  return wave
}

const [output] = process.argv.slice(2)
if (!output) throw new Error('usage: node tools/trailer/score.ts <file.wav>')
const channels = [0, 1].map(() => new Float32Array(Math.round(TRAILER_SECONDS * RATE)))
for (const cue of cues) layCue(channels, cue)
for (const channel of channels) level(saturate(echo(channel, RATE, hall), 1.4), 0.95)
writeFileSync(output, encodeWave(channels))
