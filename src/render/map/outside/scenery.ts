import * as THREE from 'three'
import { Batch } from '../../engine/batch.ts'
import { ease, merged, painted } from '../../oddities/pieces/shapes.ts'
import { groundHeight, LAMP_HEIGHT, type Spot, type Style, site, walk } from './site.ts'

type Point = [x: number, y: number, z: number]
type Facade = { bay: number; storey: number; width: number; share: number }

const STYLES: Record<Style, Facade & { paints: number[]; crown: number }> = {
  brick: { paints: [0x74483a], crown: 0x5e3c31, bay: 2.7, storey: 3.6, width: 0.52, share: 0.045 },
  tile: { paints: [0x74483a], crown: 0xb5b0a4, bay: 2.7, storey: 3.6, width: 0.52, share: 0.045 },
  render: { paints: [0xc3c5c1], crown: 0x34564b, bay: 2.4, storey: 3.7, width: 0.6, share: 0.06 },
  plaster: { paints: [0x8f8a80, 0xa8977a], crown: 0x6d675d, bay: 2.9, storey: 3.5, width: 0.46, share: 0.05 },
  office: { paints: [0x4c5359, 0x5f564c], crown: 0x33383d, bay: 1.8, storey: 3.7, width: 0.9, share: 0.06 },
  timber: { paints: [0xa58a4c, 0x7a2d22, 0xb9b5a8, 0x5c6b5e], crown: 0x2c2a29, bay: 2.6, storey: 2.9, width: 0.36, share: 0.14 },
}
const PLAIN = '0,0,0,0'
const GLOWING = '0,0,0,5'
const TUBE = '0,0,0,1.6'
const LAMPLIGHT = 0xffb768
const METAL = 0x22262a
const CONCRETE = 0x6b6a66
const DECK_THICKNESS = 0.9

const deckHeight = (x: number) => 7 + 5 * ease((95 - x) / 70)

