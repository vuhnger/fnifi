import { execFile } from 'node:child_process'
import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { homedir, type as systemName } from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'
import { Document, NodeIO, type Material } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, flatten, join, meshopt, prune, resample, simplify, textureCompress, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'
import { FloatType } from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'

const run = promisify(execFile)
const CACHE = process.env.ASSET_CACHE ?? path.join(homedir(), '.cache/fnifi-assets')
const OUT = path.resolve('public/assets')
const POLYHAVEN = 'https://api.polyhaven.com/files'
const ROCKETBOX = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets'
const FBX2GLTF = path.resolve('node_modules/fbx2gltf/bin', systemName(), 'FBX2glTF')

const TEXTURES = [
  'large_grey_tiles',
  'concrete_floor_02',
  'grey_plaster',
  'brushed_concrete',
  'oak_veneer_01',
  'dirty_carpet',
  'snow_02',
  'brick_wall_006',
]

const TEXTURE_QUALITY = { diff: 72, nor: 76, arm: 60 }
const GLASS_OPACITY = 0.08

const MODELS: Record<string, { triangles: number; texture: number }> = {
  SchoolChair_01: { triangles: 1100, texture: 512 },
  dining_chair_02: { triangles: 1200, texture: 512 },
  round_wooden_table_01: { triangles: 2500, texture: 512 },
  sofa_02: { triangles: 2700, texture: 512 },
  sofa_03: { triangles: 4000, texture: 512 },
  modern_arm_chair_01: { triangles: 4000, texture: 512 },
  modern_coffee_table_01: { triangles: 2500, texture: 512 },
  potted_plant_01: { triangles: 7000, texture: 512 },
  potted_plant_02: { triangles: 7000, texture: 512 },
  trashbag: { triangles: 2000, texture: 512 },
  cardboard_box_01: { triangles: 1500, texture: 512 },
  korean_fire_extinguisher_01: { triangles: 4000, texture: 512 },
  security_camera_01: { triangles: 3500, texture: 512 },
  wall_clock: { triangles: 2500, texture: 512 },
  wooden_bookshelf_worn: { triangles: 3000, texture: 512 },
  drawer_cabinet: { triangles: 3000, texture: 512 },
  book_encyclopedia_set_01: { triangles: 3500, texture: 512 },
  metal_office_desk: { triangles: 3500, texture: 512 },
}

const HDRI = 'dikhololo_night'

const CHARACTERS: Record<string, { source: string; texture: number; group?: 'Children' }> = {
  pantemannen: { source: 'Male_Adult_03', texture: 1024 },
  student1: { source: 'Male_Adult_10', texture: 512 },
  student2: { source: 'Female_Adult_01', texture: 512 },
  student3: { source: 'Male_Adult_17', texture: 512 },
  student4: { source: 'Female_Adult_05', texture: 512 },
  toddler: { source: 'Male_Child_01', texture: 512, group: 'Children' },
}

const CLIPS: Record<string, string> = {
  walk: 'xy/m_walk_neutral_01',
  shamble: 'xy/m_walk_bruised',
  run: 'xy/m_run_fast_01',
  hunt: 'xy/m_run_injured',
  idle: 'static/m_idle_breathe_01',
  look: 'static/m_idle_look_around_01',
  rage: 'static/m_idle_angry_02',
  crouch: 'static/m_crouch_idle',
  sit: 'static/m_sit_chair_breathe_01',
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
})

async function exists(file: string) {
  return access(file).then(() => true, () => false)
}

async function download(url: string): Promise<string> {
  const extension = path.extname(new URL(url).pathname)
  const target = path.join(CACHE, createHash('sha1').update(url).digest('hex') + extension)
  if (await exists(target)) return target
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(60_000), headers: { 'user-agent': 'asset-builder' } })
      if (!response.ok) throw new Error(`${response.status} for ${url}`)
      await writeFile(target, Buffer.from(await response.arrayBuffer()))
      return target
    } catch (error) {
      if (attempt >= 3) throw error
      await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt))
    }
  }
}

async function manifest(name: string) {
  return JSON.parse(await readFile(await download(`${POLYHAVEN}/${name}?v=.json`), 'utf8'))
}

async function buildTexture(name: string) {
  const files = await manifest(name)
  const maps = { diff: files.Diffuse, nor: files.nor_gl, arm: files.arm }
  await Promise.all(
    Object.entries(maps).map(async ([suffix, entry]) => {
      const source = await download(entry['1k'].jpg.url)
      await sharp(source).webp({ quality: TEXTURE_QUALITY[suffix as keyof typeof maps] }).toFile(path.join(OUT, 'tex', `${name}_${suffix}.webp`))
    }),
  )
}

