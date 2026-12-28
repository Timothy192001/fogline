import * as THREE from 'three'
import { FLASHLIGHT as F, beamProfile, mistSlices } from '../flashlight.ts'

// Structural subset so the optional module can land independently of the host.
interface FlashlightHost {
  camera: THREE.PerspectiveCamera
  scene: THREE.Scene
  renderer: THREE.WebGLRenderer
  settings: { quality: string }
  state: { lights: THREE.Light[] }
  register(hooks: { replaces: 'flashlight'; onInit(): void; dispose(): void }): void
}

function reflector() {
  const size = 128
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2)
      const offset = (y * size + x) * 4
      data.fill(Math.round(255 * beamProfile(r)), offset, offset + 3)
      data[offset + 3] = 255
    }
  }
  const map = new THREE.DataTexture(data, size, size)
  map.minFilter = map.magFilter = THREE.LinearFilter
  map.needsUpdate = true
  return map
}

// Depth-tested cross sections accumulate up to the first opaque surface in
// one draw. Works in the direct and postfx paths without copying scene depth.
function scatter(map: THREE.Texture, low: boolean) {
  const { layers, opacity } = mistSlices(low)
  const material = new THREE.MeshBasicMaterial({
    color: 0x90c6ff, alphaMap: map, opacity, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  })
  const mist = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 32), material, layers.length)
  const matrix = new THREE.Matrix4()
  layers.forEach(({ depth, radius }, i) => {
    mist.setMatrixAt(i, matrix.makeScale(radius, radius, 1).setPosition(0, 0, -depth))
  })
  mist.raycast = () => {}
  return mist
}

export function registerBodycamModule(api: FlashlightHost): void {
  const { camera, scene, renderer, state } = api
  const low = api.settings.quality === 'low'
  const mount = new THREE.Group()
  mount.name = 'Chest flashlight'
  // Below the lens and opposite the pistol. A camera child inherits the
  // final bob, roll and recoil without integrating a second motion filter.
  mount.position.set(-0.16, -0.22, -0.08)
  mount.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1),
    new THREE.Vector3(0, 0, -F.focus).sub(mount.position).normalize())
  // Compress near-field highlights without changing exposure on the rest of the hall.
  const light = new THREE.SpotLight(F.color, F.intensity, F.range, F.angle, 0.15, 1)
  light.position.set(0, 0, 0)
  light.target.position.set(0, 0, -F.focus)
  const map = reflector()
  light.map = map
  light.shadow.camera.near = 0.05
  // Normal bias would also shift the projected map, leaking bright arcs at close range.
  light.shadow.bias = -0.00005
  light.shadow.mapSize.setScalar(api.settings.quality === 'high' ? 1024 : 512)
  light.castShadow = !low
  const mist = scatter(map, low)
  mount.add(light, light.target, mist)

  const casters: THREE.Object3D[] = []
  let enabledShadows = false
  api.register({
    replaces: 'flashlight',
    onInit() {
      camera.add(mount)
      state.lights.push(light)
      if (low) return
      enabledShadows = !renderer.shadowMap.enabled
      renderer.shadowMap.enabled = true
      // The scaffold batches its pillars, trim and walls as receivers only.
      // Leave replacement corridors and character shadow settings alone.
      scene.getObjectByName('Trial corridor')?.traverse(object => {
        if (object.receiveShadow && !object.castShadow) {
          object.castShadow = true
          casters.push(object)
        }
      })
    },
    dispose() {
      mount.removeFromParent()
      const index = state.lights.indexOf(light)
      if (index !== -1) state.lights.splice(index, 1)
      for (const object of casters) object.castShadow = false
      if (enabledShadows) renderer.shadowMap.enabled = false
      mist.dispose()
      mist.geometry.dispose()
      mist.material.dispose()
      map.dispose()
      light.dispose()
    },
  })
}
