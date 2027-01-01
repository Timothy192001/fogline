import {
  Box3, DataTexture, PointLight, Raycaster, SRGBColorSpace, SpotLight, Vector3,
  type Light, type Mesh, type Object3D, type PerspectiveCamera, type Scene,
} from 'three'
import { cookieLevel, directLight, lockOpacity, spotWeight } from '../trackingLight.ts'
import { fitFov } from '../../../engine/orient.ts'
import { makeRigLookup, priority, radioOpacity, recognitionBox, trackBox, transmit, type Box, type RadioLine, type View } from '../hud.ts'

// Narrow structural subset of the trial registry. The host never constructs
// Fogline's combat HUD. This module owns just two non-interactive elements.
interface HudHost {
  ui: HTMLElement
  scene: Scene
  camera: PerspectiveCamera
  state: { time: number; lights: Light[]; zombies: { root: Object3D; alive: boolean }[]; dark?: boolean }
  settings: { stickRight: boolean }
  register(hooks: {
    order: number
    onInit(): void
    onResize(width: number, height: number): void
    onAfterRender(): void
    dispose(): void
  }): void
}

// Optional eager glob, as in the registry. The host restores its base FOV
// when the chest camera is absent, disabled via ?skip=camera, or retired.
interface Lens { CHEST_CAMERA: { fov: number }; barrelNdc: View['warp'] }
const lens = import.meta.env
  ? import.meta.glob<Lens>('../cameraMotion.ts', { eager: true })['../cameraMotion.ts']
  : undefined

function inScene(root: Object3D, scene: Scene) {
  for (let node: Object3D | null = root; node; node = node.parent) {
    if (!node.visible) return false
    if (node === scene) return true
  }
  return false
}

