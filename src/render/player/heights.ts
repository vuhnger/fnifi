import * as THREE from 'three'

const a = new THREE.Vector3()
const b = new THREE.Vector3()
const c = new THREE.Vector3()

export function measureHeights(mesh: THREE.SkinnedMesh, width: number, height: number) {
  const heights = new Float32Array(width * height).fill(-1)
  const { position, uv } = mesh.geometry.attributes
  const index = mesh.geometry.index
  const count = index ? index.count : position.count
  const vertex = (i: number) => (index ? index.getX(i) : i)
  mesh.updateWorldMatrix(true, false)
  for (let i = 0; i < count; i += 3) {
    const [first, second, third] = [vertex(i), vertex(i + 1), vertex(i + 2)]
    const ys = [first, second, third].map((j) => mesh.getVertexPosition(j, a).applyMatrix4(mesh.matrixWorld).y)
    a.set(uv.getX(first) * width, uv.getY(first) * height, ys[0])
    b.set(uv.getX(second) * width, uv.getY(second) * height, ys[1])
    c.set(uv.getX(third) * width, uv.getY(third) * height, ys[2])
    fill(heights, width, height)
  }
  return heights
}

function fill(heights: Float32Array, width: number, height: number) {
  const area = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)
  if (Math.abs(area) < 1e-9) return
  const left = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)))
  const right = Math.min(width - 1, Math.ceil(Math.max(a.x, b.x, c.x)))
  const top = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)))
  const bottom = Math.min(height - 1, Math.ceil(Math.max(a.y, b.y, c.y)))
  for (let y = top; y <= bottom; y++) {
    for (let x = left; x <= right; x++) {
      const u = ((b.x - x - 0.5) * (c.y - y - 0.5) - (c.x - x - 0.5) * (b.y - y - 0.5)) / area
      const v = ((c.x - x - 0.5) * (a.y - y - 0.5) - (a.x - x - 0.5) * (c.y - y - 0.5)) / area
      if (u < -0.01 || v < -0.01 || u + v > 1.01) continue
      heights[y * width + x] = u * a.z + v * b.z + (1 - u - v) * c.z
    }
  }
}