async function buildModel(name: string) {
  const target = MODELS[name]
  const files = await manifest(name)
  const entry = files.gltf['1k'].gltf
  const json = JSON.parse(await readFile(await download(entry.url), 'utf8'))
  const resources: Record<string, Uint8Array<ArrayBuffer>> = {}
  await Promise.all(
    Object.entries<{ url: string }>(entry.include).map(async ([key, file]) => {
      resources[key] = new Uint8Array(await readFile(await download(file.url)))
    }),
  )
  const document = await io.readJSON({ json, resources })
  const triangles = countTriangles(document)
  clearGlass(document)
  await document.transform(
    dedup(),
    flatten(),
    join(),
    weld(),
    simplify({ simplifier: MeshoptSimplifier, ratio: Math.min(1, target.triangles / triangles), error: 0.02 }),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [target.texture, target.texture], quality: 80 }),
    prune(),
    meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
  )
  await io.write(path.join(OUT, 'models', `${name}.glb`), document)
  console.log(name, triangles, '->', countTriangles(document))
}

function clearGlass(document: Document) {
  for (const material of document.getRoot().listMaterials()) {
    if (!material.getExtension('KHR_materials_transmission')) continue
    const [red, green, blue] = material.getBaseColorFactor()
    material.setExtension('KHR_materials_transmission', null).setDoubleSided(false).setBaseColorFactor([red, green, blue, GLASS_OPACITY])
  }
}

function countTriangles(document: Document) {
  let total = 0
  for (const mesh of document.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) total += (primitive.getIndices()?.getCount() ?? 0) / 3
  }
  return total
}

function decodeTga(buffer: Buffer) {
  const type = buffer[2]
  const width = buffer.readUInt16LE(12)
  const height = buffer.readUInt16LE(14)
  const channels = buffer[16] / 8
  const topDown = (buffer[17] & 0x20) !== 0
  if (type !== 2 && type !== 10) throw new Error(`Unsupported TGA type ${type}`)
  const pixels = Buffer.alloc(width * height * channels)
  let source = 18 + buffer[0]
  if (type === 2) {
    buffer.copy(pixels, 0, source, source + pixels.length)
  } else {
    let target = 0
    while (target < pixels.length) {
      const header = buffer[source++]
      const count = (header & 0x7f) + 1
      if (header & 0x80) {
        for (let i = 0; i < count; i++) target += buffer.copy(pixels, target, source, source + channels)
        source += channels
      } else {
        target += buffer.copy(pixels, target, source, source + count * channels)
        source += count * channels
      }
    }
  }
  for (let i = 0; i < pixels.length; i += channels) {
    const blue = pixels[i]
    pixels[i] = pixels[i + 2]
    pixels[i + 2] = blue
  }
  const image = sharp(pixels, { raw: { width, height, channels: channels as 3 | 4 } })
  return topDown ? image : image.flip()
}

function halveHdr(source: Buffer<ArrayBuffer>) {
  const { width = 0, height = 0, data = [] } = new HDRLoader().setDataType(FloatType).parse(source.buffer.slice(source.byteOffset, source.byteOffset + source.length))
  const [columns, rows] = [width / 2, height / 2]
  const pixels = Buffer.alloc(columns * rows * 4)
  for (let i = 0; i < columns * rows; i++) {
    const corner = (Math.floor(i / columns) * 2 * width + (i % columns) * 2) * 4
    const color = [0, 1, 2].map((channel) => [0, 4, width * 4, width * 4 + 4].reduce((sum, offset) => sum + data[corner + offset + channel], 0) / 4)
    const exponent = Math.ceil(Math.log2(Math.max(...color, 1e-9)) + 1e-6)
    pixels.set([...color.map((value) => Math.min(255, Math.floor((value * 256) / 2 ** exponent))), exponent + 128], i * 4)
  }
  return Buffer.concat([Buffer.from(`#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y ${rows} +X ${columns}\n`), pixels])
}

async function toGltf(fbx: string) {
  const output = fbx.replace(/\.fbx$/, '.glb')
  if (!(await exists(output))) await run(FBX2GLTF, ['--binary', '--anim-framerate', 'bake30', '--input', fbx, '--output', output], { timeout: 60_000 })
  return io.read(output)
}

