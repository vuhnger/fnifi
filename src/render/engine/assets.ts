import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'

const surfaceNames = ['large_grey_tiles', 'concrete_floor_02', 'grey_plaster', 'brushed_concrete', 'oak_veneer_01', 'dirty_carpet', 'snow_02', 'brick_wall_006'] as const
export type SurfaceName = (typeof surfaceNames)[number]
type Surface = { map: THREE.Texture; normalMap: THREE.Texture; armMap: THREE.Texture }

export const modelNames = [
  'SchoolChair_01', 'dining_chair_02', 'round_wooden_table_01', 'sofa_02', 'sofa_03', 'modern_arm_chair_01', 'modern_coffee_table_01',
  'potted_plant_01', 'potted_plant_02', 'trashbag', 'cardboard_box_01', 'korean_fire_extinguisher_01', 'security_camera_01', 'wall_clock',
  'wooden_bookshelf_worn', 'drawer_cabinet', 'book_encyclopedia_set_01', 'metal_office_desk',
] as const
export type ModelName = (typeof modelNames)[number]

const PANE_OPACITY = 0.1

const characterNames = ['pantemannen', 'student1', 'student2', 'student3', 'student4', 'toddler'] as const
export type CharacterName = (typeof characterNames)[number]
export type ClipName = 'walk' | 'shamble' | 'run' | 'hunt' | 'idle' | 'look' | 'rage' | 'crouch' | 'sit'
type Clips = Record<ClipName, THREE.AnimationClip>

export type Assets = {
  surfaces: Record<SurfaceName, Surface>
  models: Record<ModelName, THREE.Group>
  characters: Record<CharacterName, THREE.Group>
  clips: Clips
  night: THREE.Texture
  memes: HTMLImageElement
}

export type RawClips = Record<string, { duration: number; tracks: { bone: string; path: string; times: number[]; values: number[] }[] }>

export function toClips(raw: RawClips): Clips {
  const clips = Object.entries(raw).map(([name, { duration, tracks }]) => {
    const converted = tracks.map(({ bone, path, times, values }) => {
      const target = THREE.PropertyBinding.sanitizeNodeName(bone)
      if (path === 'rotation') return new THREE.QuaternionKeyframeTrack(`${target}.quaternion`, times, values)
      const drift = values[values.length - 1] - values[2]
      const grounded = values.map((value, index) => (index % 3 === 2 ? value - (drift * times[(index - 2) / 3]) / duration : value))
      return new THREE.VectorKeyframeTrack(`${target}.position`, times, grounded)
    })
    return [name, new THREE.AnimationClip(name, duration, converted)] as const
  })
  return Object.fromEntries(clips) as Clips
}

export async function loadCast() {
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const scenes = await Promise.all(characterNames.map(async (name) => [name, (await gltf.loadAsync(`/assets/characters/${name}.glb`)).scene] as const))
  const raw = (await new THREE.FileLoader().setResponseType('json').loadAsync('/assets/characters/clips.json')) as unknown as RawClips
  return { characters: Object.fromEntries(scenes) as Record<CharacterName, THREE.Group>, clips: toClips(raw) }
}

export async function loadAssets(progress: (share: number) => void = () => undefined): Promise<Assets> {
  const manager = new THREE.LoadingManager()
  manager.onProgress = (_url, loaded, total) => progress(loaded / total)
  const gltf = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder)
  const textures = new THREE.TextureLoader(manager)

  const texture = async (path: string, color: boolean) => {
    const loaded = await textures.loadAsync(path)
    loaded.wrapS = loaded.wrapT = THREE.RepeatWrapping
    loaded.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace
    loaded.anisotropy = 8
    return loaded
  }
  const surface = async (name: SurfaceName): Promise<Surface> => {
    const [map, normalMap, armMap] = await Promise.all([
      texture(`/assets/tex/${name}_diff.webp`, true),
      texture(`/assets/tex/${name}_nor.webp`, false),
      texture(`/assets/tex/${name}_arm.webp`, false),
    ])
    return { map, normalMap, armMap }
  }
  const scene = async (path: string) => {
    const { scene: root } = await gltf.loadAsync(path)
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      object.material.forceSinglePass = true
      if (object.material.transmission > 0) Object.assign(object.material, { transmission: 0, opacity: PANE_OPACITY })
    })
    return root
  }
  const all = async <K extends string, V>(names: readonly K[], load: (name: K) => Promise<V>) =>
    Object.fromEntries(await Promise.all(names.map(async (name) => [name, await load(name)] as const))) as Record<K, V>

  const [surfaces, models, characters, raw, night, memes] = await Promise.all([
    all(surfaceNames, surface),
    all(modelNames, (name) => scene(`/assets/models/${name}.glb`)),
    all(characterNames, (name) => scene(`/assets/characters/${name}.glb`)),
    new THREE.FileLoader(manager).setResponseType('json').loadAsync('/assets/characters/clips.json') as unknown as Promise<RawClips>,
    new HDRLoader(manager).loadAsync('/assets/env/night.hdr'),
    new THREE.ImageLoader(manager).loadAsync('/assets/memes.webp'),
  ])
  night.mapping = THREE.EquirectangularReflectionMapping
  return { surfaces, models, characters, clips: toClips(raw), night, memes }
}