export function createScenery(material: THREE.Material) {
  const batch = new Batch<string>(() => 1)
  let bays = 0

  const box = (paint: number, facade: string, x: number, y: number, z: number, width: number, height: number, depth = width) =>
    batch.box(String(paint), facade, x - width / 2, y, z - depth / 2, x + width / 2, y + height, z + depth / 2)

  const beam = (paint: number, [ax, ay, az]: Point, [bx, by, bz]: Point, width: number, height: number, facade = PLAIN) => {
    const length = Math.hypot(bx - ax, bz - az)
    const east = ((az - bz) / length) * (width / 2)
    const south = ((bx - ax) / length) * (width / 2)
    const corner = (end: number, side: number, up: number): Point => (end ? [bx + east * side, by + up, bz + south * side] : [ax + east * side, ay + up, az + south * side])
    const face = (corners: [Point, Point, Point, Point], across: number, tall: number) => batch.quad(String(paint), facade, ...corners, [0, 0, across, tall])
    face([corner(0, 1, 0), corner(1, 1, 0), corner(1, 1, height), corner(0, 1, height)], length, height)
    face([corner(1, -1, 0), corner(0, -1, 0), corner(0, -1, height), corner(1, -1, height)], length, height)
    face([corner(1, 1, 0), corner(1, -1, 0), corner(1, -1, height), corner(1, 1, height)], width, height)
    face([corner(0, -1, 0), corner(0, 1, 0), corner(0, 1, height), corner(0, -1, height)], width, height)
    face([corner(0, 1, height), corner(1, 1, height), corner(1, -1, height), corner(0, -1, height)], 0, 0)
    face([corner(0, -1, 0), corner(1, -1, 0), corner(1, 1, 0), corner(0, 1, 0)], 0, 0)
  }

  const wall = (paint: number, facade: string, [ax, az]: Spot, [bx, bz]: Spot, y0: number, y1: number, fit: [number, number, number, number]) =>
    batch.quad(String(paint), facade, [bx, y0, bz], [ax, y0, az], [ax, y1, az], [bx, y1, bz], fit)

  const cap = (paint: number, ring: Spot[], y: number, down = false) => {
    for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(ring.map(([x, z]) => new THREE.Vector2(x, z)), [])) {
      const [a, b, c] = (down ? [i, j, k] : [k, j, i]).map((index): Point => [ring[index][0], y, ring[index][1]])
      batch.quad(String(paint), PLAIN, a, b, c, c)
    }
  }

  const eachEdge = (ring: Spot[], visit: (from: Spot, to: Spot) => void) => ring.forEach((from, index) => visit(from, ring[(index + 1) % ring.length]))

  const slab = (paint: number, ring: Spot[], y0: number, y1: number) => {
    eachEdge(ring, (from, to) => wall(paint, PLAIN, from, to, y0, y1, [0, 0, 1, 1]))
    cap(paint, ring, y1)
    cap(paint, ring, y0, true)
  }

  const gable = (paint: number, ring: Spot[], y: number) => {
    let axis = new THREE.Vector2()
    eachEdge(ring, ([ax, az], [bx, bz]) => {
      const edge = new THREE.Vector2(bx - ax, bz - az)
      if (edge.length() > axis.length()) axis = edge
    })
    axis.normalize()
    const along = ring.map(([x, z]) => x * axis.x + z * axis.y)
    const across = ring.map(([x, z]) => z * axis.x - x * axis.y)
    const [u0, u1, v0, v1] = [Math.min(...along) - 0.5, Math.max(...along) + 0.5, Math.min(...across) - 0.5, Math.max(...across) + 0.5]
    const middle = (v0 + v1) / 2
    const ridge = y + Math.min(4, (v1 - v0) * 0.42)
    const at = (u: number, v: number, height: number): Point => [u * axis.x - v * axis.y, height, u * axis.y + v * axis.x]
    const color = String(paint)
    batch.quad(color, PLAIN, at(u0, v1, y), at(u1, v1, y), at(u1, middle, ridge), at(u0, middle, ridge))
    batch.quad(color, PLAIN, at(u1, v0, y), at(u0, v0, y), at(u0, middle, ridge), at(u1, middle, ridge))
    batch.quad(color, PLAIN, at(u1, v1, y), at(u1, v0, y), at(u1, middle, ridge), at(u1, middle, ridge))
    batch.quad(color, PLAIN, at(u0, v0, y), at(u0, v1, y), at(u0, middle, ridge), at(u0, middle, ridge))
  }

  const buildings = () => {
    site.buildings.forEach(({ levels, style, points }, index) => {
      const { paints, crown, bay, storey, width, share } = STYLES[style]
      const paint = paints[index % paints.length]
      const base = Math.min(...points.map(([, z]) => groundHeight(z)))
      const top = base + Math.max(levels * storey, 3) + (points.some(([, z]) => groundHeight(z) > base + 1) ? 2 : 0)
      const facade = [bay, storey, width, share].join()
      const crowned = style === 'tile' ? top - storey : top
      eachEdge(points, (from, to) => {
        const length = Math.hypot(to[0] - from[0], to[1] - from[1])
        const count = Math.round(length / bay)
        const chunk = count && levels > 1 ? facade : PLAIN
        const [left, right] = [bays * bay, (bays + count) * bay]
        bays += count
        wall(paint, chunk, from, to, base, crowned, [right, 0, left, crowned - base])
        if (crowned < top) wall(crown, chunk, from, to, crowned, top, [right, crowned - base, left, top - base])
        if (style !== 'timber') wall(crown, PLAIN, from, to, top, top + 0.7, [0, 0, 1, 1])
      })
      if (style === 'timber') gable(crown, points, top)
      else cap(crown, points, top + 0.7)
      if (levels < 4) return
      const [x, z] = points.reduce(([sumX, sumZ], [px, pz]) => [sumX + px / points.length, sumZ + pz / points.length], [0, 0])
      box(crown, PLAIN, x, top, z, 14, 4, 9)
    })
  }

  const streetLamps = () => {
    for (const [x, z] of site.lamps) {
      const y = groundHeight(z)
      box(METAL, PLAIN, x, y - 0.3, z, 0.11, LAMP_HEIGHT + 0.3)
      box(LAMPLIGHT, GLOWING, x, y + LAMP_HEIGHT, z, 0.3, 0.14)
      box(METAL, PLAIN, x, y + LAMP_HEIGHT + 0.14, z, 0.42, 0.07)
    }
  }

  const tramTrack = (points: Spot[]) => {
    const steps = walk(points, 10)
    steps.forEach(([x, z], index) => {
      if (!index) return
      const [fromX, fromZ] = steps[index - 1]
      const from: Point = [fromX, groundHeight(fromZ), fromZ]
      const to: Point = [x, groundHeight(z), z]
      const length = Math.hypot(x - fromX, z - fromZ)
      for (const side of [-0.72, 0.72]) {
        const [east, south] = [((fromZ - z) / length) * side, ((x - fromX) / length) * side]
        beam(0x4e5257, [from[0] + east, from[1] - 0.06, from[2] + south], [to[0] + east, to[1] - 0.06, to[2] + south], 0.1, 0.12)
      }
      beam(METAL, [from[0], from[1] + 5.6, from[2]], [to[0], to[1] + 5.6, to[2]], 0.03, 0.03)
      if (index % 3 === 0) {
        const [east, south] = [((fromZ - z) / length) * 2.1, ((x - fromX) / length) * 2.1]
        box(METAL, PLAIN, x + east, to[1], z + south, 0.16, 6.4)
        beam(METAL, [x + east, to[1] + 6, z + south], [x, to[1] + 6, z], 0.06, 0.06)
      }
    })
  }

  const viaduct = (points: Spot[]) => {
    const steps = walk(points, 12)
    steps.forEach(([x, z], index) => {
      const top = deckHeight(x)
      const isRaised = top - groundHeight(z) > 3
      if (index) {
        const [fromX, fromZ] = steps[index - 1]
        const thickness = isRaised ? DECK_THICKNESS : top - groundHeight(z) + 0.5
        beam(CONCRETE, [fromX, deckHeight(fromX) - thickness, fromZ], [x, top - thickness, z], 4.4, thickness)
      }
      if (isRaised) box(CONCRETE, PLAIN, x, groundHeight(z) - 0.5, z, 1, top - groundHeight(z) - DECK_THICKNESS + 0.5)
    })
  }

  const platforms = () => {
    for (const ring of site.platforms) {
      const isRaised = ring.length > 4
      const deck = isRaised ? deckHeight(ring[0][0]) + 1 : groundHeight(ring[0][1]) + 0.3
      slab(CONCRETE, ring, deck - (isRaised ? 1.2 : 0.5), deck)
      if (!isRaised) {
        const [x, z] = [(ring[0][0] + ring[2][0]) / 2, (ring[0][1] + ring[2][1]) / 2]
        for (const offset of [-3, 0, 3]) box(METAL, PLAIN, x - offset * 0.17, deck, z + offset, 0.08, 2.5)
        beam(METAL, [x - 0.6, deck + 2.5, z + 3.6], [x + 0.6, deck + 2.5, z - 3.6], 1.7, 0.12)
        beam(0xdfe8e6, [x - 0.55, deck + 2.42, z + 3.2], [x + 0.55, deck + 2.42, z - 3.2], 0.14, 0.07, TUBE)
        continue
      }
      slab(METAL, ring, deck + 3.6, deck + 3.8)
      for (const [x, z] of walk([...ring, ring[0]], 9)) {
        box(METAL, PLAIN, x, deck, z, 0.14, 3.6)
        box(0xdfe8e6, TUBE, x, deck + 3.46, z, 1.3, 0.1, 0.5)
      }
    }
  }

  const waitingTram = () => {
    const track = site.rails.filter(({ kind }) => kind === 'tram').map(({ points }) => walk(points, 3)).find((steps) => steps.some(([x, z]) => x < -44 && x > -56 && z < -80 && z > -106))
    const cars = track?.filter(([, z]) => z < -76 && z > -109)
    if (!cars) return
    const [first, last] = [cars[0], cars[cars.length - 1]]
    const y = groundHeight(first[1])
    beam(0x5c7c92, [first[0], y + 0.25, first[1]], [last[0], y + 0.25, last[1]], 2.6, 3.2, '1.7,3.2,0.86,1')
  }

  const racks = () => {
    for (const ends of site.racks) {
      for (const [x, z] of walk(ends, 1.4)) {
        box(METAL, PLAIN, x, groundHeight(z) - 0.1, z, 0.05, 0.85)
      }
      beam(METAL, [ends[0][0], 0.72, ends[0][1]], [ends[1][0], 0.72, ends[1][1]], 0.05, 0.05)
    }
  }

  buildings()
  streetLamps()
  for (const { kind, points } of site.rails) (kind === 'tram' ? tramTrack : viaduct)(points)
  platforms()
  waitingTram()
  racks()

  const parts = batch.meshes({}).map(({ mesh: { geometry }, key, chunk }) => {
    const part = painted(geometry, Number(key))
    const count = part.attributes.position.count
    const values = chunk.split(',').map(Number)
    part.setAttribute('facade', new THREE.Float32BufferAttribute(Array.from({ length: count * 4 }, (_, index) => values[index % 4]), 4))
    return part
  })
  return new THREE.Mesh(merged(parts), material)
}
