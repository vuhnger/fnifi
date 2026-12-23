import * as THREE from 'three'

export function createStudio(columns: number, rows: number) {
  const renderer = new THREE.WebGLRenderer({ antialias: true })
  renderer.setSize(innerWidth, innerHeight)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.setScissorTest(true)
  document.body.append(renderer.domElement)
  const scene = new THREE.Scene()
  scene.fog = new THREE.FogExp2(0x020303, 0.09)
  const torch = new THREE.SpotLight(0xffecd0, 1, 16, 0.42, 0.75)
  torch.castShadow = true
  torch.shadow.bias = -0.0006
  torch.shadow.mapSize.set(1024, 1024)
  scene.add(torch, torch.target, new THREE.HemisphereLight(0x2a343c, 0x080706, 0.25))
  const shell = new THREE.MeshStandardMaterial({ color: 0x8a8880, roughness: 0.8, side: THREE.BackSide })
  const hall = new THREE.Mesh(new THREE.BoxGeometry(4.7, 3.2, 30), shell)
  hall.position.y = 1.6
  hall.receiveShadow = true
  scene.add(hall)
  const camera = new THREE.PerspectiveCamera(24, 1, 0.05, 50)

  const shoot = (index: number, intensity: number) => {
    torch.position.copy(camera.position).add(new THREE.Vector3(0.14, -0.22, 0))
    torch.intensity = intensity
    const width = innerWidth / columns
    const height = innerHeight / rows
    const left = (index % columns) * width
    const bottom = (rows - 1 - Math.floor(index / columns)) * height
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    renderer.setViewport(left, bottom, width, height)
    renderer.setScissor(left, bottom, width, height)
    renderer.render(scene, camera)
  }
  return { scene, camera, torch, shoot }
}
