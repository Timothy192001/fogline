import * as THREE from 'three'
import { wetStep } from '../wetStep.ts'
import { sconceGeometry } from '../sconce.ts'
import { HALL, LAMPS, buildAsylum, confine, decayNoise, flicker, type Surface } from '../asylum.ts'
import { fallbackScans, upgradeScan } from '../asylumFallback.ts'
import { asylumMaterials, type AsylumMaps } from '../asylumMaterials.ts'

// Structural subset of the trial registry, so this file builds without it.
interface AsylumState {
  time: number
  player: { position: THREE.Vector3; velocity: THREE.Vector3; yaw: number; speed: number; stride: number }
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

const files = {
  plaster: 'plaster_col', plasterNormal: 'plaster_nrm',
  timber: 'timber_col', timberNormal: 'timber_nrm',
} as const
type Slot = keyof AsylumMaps

function configure(map: THREE.Texture, slot: Slot, anisotropy: number) {
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.colorSpace = files[slot].endsWith('_col') ? THREE.SRGBColorSpace : THREE.NoColorSpace
  map.anisotropy = anisotropy
  map.repeat.setScalar(slot.startsWith('plaster') ? 1 / 2.4 : 1 / 1.1)
  map.needsUpdate = true
  return map
}

function initialMaps(anisotropy: number): AsylumMaps {
  const side = 64
  const pixels = fallbackScans(side)
  function make(slot: Slot) {
    const map = new THREE.DataTexture(pixels[slot], side, side)
    map.magFilter = THREE.LinearFilter
    map.minFilter = THREE.LinearMipmapLinearFilter
    map.generateMipmaps = true
    return configure(map, slot, anisotropy)
  }
  return {
    plaster: make('plaster'), plasterNormal: make('plasterNormal'),
    timber: make('timber'), timberNormal: make('timberNormal'),
  }
}

function build(maps: AsylumMaps) {
  const side = 256
  const pixels = decayNoise(side)
  const noise = new THREE.DataTexture(pixels, side, side)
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
    step: (from: number, player: AsylumState['player']) => wetStep(from, player, pixels, side),
    replace(slot: Slot, map: THREE.Texture) {
      const previous = maps[slot]
      for (const material of Object.values(materials)) {
        if (material.map === previous) material.map = map
        if (material.normalMap === previous) material.normalMap = map
      }
      maps[slot] = map
      previous.dispose()
    },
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
  let stride = state.player.stride

  const low = settings.quality === 'low'
  const anisotropy = Math.min(low ? 2 : 8, renderer.capabilities.getMaxAnisotropy())
  const loader = new THREE.TextureLoader()

  async function load() {
    const next = build(initialMaps(anisotropy))
    asylum = next
    // Do not gate the corridor or the other scans on a slow download.
    for (const slot of Object.keys(files) as Slot[]) {
      upgradeScan(low,
        tier => loader.loadAsync(`${import.meta.env.BASE_URL}blight/textures/${tier}/${files[slot]}.webp`),
        () => disposed,
        map => next.replace(slot, configure(map, slot, anisotropy)),
      ).catch(error => {
        if (!disposed) console.warn('Bodycam Trial kept procedural texture', slot, error)
      })
    }
    // Let the other modules install their lights before compiling.
    await Promise.resolve()
    if (disposed) return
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
      if (!asylum || !hooks.replaces) { stride = player.stride; return }
      if (confine(player.position, player.velocity)) {
        const speed = Math.hypot(player.velocity.x, player.velocity.z)
        player.stride += (speed - player.speed) * dt
        player.speed = speed
        camera.position.x = player.position.x
        camera.position.z = player.position.z
      }
      const contact = asylum.step(stride, player)
      stride = player.stride
      if (contact) window.dispatchEvent(new CustomEvent('bodycam:wet-step', { detail: contact }))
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
