import * as THREE from 'three'
import { sconceGeometry } from '../sconce.ts'
import { HALL, LAMPS, buildAsylum, confine, decayNoise, flicker, type Surface } from '../asylum.ts'
import { asylumMaterials } from '../asylumMaterials.ts'

// Structural subset of the trial registry, so this file builds without it.
interface AsylumState {
  time: number
  player: { position: THREE.Vector3; velocity: THREE.Vector3; speed: number; stride: number }
  lights: THREE.Light[]
}

interface AsylumHooks {
  order: number
  replaces?: 'corridor'
  onInit(): void
  onUpdate(dt: number, state: AsylumState): void
  dispose(): void
}

interface AsylumHost {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  settings: { quality: string }
  reducedMotion: boolean
  state: AsylumState
  register(hooks: AsylumHooks): void
}

const LAMP_COLOR = 0xffbf78

async function loadMaps(quality: string, anisotropy: number) {
  const base = `${import.meta.env.BASE_URL}blight/textures/${quality === 'low' ? 'low' : 'medium'}/`
  const loader = new THREE.TextureLoader()
  const files = ['plaster_col', 'plaster_nrm', 'timber_col', 'timber_nrm'] as const
  const results = await Promise.allSettled(files.map(file => loader.loadAsync(`${base}${file}.webp`)))
  const maps = results.flatMap(r => r.status === 'fulfilled' ? [r.value] : [])
  const failed = results.find(r => r.status === 'rejected')
  if (failed) {
    maps.forEach(map => map.dispose())
    throw failed.reason
  }
  maps.forEach((map, i) => {
    map.wrapS = map.wrapT = THREE.RepeatWrapping
    map.colorSpace = files[i].endsWith('_col') ? THREE.SRGBColorSpace : THREE.NoColorSpace
    map.anisotropy = anisotropy
    // UVs are in metres: plaster repeats every 2.4, the timber grain every 1.1.
    map.repeat.setScalar(i < 2 ? 1 / 2.4 : 1 / 1.1)
  })
  const [plaster, plasterNormal, timber, timberNormal] = maps
  return { plaster, plasterNormal, timber, timberNormal }
}

function build(maps: Awaited<ReturnType<typeof loadMaps>>) {
  const side = 256
  const noise = new THREE.DataTexture(decayNoise(side), side, side)
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping
  noise.magFilter = THREE.LinearFilter
  noise.minFilter = THREE.LinearMipmapLinearFilter
  noise.generateMipmaps = true
  noise.needsUpdate = true

  const root = new THREE.Group()
  root.name = 'Asylum corridor'
  const materials = asylumMaterials(maps, noise)
  for (const [surface, sheet] of buildAsylum()) {
    const geometry = new THREE.BufferGeometry()
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]] as const) {
      geometry.setAttribute(name, new THREE.Float32BufferAttribute(sheet[name], size))
    }
    geometry.setIndex(sheet.index)
    const mesh = new THREE.Mesh(geometry, materials[surface])
    mesh.name = `Asylum ${surface}`
    mesh.receiveShadow = true
    // Nothing is above the ceiling or below the floor to be shaded by them.
    mesh.castShadow = !(['floor', 'ceiling', 'paper'] as Surface[]).includes(surface)
    root.add(mesh)
  }

  const data = sconceGeometry()
  const shade = new THREE.BufferGeometry()
  shade.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3))
  shade.setAttribute('color', new THREE.Float32BufferAttribute(data.color, 3))
  shade.setIndex(data.index)
  const lamps = LAMPS.map(({ side, z, power, faulty }) => {
    const glow = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })
    const mesh = new THREE.Mesh(shade, glow)
    mesh.position.set(side * (HALL.wall - 0.32), 2.13, z)
    const light = new THREE.PointLight(LAMP_COLOR, power, 4.2, 2)
    light.position.copy(mesh.position)
    root.add(mesh, light)
    return { glow, light, power, faulty }
  })
  return {
    root, lamps,
    dispose() {
      root.traverse(o => { if (o instanceof THREE.Mesh && o.geometry !== shade) o.geometry.dispose() })
      shade.dispose()
      for (const m of Object.values(materials)) m.dispose()
      for (const l of lamps) { l.glow.dispose(); l.light.dispose() }
      for (const map of Object.values(maps)) map.dispose()
      noise.dispose()
    },
  }
}

export function registerBodycamModule(api: AsylumHost): void {
  const { scene, camera, renderer, state, settings, reducedMotion } = api
  let asylum: ReturnType<typeof build> | undefined
  let disposed = false

  async function load() {
    const maps = await loadMaps(settings.quality, Math.min(settings.quality === 'low' ? 2 : 8, renderer.capabilities.getMaxAnisotropy()))
    if (disposed) return Object.values(maps).forEach(map => map.dispose())
    const next = build(maps)
    asylum = next
    // The scaffold also has three wall lamps, so these programs, and everyone
    // else's, still match once the two sets change places.
    const lights = next.lamps.map(l => l.light)
    lights.forEach(light => { light.visible = false })
    await renderer.compileAsync(next.root, camera, scene).catch(() => {}) // it will compile when drawn
    if (disposed) return
    lights.forEach(light => { light.visible = true })
    scene.add(next.root)
    state.lights.push(...lights)
    hooks.replaces = 'corridor'
  }

  const hooks: AsylumHooks = {
    order: -200, // settle the player's feet before the chest camera follows them
    onInit() {
      // The scaffold keeps the hall, and its bounds, until this one is ready.
      load().catch(error => { if (!disposed) console.warn('Bodycam Trial kept the plain corridor', error) })
    },
    onUpdate(dt, { time, player }) {
      if (!asylum || !hooks.replaces) return
      if (confine(player.position, player.velocity)) {
        const speed = Math.hypot(player.velocity.x, player.velocity.z)
        player.stride += (speed - player.speed) * dt
        player.speed = speed
        camera.position.x = player.position.x
        camera.position.z = player.position.z
      }
      for (const { glow, light, power, faulty } of asylum.lamps) {
        const level = faulty && !reducedMotion ? flicker(time) : 1
        light.intensity = power * level
        glow.color.setScalar(level)
      }
    },
    dispose() {
      disposed = true
      hooks.replaces = undefined
      if (!asylum) return
      scene.remove(asylum.root)
      for (const { light } of asylum.lamps) {
        const index = state.lights.indexOf(light)
        if (index >= 0) state.lights.splice(index, 1)
      }
      asylum.dispose()
      asylum = undefined
    },
  }
  api.register(hooks)
}
