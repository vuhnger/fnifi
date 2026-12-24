import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { TAU } from '../../../shared/common/math.ts'
import { mergeByMaterial, type Part } from '../engine/geometry.ts'

const WHEEL = 0.345
const REAR = new THREE.Vector3(0, WHEEL, -0.52)
const FRONT = new THREE.Vector3(0, WHEEL, 0.6)
const CRANK = new THREE.Vector3(0, 0.29, -0.08)
const CRANK_LENGTH = 0.17
const SEAT_TOP = new THREE.Vector3(0, 0.86, -0.27)
const HEAD_LOW = new THREE.Vector3(0, 0.66, 0.42)
const HEAD_TOP = new THREE.Vector3(0, 0.88, 0.35)

function tube(from: THREE.Vector3, to: THREE.Vector3, radius: number, end = radius) {
  const length = from.distanceTo(to)
  const geometry = new THREE.CylinderGeometry(end, radius, length, 10)
  geometry.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()))
  geometry.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2)
  return geometry
}

function curve(points: THREE.Vector3[], radius: number) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 28, radius, 8)
}

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

function merge(parts: THREE.BufferGeometry[]) {
  return mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part)))
}

function wheelGeometry() {
  const rim = [new THREE.TorusGeometry(WHEEL - 0.035, 0.012, 8, 48).rotateY(Math.PI / 2), new THREE.CylinderGeometry(0.022, 0.022, 0.1, 12).rotateZ(Math.PI / 2)]
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * TAU
    const lean = angle + (i % 4 < 2 ? 0.28 : -0.28)
    const hub = at(i % 2 ? 0.035 : -0.035, Math.cos(lean) * 0.02, Math.sin(lean) * 0.02)
    rim.push(tube(hub, at(0, Math.cos(angle) * (WHEEL - 0.04), Math.sin(angle) * (WHEEL - 0.04)), 0.0013))
  }
  return merge(rim)
}

function bagGeometry(width: number, height: number, depth: number, seed: number) {
  const geometry = new THREE.IcosahedronGeometry(0.5, 5)
  const position = geometry.attributes.position
  const point = new THREE.Vector3()
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i)
    const lumps = Math.sin(point.x * 13 + seed) * Math.sin(point.y * 11 + seed * 2) * Math.sin(point.z * 12 + seed * 3)
    const folds = Math.sin(Math.atan2(point.z, point.x) * 9 + seed) * Math.max(0, point.y + 0.1) * 0.16
    const pinch = 1 - Math.max(0, point.y) ** 2 * 1.9
    const sag = 1 + Math.max(0, -point.y) * 0.25
    point.multiplyScalar(1 + lumps * 0.13 + folds)
    point.x *= pinch * sag
    point.z *= pinch * sag
    position.setXYZ(i, point.x * width, point.y * height, point.z * depth)
  }
  geometry.computeVertexNormals()
  return geometry
}

export type Bike = {
  root: THREE.Group
  lamp: THREE.Object3D
  seat: THREE.Object3D
  grips: [THREE.Object3D, THREE.Object3D]
  pedals: [THREE.Object3D, THREE.Object3D]
  roll: (distance: number, pedalling: boolean) => void
  steer: (angle: number) => void
  shine: (power: number) => void
  loot: (isLooted: boolean) => void
}

function createPaints() {
  return {
    paint: new THREE.MeshStandardMaterial({ color: 0x23382f, roughness: 0.5, metalness: 0.35 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x8c8a84, roughness: 0.42, metalness: 0.9 }),
    rust: new THREE.MeshStandardMaterial({ color: 0x5a3622, roughness: 0.88, metalness: 0.35 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 0.93 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x22150d, roughness: 0.65 }),
    plastic: new THREE.MeshStandardMaterial({ color: 0x16181a, roughness: 0.3, side: THREE.DoubleSide }),
    blue: new THREE.MeshStandardMaterial({ color: 0x1c4d86, roughness: 0.55, side: THREE.DoubleSide }),
    crateRed: new THREE.MeshStandardMaterial({ color: 0x8a1d1a, roughness: 0.6 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xfff1cf, emissive: 0xffdca0, emissiveIntensity: 0, roughness: 0.2 }),
    red: new THREE.MeshStandardMaterial({ color: 0x5c0503, emissive: 0xff1a08, emissiveIntensity: 0.9, roughness: 0.3 }),
  }
}

