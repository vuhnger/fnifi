import type * as THREE from 'three'

type DrawList = {
  _multiDrawStarts: Int32Array
  _multiDrawCounts: Int32Array
  _multiDrawCount: number
  _multiDrawBytesPerElement: number
  _indirectTexture: THREE.DataTexture
}

const MAX_GAP = 600

function joinRanges(list: DrawList, fixedCount: number) {
  const { _multiDrawStarts: starts, _multiDrawCounts: counts, _multiDrawBytesPerElement: bytes } = list
  const ids = list._indirectTexture.image.data as Uint32Array
  let last = -1
  for (let i = 0; i < list._multiDrawCount; i++) {
    const isJoined = last >= 0 && ids[i]! < fixedCount && starts[i]! / bytes - starts[last]! / bytes - counts[last]! <= MAX_GAP
    if (isJoined) counts[last] = (starts[i]! - starts[last]!) / bytes + counts[i]!
    else {
      last++
      starts[last] = starts[i]!
      counts[last] = counts[i]!
      ids[last] = ids[i]!
    }
  }
  list._multiDrawCount = last + 1
}

export function drawInRanges(batch: THREE.BatchedMesh, fixedCount: number) {
  batch.sortObjects = false
  for (const hook of ['onBeforeRender', 'onBeforeShadow'] as const) {
    const update = batch[hook] as (...values: unknown[]) => void
    batch[hook] = (...values: unknown[]) => {
      update.apply(batch, values)
      joinRanges(batch as unknown as DrawList, fixedCount)
    }
  }
}
