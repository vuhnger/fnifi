import { readFile } from 'node:fs/promises'
import * as THREE from 'three'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Cast } from '../../src/render/characters/character.ts'
import { type RawClips, toClips } from '../../src/render/engine/assets.ts'

const FOLDER = 'public/assets/characters'

export async function loadPantemannen(): Promise<Cast> {
  Object.assign(globalThis, { self: globalThis })
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  loader.register(() => ({ name: 'blank', loadTexture: () => Promise.resolve(new THREE.Texture()) }))
  const [{ buffer, byteOffset, byteLength }, clips] = await Promise.all([readFile(`${FOLDER}/pantemannen.glb`), readFile(`${FOLDER}/clips.json`, 'utf8')])
  const { scene } = await loader.parseAsync(buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer, '')
  return { characters: { pantemannen: scene } as unknown as Cast['characters'], clips: toClips(JSON.parse(clips) as RawClips) }
}
