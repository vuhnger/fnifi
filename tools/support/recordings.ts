import { readFileSync } from 'node:fs'
import { openRecordings } from '../../src/audio/engine/recordings.ts'

const { buffer, byteOffset, byteLength } = readFileSync(new URL('../../public/assets/voices.wav', import.meta.url))
openRecordings(buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer)