function createTracker(host: HudHost) {
  const { camera, scene, state } = host
  const eye = new Vector3(), direction = new Vector3(), feet = new Vector3()
  const head = new Vector3(), chest = new Vector3(), size = new Vector3()
  const lookupRig = makeRigLookup<Object3D>()
  const bounds = new Box3(), ray = new Raycaster()
  const solids: Mesh[] = []
  const source = new Vector3(), axis = new Vector3(), offset = new Vector3()
  let lastLit = -Infinity
  let locked: Object3D | null = null
  let box: Box | null = null
  const visibility = new WeakMap<Object3D, { until: number; chest?: boolean; head?: boolean }>()

  function illumination(point: Vector3) {
    let total = 0
    for (const light of state.lights) {
      if (!(light instanceof PointLight || light instanceof SpotLight) ||
        light.intensity <= 0 || !camera.layers.test(light.layers) || !inScene(light, scene)) continue
      source.setFromMatrixPosition(light.matrixWorld)
      offset.subVectors(point, source)
      let amount = directLight(light.intensity, offset.length(), light.distance, light.decay)
      if (amount === 0) continue
      if (light instanceof SpotLight) {
        axis.setFromMatrixPosition(light.target.matrixWorld).sub(source).normalize()
        amount *= spotWeight(axis.dot(offset.normalize()), light.angle, light.penumbra)
        // The chest beam's reflector is already on the CPU as an RGBA
        // texture. Sample its falloff at the same projection as the shader,
        // decoding the bytes as the GPU does (the cookie is sRGB-encoded so
        // its dim spill keeps enough steps).
        if (amount > 0 && light.map instanceof DataTexture) {
          const { data, width, height } = light.map.image
          const uv = offset.copy(point).applyMatrix4(light.shadow.matrix)
          if (uv.x < 0 || uv.x >= 1 || uv.y < 0 || uv.y >= 1) continue
          const byte = data[4 * (Math.floor(uv.y * height) * width + Math.floor(uv.x * width))]
          amount *= cookieLevel(byte, light.map.colorSpace === SRGBColorSpace)
        }
      }
      total += amount
    }
    return total
  }

  function collect(node: Object3D) {
    if (!node.visible || node === camera || node.userData.bodycamNoCollide ||
      state.zombies.some(z => z.root === node)) return
    const mesh = node as Mesh
    if (mesh.isMesh && camera.layers.test(mesh.layers)) {
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      if (materials.some(m => m.visible && !m.transparent && m.depthWrite)) solids.push(mesh)
    }
    for (const child of node.children) collect(child)
  }

  function clearPath(point: Vector3) {
    direction.subVectors(point, eye)
    ray.near = camera.near
    ray.far = direction.length() - 0.05
    ray.set(eye, direction.normalize())
    return ray.intersectObjects(solids, false).length === 0
  }

  function measure(root: Object3D, view: View) {
    // Explicit anchors take precedence over the standard character rig.
    const supplied = root.userData.bodycamZombie
    const rig = supplied?.head && supplied.chest ? supplied : lookupRig(root)
    let scale = size.setFromMatrixScale(root.matrixWorld).y
    if (rig) {
      if (rig === supplied) {
        head.set(0, 0.11, 0.02).applyMatrix4(rig.head.matrixWorld)
        chest.set(0, 0.1, 0).applyMatrix4(rig.chest.matrixWorld)
      } else {
        // Probe the same joints used for hits. The Rocketbox head
        // capsule extends 9 cm beyond the joint, so aim halfway along.
        head.set(0, 0.045, 0).applyMatrix4(rig.head.matrixWorld)
        chest.setFromMatrixPosition(rig.chest.matrixWorld)
      }
      feet.setFromMatrixPosition(root.matrixWorld)
    } else {
      bounds.setFromObject(root)
      if (bounds.isEmpty()) feet.setFromMatrixPosition(root.matrixWorld)
      else {
        bounds.getCenter(feet)
        feet.y = bounds.min.y
        scale = (bounds.max.y - bounds.min.y) / 1.85
      }
      head.copy(feet).y += 1.67 * scale
      chest.copy(feet).y += 1.34 * scale
    }
    const inverse = camera.matrixWorldInverse
    const result = recognitionBox(view, head.clone().applyMatrix4(inverse), chest.clone().applyMatrix4(inverse),
      feet.applyMatrix4(inverse), scale)
    if (!result) return null
    return {
      root, box: result.box, rank: priority(result.depth, result.offset, locked === root),
      head: result.seeHead ? head.clone() : null, chest: result.seeChest ? chest.clone() : null,
    }
  }

  return (width: number, height: number, dt: number) => {
    // After render, the world matrices include the final camera roll, recoil
    // and this frame's zombie poses. No second scene matrix update needed.
    const projection = camera.projectionMatrix.elements
    const view: View = {
      width, height, near: camera.near, far: camera.far, focalX: projection[0], focalY: projection[5],
      warp: lens && camera.fov === fitFov(lens.CHEST_CAMERA.fov, camera.aspect) ? lens.barrelNdc : undefined,
    }
    const candidates = []
    for (const { root, alive } of state.zombies) {
      if (!alive || !inScene(root, scene)) continue
      const candidate = measure(root, view)
      if (candidate) candidates.push(candidate)
    }
    candidates.sort((a, b) => a.rank - b.rank)
    eye.setFromMatrixPosition(camera.matrixWorld)
    ray.layers.mask = camera.layers.mask
    let collected = false
    for (const target of candidates) {
      const age = locked === target.root ? state.time - lastLit : Infinity
      let opacity = 0
      // Only a lit, unobstructed anchor can refresh the lock. Cache the
      // two sight lines separately so a hidden chest can't light a dark head.
      let sight = visibility.get(target.root)
      if (!sight || sight.until <= state.time) {
        sight = { until: state.time + 0.05 }
        visibility.set(target.root, sight)
      }
      for (const anchor of ['chest', 'head'] as const) {
        const point = target[anchor]
        if (!point) continue
        const alpha = lockOpacity(illumination(point), age)
        if (alpha <= opacity) continue
        if (sight[anchor] === undefined) {
          if (!collected) {
            solids.length = 0
            collect(scene)
            collected = true
          }
          sight[anchor] = clearPath(point)
        }
        if (sight[anchor]) opacity = alpha
        if (opacity === 1) break
      }
      if (!opacity) continue
      if (opacity === 1) lastLit = state.time
      box = trackBox(locked === target.root ? box : null, target.box, dt)
      locked = target.root
      return { ...box, opacity }
    }
    locked = box = null
    return null
  }
}