type Paints = ReturnType<typeof createPaints>

function add(parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

function addMarker(parent: THREE.Object3D, position: THREE.Vector3) {
  const object = new THREE.Object3D()
  object.position.copy(position)
  parent.add(object)
  return object
}

const local = (point: THREE.Vector3) => point.clone().sub(HEAD_LOW)

function addFrame(root: THREE.Group, { paint, rust, leather, red }: Paints) {
  const seatCluster = at(0, 0.72, -0.225)
  add(
    root,
    merge([
      tube(CRANK, seatCluster, 0.016),
      tube(CRANK, HEAD_LOW.clone().lerp(HEAD_TOP, 0.15), 0.019),
      tube(seatCluster.clone().lerp(CRANK, 0.12), HEAD_LOW.clone().lerp(HEAD_TOP, 0.75), 0.016),
      tube(HEAD_LOW, HEAD_TOP, 0.022),
      ...[-1, 1].flatMap((s) => [
        tube(at(s * 0.03, CRANK.y, CRANK.z - 0.03), at(s * 0.06, REAR.y, REAR.z), 0.01),
        tube(at(s * 0.02, seatCluster.y, seatCluster.z), at(s * 0.06, REAR.y, REAR.z), 0.008),
      ]),
      new THREE.TorusGeometry(WHEEL + 0.03, 0.022, 6, 30, Math.PI * 0.95).scale(1, 1, 0.4).rotateY(Math.PI / 2).rotateX(-0.28).translate(REAR.x, REAR.y, REAR.z),
    ]),
    paint,
  )
  add(
    root,
    merge([
      tube(seatCluster, SEAT_TOP, 0.013),
      ...[-0.07, 0, 0.07].map((x) => tube(at(x, 0.76, -0.34), at(x, 0.76, -0.86), 0.006)),
      ...[-0.36, -0.52, -0.68, -0.84].map((z) => tube(at(-0.075, 0.76, z), at(0.075, 0.76, z), 0.006)),
      ...[-1, 1].map((s) => tube(at(s * 0.07, 0.76, -0.74), at(s * 0.065, REAR.y, REAR.z), 0.006)),
      new THREE.BoxGeometry(0.012, 0.03, 0.48).rotateX(0.12).translate(0.062, 0.36, -0.3),
      tube(at(0.03, WHEEL, REAR.z), at(0.16, 0.02, REAR.z + 0.05), 0.007),
    ]),
    rust,
  )
  add(root, merge([new THREE.SphereGeometry(0.1, 20, 12).scale(1.05, 0.38, 1).translate(0, 0.885, -0.33), new THREE.SphereGeometry(0.05, 16, 10).scale(0.8, 0.5, 2.6).translate(0, 0.885, -0.22)]), leather)
  add(root, new THREE.BoxGeometry(0.05, 0.035, 0.02).translate(0, 0.72, -0.9), red)
}

function createWheel(position: THREE.Vector3, rim: THREE.Material, rubber: THREE.Material) {
  const wheel = new THREE.Group()
  add(wheel, wheelGeometry(), rim)
  add(wheel, new THREE.TorusGeometry(WHEEL - 0.017, 0.018, 10, 56).rotateY(Math.PI / 2), rubber)
  wheel.position.copy(position)
  return wheel
}

function addSteering(steering: THREE.Group, { paint, steel, rubber, glass }: Paints) {
  add(
    steering,
    merge([
      ...[-1, 1].map((s) => curve([local(at(s * 0.03, 0.67, 0.43)), local(at(s * 0.055, 0.5, 0.485)), local(at(s * 0.055, WHEEL, FRONT.z))], 0.01)),
      new THREE.TorusGeometry(WHEEL + 0.03, 0.022, 6, 30, Math.PI * 0.72).scale(1, 1, 0.4).rotateY(Math.PI / 2).rotateX(-0.62).translate(...local(FRONT).toArray()),
    ]),
    paint,
  )
  const bar = [at(-0.3, 1.0, 0.12), at(-0.27, 1.04, 0.24), at(-0.12, 1.04, 0.34), at(0, 1.0, 0.32), at(0.12, 1.04, 0.34), at(0.27, 1.04, 0.24), at(0.3, 1.0, 0.12)]
  add(steering, merge([tube(local(HEAD_TOP), local(at(0, 1.0, 0.32)), 0.012), curve(bar.map(local), 0.011), new THREE.SphereGeometry(0.03, 14, 8, 0, TAU, 0, Math.PI / 2).translate(...local(at(0.16, 1.05, 0.32)).toArray())]), steel)
  add(steering, merge([-1, 1].map((s) => tube(local(at(s * 0.303, 0.998, 0.11)), local(at(s * 0.276, 1.035, 0.225)), 0.017))), rubber)
  const lampAt = local(at(0, 0.9, 0.46))
  add(steering, new THREE.CylinderGeometry(0.05, 0.03, 0.09, 18).rotateX(Math.PI / 2).translate(...lampAt.toArray()), steel)
  add(steering, new THREE.CircleGeometry(0.045, 18).translate(lampAt.x, lampAt.y, lampAt.z + 0.047), glass)
  return addMarker(steering, lampAt.clone().add(at(0, 0, 0.06)))
}

function createCranks(steel: THREE.Material) {
  const cranks = new THREE.Group()
  cranks.position.copy(CRANK)
  add(
    cranks,
    merge([
      new THREE.TorusGeometry(0.085, 0.006, 6, 32).rotateY(Math.PI / 2).translate(0.05, 0, 0),
      ...[0, 1, 2, 3, 4].map((i) => tube(at(0.05, 0, 0), at(0.05, Math.cos(i * 1.2566) * 0.083, Math.sin(i * 1.2566) * 0.083), 0.005)),
      tube(at(0, 0, 0), at(0.08, 0, 0), 0.012),
      tube(at(0, 0, 0), at(-0.08, 0, 0), 0.012),
      tube(at(0.08, 0, 0), at(0.09, CRANK_LENGTH, 0), 0.009),
      tube(at(-0.08, 0, 0), at(-0.09, -CRANK_LENGTH, 0), 0.009),
    ]),
    steel,
  )
  return cranks
}

function hangBags(root: THREE.Group, loose: THREE.Group, steering: THREE.Group, { plastic, blue }: Paints) {
  const bags: [number, number, number, number, number, number, THREE.Material][] = [
    [0.24, 0.5, -0.62, 0.3, 0.62, 0.46, plastic],
    [-0.25, 0.47, -0.6, 0.32, 0.66, 0.5, plastic],
    [0.27, 0.62, -0.36, 0.2, 0.4, 0.26, blue],
  ]
  bags.forEach(([x, y, z, width, height, depth, material], index) => {
    add(material === blue ? loose : root, bagGeometry(width, height, depth, index * 2.7 + 1), material).position.set(x, y, z)
  })
  for (const s of [-1, 1]) {
    const bag = add(steering, bagGeometry(0.2, 0.42, 0.22, s * 4 + 9), s > 0 ? plastic : blue)
    bag.position.copy(local(at(s * 0.27, 0.76, 0.2)))
  }
}

function createCrateGeometry() {
  const slats: THREE.BufferGeometry[] = [new THREE.BoxGeometry(0.34, 0.012, 0.44)]
  for (const y of [0.05, 0.13, 0.21]) {
    for (const s of [-1, 1]) {
      slats.push(new THREE.BoxGeometry(0.34, 0.05, 0.012).translate(0, y, s * 0.22), new THREE.BoxGeometry(0.012, 0.05, 0.44).translate(s * 0.17, y, 0))
    }
  }
  for (const x of [-0.17, 0.17]) for (const z of [-0.22, 0.22]) slats.push(new THREE.BoxGeometry(0.022, 0.24, 0.022).translate(x, 0.12, z))
  return merge(slats)
}

type CreateBottle = (kind: 'bottle' | 'can') => THREE.Object3D

function mergeBottles(createBottle: CreateBottle, isLoose: boolean) {
  const parts: Part[] = []
  for (let i = 0; i < 12; i++) {
    if (isLoose === (i % 4 === 1)) continue
    const bottle = createBottle(i % 5 === 3 ? 'can' : 'bottle')
    bottle.position.set(-0.11 + (i % 3) * 0.11, 0.01, -0.165 + Math.floor(i / 3) * 0.11)
    bottle.rotation.set(Math.sin(i * 5) * 0.12, i, Math.cos(i * 3) * 0.12)
    bottle.updateMatrixWorld()
    bottle.traverse((mesh) => {
      if (mesh instanceof THREE.Mesh) parts.push({ geometry: mesh.geometry, material: mesh.material, matrix: mesh.matrixWorld })
    })
  }
  return mergeByMaterial(parts)
}

export function createBike(createBottle?: CreateBottle): Bike {
  const paints = createPaints()
  const root = new THREE.Group()
  addFrame(root, paints)
  const wheels = [createWheel(REAR, paints.rust, paints.rubber), createWheel(local(FRONT), paints.steel, paints.rubber)]
  const steering = new THREE.Group()
  steering.position.copy(HEAD_LOW)
  steering.add(wheels[1])
  const lamp = addSteering(steering, paints)
  const cranks = createCranks(paints.steel)
  root.add(wheels[0], steering, cranks)
  const pedals = [1, -1].map((s) => {
    const pedal = addMarker(cranks, at(s * 0.14, s * CRANK_LENGTH, 0))
    add(pedal, new THREE.BoxGeometry(0.09, 0.022, 0.085), paints.rubber)
    return pedal
  }) as [THREE.Object3D, THREE.Object3D]
  const loose = new THREE.Group()
  root.add(loose)
  hangBags(root, loose, steering, paints)

  const crate = new THREE.Group()
  crate.position.set(0, 0.77, -0.62)
  root.add(crate)
  const looseBottles = new THREE.Group()
  crate.add(looseBottles)
  add(crate, createCrateGeometry(), paints.crateRed)
  if (createBottle) {
    for (const [parent, isLoose] of [[crate, false], [looseBottles, true]] as const) {
      for (const { geometry, material } of mergeBottles(createBottle, isLoose)) add(parent, geometry, material).castShadow = false
    }
  }

  let crankAngle = 0.6
  const turnCranks = () => {
    cranks.rotation.x = crankAngle
    for (const pedal of pedals) pedal.rotation.x = -crankAngle
  }
  turnCranks()
  return {
    root,
    lamp,
    seat: addMarker(root, at(0, 0.93, -0.33)),
    grips: [addMarker(steering, local(at(0.29, 1.03, 0.16))), addMarker(steering, local(at(-0.29, 1.03, 0.16)))],
    pedals,
    roll(distance, pedalling) {
      for (const wheel of wheels) wheel.rotation.x += distance / WHEEL
      if (!pedalling) return
      crankAngle += distance / WHEEL / 2.4
      turnCranks()
    },
    steer(angle) {
      steering.rotation.y = angle
    },
    shine(power) {
      paints.glass.emissiveIntensity = power * 9
    },
    loot(isLooted) {
      loose.visible = looseBottles.visible = !isLooted
    },
  }
}