async function buildCharacter(name: string) {
  const { source, texture, group = 'Adults' } = CHARACTERS[name]
  const base = `${ROCKETBOX}/Avatars/${group}/${source}`
  const listing = JSON.parse(
    await readFile(await download('https://api.github.com/repos/microsoft/Microsoft-Rocketbox/git/trees/master?recursive=1&v=.json'), 'utf8'),
  )
  const files: string[] = listing.tree
    .map((entry: { path: string }) => entry.path)
    .filter((entry: string) => entry.startsWith(`Assets/Avatars/${group}/${source}/Textures/`) && entry.endsWith('.tga'))
  const document = await toGltf(await download(`${base}/Export/${source}.fbx`))
  for (const existing of document.getRoot().listTextures()) existing.dispose()
  for (const animation of document.getRoot().listAnimations()) animation.dispose()
  for (const node of document.getRoot().listNodes()) node.setName(node.getName().replace(/^Bip02/, 'Bip01'))

  const load = async (part: string, map: string) => {
    const file = files.find((entry) => entry.endsWith(`_${part}_${map}.tga`))
    if (!file) return null
    const local = await download(`${ROCKETBOX}/${file.replace('Assets/', '')}`)
    const image = await decodeTga(await readFile(local)).resize(texture, texture).webp({ quality: 84 }).toBuffer()
    return document.createTexture(`${part}_${map}`).setMimeType('image/webp').setImage(new Uint8Array(image))
  }

  for (const material of document.getRoot().listMaterials()) {
    const part = getPart(material)
    const color = await load(part, 'color')
    const normal = await load(part, 'normal')
    material.setBaseColorTexture(color).setBaseColorFactor([1, 1, 1, 1]).setMetallicFactor(0).setRoughnessFactor(part === 'head' ? 0.62 : 0.88)
    if (normal) material.setNormalTexture(normal)
    if (part === 'opacity') material.setAlphaMode('MASK').setAlphaCutoff(0.4).setDoubleSided(true)
    material.setName(part)
  }
  await document.transform(prune(), meshopt({ encoder: MeshoptEncoder, level: 'medium' }))
  await io.write(path.join(OUT, 'characters', `${name}.glb`), document)
  console.log(name, countTriangles(document), 'triangles', document.getRoot().listSkins()[0]?.listJoints().length, 'joints')
}

function getPart(material: Material) {
  const name = material.getName().toLowerCase()
  if (name.includes('head')) return 'head'
  if (name.includes('opacity') || name.includes('hair')) return 'opacity'
  return 'body'
}

async function buildClips() {
  const clips: Record<string, { duration: number; tracks: { bone: string; path: string; times: number[]; values: number[] }[] }> = {}
  await Promise.all(
    Object.entries(CLIPS).map(async ([name, file]) => {
      const document = await toGltf(await download(`${ROCKETBOX}/Animations/all_animations_max_motextr_${file}.max.fbx`))
      await document.transform(resample())
      const animation = document.getRoot().listAnimations()[0]
      const tracks = animation.listChannels().flatMap((channel) => {
        const bone = channel.getTargetNode()?.getName() ?? ''
        const target = channel.getTargetPath() ?? ''
        const root = bone === 'Bip01'
        if (!bone.startsWith('Bip01') || (target !== 'rotation' && !(root && target === 'translation'))) return []
        if (/Nub|Footsteps|Finger[1-4]\d|Eye|Brow|Lip|Cheek|Jaw|Tongue|Mouth|Lid/i.test(bone)) return []
        const sampler = channel.getSampler()!
        const round = (value: number) => Math.round(value * 1e4) / 1e4
        return [{ bone, path: target, times: Array.from(sampler.getInput()!.getArray()!, round), values: Array.from(sampler.getOutput()!.getArray()!, round) }]
      })
      const duration = Math.max(...tracks.map((track) => track.times.at(-1)!))
      clips[name] = { duration, tracks }
      console.log('clip', name, duration, tracks.length)
    }),
  )
  await writeFile(path.join(OUT, 'characters', 'clips.json'), JSON.stringify(clips))
}

await MeshoptSimplifier.ready
await MeshoptEncoder.ready
await Promise.all([CACHE, ...['tex', 'models', 'characters', 'env'].map((dir) => path.join(OUT, dir))].map((dir) => mkdir(dir, { recursive: true })))

const wanted = new Set(process.argv.slice(2))
const selected = (kind: string) => wanted.size === 0 || wanted.has(kind)
if (selected('textures')) await Promise.all(TEXTURES.map(buildTexture))
if (selected('models')) await Promise.all(Object.keys(MODELS).map(buildModel))
if (selected('env')) {
  const files = await manifest(HDRI)
  await writeFile(path.join(OUT, 'env', 'night.hdr'), halveHdr(await readFile(await download(files.hdri['1k'].hdr.url))))
}
for (const name of Object.keys(CHARACTERS)) if (selected('characters') || wanted.has(name)) await buildCharacter(name)
if (selected('clips')) await buildClips()