export function registerBodycamModule(host: HudHost): void {
  const { ui, state } = host
  const tracker = createTracker(host)
  const layer = document.createElement('div')
  layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;user-select:none'
  const frame = document.createElement('div')
  frame.setAttribute('aria-hidden', 'true')
  frame.hidden = true
  frame.style.cssText = `position:absolute;top:0;left:0;box-sizing:border-box;border:1px solid rgba(78,170,82,.52);
    color:rgba(121,213,121,.78);font:clamp(8px,1vw,11px)/1 monospace`
  const label = document.createElement('span')
  label.style.cssText = 'position:absolute;bottom:calc(100% + .55em);left:50%;transform:translateX(-50%);text-shadow:0 1px 2px #000'
  label.textContent = 'LOCK'
  frame.append(label)

  const radio = document.createElement('div')
  radio.setAttribute('role', 'log')
  radio.setAttribute('aria-label', 'Radio')
  // Keep the text clear of the host's touch controls, including mirrored
  // fire/reload, without taking away any of their hit area.
  const touch = matchMedia('(pointer: coarse)').matches
  const left = touch && host.settings.stickRight ? 100 : 0
  const right = touch && !host.settings.stickRight ? 100 : 0
  radio.style.cssText = `position:absolute;left:max(4.15%,calc(env(safe-area-inset-left) + ${left}px));
    bottom:max(1.6%,calc(env(safe-area-inset-bottom) + 4px));
    right:max(5%,calc(env(safe-area-inset-right) + ${right}px));max-width:19em;overflow-wrap:anywhere;
    font:400 clamp(14px,min(2.8vw,5vh),26px)/1.22 "Helvetica Neue",Arial,sans-serif;
    color:white;text-shadow:0 1px 2px #000,0 0 4px #000`
  layer.append(frame, radio)

  let width = 0, height = 0, lastTime = 0
  let lines: RadioLine[] = []
  let external = false, contact = false

  // Partner/audio modules can take over the channel at any time:
  // window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text, duration, live } }))
  // duration is optional, in seconds. Never interpret a transmission as markup.
  function receive(event: Event) {
    const detail = (event as CustomEvent).detail
    const text = typeof detail === 'string' ? detail : detail?.text
    if (typeof text !== 'string' || !text.trim()) return
    if (!external) lines = []
    external = true
    lines = transmit(lines, state.time, text, detail.duration, detail.live === true)
  }

  function captions(now: number) {
    lines = lines.filter(line => now < line.end)
    const active = lines.filter(line => now >= line.start).slice(-2)
    // Both speakers can transmit in the same frame. Use the two display
    // slots directly rather than assuming start times are unique.
    while (radio.childElementCount > active.length) radio.lastElementChild!.remove()
    for (const [index, line] of active.entries()) {
      let node = radio.children.item(index) as HTMLElement | null
      if (!node) {
        node = document.createElement('div')
        radio.append(node)
      }
      if (node.textContent !== line.text) node.textContent = line.text
      const alpha = String(Math.round(1000 * radioOpacity(line, now)) / 1000)
      if (node.style.opacity !== alpha) node.style.opacity = alpha
    }
  }

  host.register({
    order: 100,
    onInit() {
      ui.append(layer)
      window.addEventListener('bodycam:radio', receive)
      lines = transmit([], state.time + 0.55, 'Radio check.\nCopy. Keep it quiet.')
    },
    onResize(w, h) {
      width = w
      height = h
      lastTime = -1 // don't interpolate across an orientation change
    },
    onAfterRender() {
      const now = state.time
      const box = state.dark ? null : tracker(width, height, now - lastTime)
      lastTime = now
      frame.hidden = !box
      if (box) {
        frame.style.opacity = String(box.opacity)
        frame.style.transform = `translate(${box.left}px,${box.top}px)`
        frame.style.width = box.width + 'px'
        frame.style.height = box.height + 'px'
        if (!external && !contact) {
          contact = true
          lines = transmit(lines, now, 'Movement up ahead.')
        }
      }
      captions(now)
    },
    dispose() {
      window.removeEventListener('bodycam:radio', receive)
      layer.remove()
      lines = []
    },
  })
}
