import * as THREE from 'three'
import { overcast } from '../../bodycam-trench-warfare/overcast.ts'
import { fieldPose, mulberry, placeField, type FieldProp } from '../../../engine/fieldkit.ts'
import { createTrenchMaterials } from '../../bodycam-trench-warfare/trenchMaterials.ts'
import { codeTable, resolveKeys } from '../../../engine/keymap.ts'
import { GROUND_Y, LIMIT, TRENCH_HALF_LEN, TRENCH_HALF_W, TRENCH_Z, WALLS } from '../daybreak.ts'
import type { BodycamAPI } from '../registry.ts'

export function registerBodycamModule(api: BodycamAPI) {
  if (!api.field) return
  const field = api.field
  const { scene, renderer, state, settings, ui } = api
  const lite = settings.quality === 'low'
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const random = mulberry(1944)
  const world = new THREE.Group()
  world.name = 'Daybreak Trenches'
  const m = createTrenchMaterials(settings.quality)
  const box = new THREE.BoxGeometry()
  const sack = new THREE.SphereGeometry(0.5, 8, 5)
  // Squared, slumped ends on the bags along the parapets.
  const pos = sack.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i)
    const fill = 0.5 / Math.pow(x ** 4 + y ** 4 + z ** 4, 0.25)
    pos.setXYZ(i, x * fill, y * fill - 0.3 * x * x, z * fill)
  }
  sack.computeVertexNormals()

  const batches = new Map<THREE.Material, THREE.Matrix4[]>()
  const prop = new THREE.Object3D()
  function put(mat: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0, tilt = 0) {
    prop.position.set(x, y, z)
    prop.scale.set(w, h, d)
    prop.rotation.set(0, yaw, tilt, 'YXZ')
    prop.updateMatrix()
    if (!batches.has(mat)) batches.set(mat, [])
    batches.get(mat)!.push(prop.matrix.clone())
  }

  // Trench floor mud plane across the entire battlefield at y = -0.04.
  const floor = new THREE.PlaneGeometry(TRENCH_HALF_LEN * 2 + 24, 140)
  const uv = floor.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 14, uv.getY(i) * 34)
  const mud = new THREE.Mesh(floor, m.mud)
  mud.rotation.x = -Math.PI / 2
  mud.position.set(0, -0.04, -56)
  mud.receiveShadow = true
  world.add(mud)

  // Raised no man's land earth slabs between parallel trenches (top at y = GROUND_Y = 1.10 m).
  const slabs: THREE.Mesh[] = []
  const slabGeos: THREE.BufferGeometry[] = []
  function addGroundSlab(x0: number, x1: number, z0: number, z1: number, topY = GROUND_Y) {
    const w = x1 - x0, d = z1 - z0
    if (w <= 0 || d <= 0) return
    const g = new THREE.PlaneGeometry(w, d)
    const suv = g.attributes.uv
    for (let i = 0; i < suv.count; i++) suv.setXY(i, suv.getX(i) * (w / 4), suv.getY(i) * (d / 4))
    const mesh = new THREE.Mesh(g, m.mud)
    mesh.rotation.x = -Math.PI / 2
    mesh.position.set((x0 + x1) / 2, topY, (z0 + z1) / 2)
    mesh.receiveShadow = true
    world.add(mesh)
    slabs.push(mesh)
    slabGeos.push(g)
  }

  const spanX = TRENCH_HALF_LEN + 26
  // Behind Trench 1 (rear parados ground)
  addGroundSlab(-spanX, spanX, TRENCH_Z[0] + TRENCH_HALF_W, TRENCH_Z[0] + TRENCH_HALF_W + 22)
  // No man's land between each pair of parallel trenches
  for (let i = 0; i < TRENCH_Z.length - 1; i++) {
    addGroundSlab(-spanX, spanX, TRENCH_Z[i + 1] + TRENCH_HALF_W, TRENCH_Z[i] - TRENCH_HALF_W)
  }
  // Open no man's land ahead of the final trench
  addGroundSlab(-spanX, spanX, LIMIT.far - 14, TRENCH_Z[TRENCH_Z.length - 1] - TRENCH_HALF_W)
  // Flanking ground closing the left/right ends of every trench cut
  for (const tz of TRENCH_Z) {
    addGroundSlab(-spanX, -TRENCH_HALF_LEN, tz - TRENCH_HALF_W, tz + TRENCH_HALF_W)
    addGroundSlab(TRENCH_HALF_LEN, spanX, tz - TRENCH_HALF_W, tz + TRENCH_HALF_W)
  }

  // Outer perimeter earth banks (kept well outside the firing lanes so shots stay clear).
  const banks = new THREE.InstancedMesh(box, m.bank, WALLS.length)
  WALLS.forEach((w, i) => {
    prop.scale.set(w.x1 - w.x0, 1.5, w.z1 - w.z0)
    prop.position.set((w.x1 + w.x0) / 2, GROUND_Y + 0.5, (w.z0 + w.z1) / 2)
    prop.updateMatrix()
    banks.setMatrixAt(i, prop.matrix)
  })
  banks.castShadow = banks.receiveShadow = true
  world.add(banks)

  // Timber revetment walls, posts and low sandbag parapets along every horizontal trench.
  function trenchWall(x: number, z: number, dx: number, dz: number, parapet: boolean) {
    const len = Math.hypot(dx, dz)
    const count = Math.max(1, Math.ceil(len / 2.0))
    const width = len / count
    const yaw = Math.atan2(-dz, dx)
    const c = Math.cos(yaw), s = Math.sin(yaw)
    for (let i = 0; i < count; i++) {
      const a = x + dx * i / count, b = z + dz * i / count
      const h = GROUND_Y + 0.02 + random() * 0.05
      put(m.planks, a + c * width / 2, h / 2 - 0.04, b - s * width / 2, width + 0.02, h, 0.13, yaw)
      put(m.post, a, GROUND_Y * 0.52, b, 0.16, GROUND_Y + 0.14 + random() * 0.08, 0.24, yaw, random() * 0.05 - 0.025)
      // Slumped sandbags along the lip: low enough (top ~1.24 m) for eye-height 1.46 m to aim cleanly over.
      for (let n = 0; n < 3; n++) {
        const u = (n + 0.5) * width / 3
        const bagY = GROUND_Y + (parapet ? 0.07 : 0.09) + random() * 0.03
        put(m.sack, a + u * c, bagY, b - u * s, width * 0.34, 0.22, 0.42,
          yaw + random() * 0.12, random() * 0.12 - 0.06)
      }
      if (parapet && i % 4 === 1) {
        // Low timber fire-step rail on the front wall inside the trench
        put(m.post, a + c * width / 2, 0.12, b - s * width / 2 + 0.2, width * 0.95, 0.12, 0.26, yaw)
      }
    }
  }

  for (const tz of TRENCH_Z) {
    // Front parapet (facing -Z across no man's land) and rear parados
    trenchWall(-TRENCH_HALF_LEN, tz - TRENCH_HALF_W, TRENCH_HALF_LEN * 2, 0, true)
    trenchWall(-TRENCH_HALF_LEN, tz + TRENCH_HALF_W, TRENCH_HALF_LEN * 2, 0, false)
    // Left and right trench end-walls
    trenchWall(-TRENCH_HALF_LEN, tz - TRENCH_HALF_W, 0, TRENCH_HALF_W * 2, false)
    trenchWall(TRENCH_HALF_LEN, tz - TRENCH_HALF_W, 0, TRENCH_HALF_W * 2, false)
    // Horizontal duckboards along the trench floor
    for (let x = -TRENCH_HALF_LEN + 0.8; x <= TRENCH_HALF_LEN - 0.8; x += 0.46) {
      if (random() < 0.04) continue
      put(m.duckboard, x, -0.04, tz, 0.42, 0.08, 1.32 + random() * 0.14, random() * 0.03 - 0.015)
    }
  }

  // Barbed-wire timber stakes & low battlefield clutter on no man's land
  const props: [FieldProp, THREE.Matrix4][] = []
  for (let i = 0; i < TRENCH_Z.length; i++) {
    const midZ = i < TRENCH_Z.length - 1 ? (TRENCH_Z[i] + TRENCH_Z[i + 1]) / 2 : TRENCH_Z[i] - 14
    for (const x of [-12, -5.5, 4.5, 11.5]) {
      const jx = x + (random() - 0.5) * 2.2
      const jz = midZ + (random() - 0.5) * 5.0
      put(m.post, jx, GROUND_Y + 0.35, jz, 0.11, 0.95, 0.11, random() * 0.4, 0.28)
      put(m.post, jx + 0.22, GROUND_Y + 0.35, jz, 0.11, 0.95, 0.11, random() * 0.4, -0.28)
    }
    // Flanking snags and ruins outside the main firing lanes
    for (const side of [-1, 1]) {
      props.push([random() > 0.5 ? 'snag_a' : 'snag_c',
        fieldPose(side * (TRENCH_HALF_LEN + 3 + random() * 7), GROUND_Y + 0.4, midZ, random() * 6, 0.6 + random() * 0.5)])
    }
  }
  props.push(
    ['ruin_a', fieldPose(-TRENCH_HALF_LEN - 6, GROUND_Y + 0.5, -16, 0.4, 0.9)],
    ['ruin_b', fieldPose(TRENCH_HALF_LEN + 7, GROUND_Y + 0.5, -42, -0.8, 0.95)],
    ['ruin_a', fieldPose(-TRENCH_HALF_LEN - 5, GROUND_Y + 0.5, -72, 1.2, 0.85)],
    ['ruin_b', fieldPose(4, GROUND_Y + 0.5, -104, 0.2, 1.0)],
  )
  // Telegraph poles on the flanks for WW1 horizon silhouette
  for (const [x, z] of [[-19, -12], [19, -38], [-19, -66], [19, -92]]) {
    put(m.post, x, GROUND_Y + 2.6, z, 0.18, 5.2, 0.18)
    for (const y of [GROUND_Y + 4.3, GROUND_Y + 4.85]) {
      put(m.post, x, y, z, 2.4, 0.11, 0.13)
    }
  }

  const scenery = new THREE.Group()
  const { sky } = overcast()
  sky.userData.bodycamNoCollide = true
  scenery.add(sky)
  scenery.userData.bodycamNoCollide = true
  world.add(scenery)

  // Sector marker flags at the front lip of trenches 2..4 so the next line is unmistakable across no man's land.
  const flags = TRENCH_Z.slice(1).map((tz, i) => {
    const x = i % 2 ? -2.2 : 2.2
    const fz = tz + TRENCH_HALF_W + 0.2
    put(m.post, x, GROUND_Y + 1.5, fz, 0.08, 3.1, 0.08)
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.78, 12, 1),
      new THREE.MeshStandardMaterial({ color: 0xffbf24, side: THREE.DoubleSide }))
    flag.position.set(x + 0.62, GROUND_Y + 2.65, fz)
    flag.frustumCulled = false
    scenery.add(flag)
    return flag
  })

  const batches3D: THREE.InstancedMesh[] = []
  for (const [material, matrices] of batches) {
    const mesh = new THREE.InstancedMesh(material === m.sack ? sack : box, material, matrices.length)
    matrices.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix)
      const shade = material === m.sack ? 1.0 + random() * 0.25 : 0.72 + random() * 0.36
      mesh.setColorAt(i, new THREE.Color().setScalar(shade))
    })
    mesh.castShadow = mesh.receiveShadow = true
    batches3D.push(mesh)
    scenery.add(mesh)
  }

  // Bright overcast daylight — no darkening, no extra fog blur.
  const fill = new THREE.HemisphereLight(0xe6f2ff, 0xc2ad8c, 3.25)
  const sun = new THREE.DirectionalLight(0xffedd0, 2.95)
  sun.castShadow = !lite
  sun.shadow.mapSize.setScalar(1024)
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 65 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.022
  sun.shadow.bias = -0.00025
  world.add(fill, sun, sun.target)

  // Temporary context prompt (hidden during combat — zero permanent HUD buttons).
  const prompt = document.createElement(touch ? 'button' : 'div')
  prompt.hidden = true
  prompt.style.cssText = `position:absolute;left:50%;top:max(14px,calc(env(safe-area-inset-top) + 8px));
    transform:translateX(-50%);padding:8px 16px;border-radius:6px;background:rgba(12,15,18,.72);
    border:1px solid rgba(255,255,255,.32);color:#fff;font:600 clamp(13px,2.2vw,16px)/1.2 "Helvetica Neue",Arial,sans-serif;
    letter-spacing:.02em;text-shadow:0 1px 2px #000;pointer-events:${touch ? 'auto' : 'none'};user-select:none`

  const keys = codeTable(resolveKeys(settings.keys))
  function triggerVault() {
    if (state.player.down) return
    const p = state.player.position
    const res = field.waves.requestVault(p.x, p.z)
    if (res.caption) window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text: res.caption } }))
    if (res.restarted) resetRun()
  }

  function resetRun() {
    state.player.position.set(0, 0, TRENCH_Z[0])
    state.player.velocity.set(0, 0, 0)
    for (const flag of flags) flag.material.color.setHex(0xffbf24)
    window.dispatchEvent(new CustomEvent('bodycam:trench-reset'))
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.repeat) return
    const actions = keys.get(e.code)
    if (e.code === 'Space' || e.code === 'KeyE' || e.code === 'KeyF' ||
      actions?.includes('jump') || actions?.includes('use')) {
      triggerVault()
    }
  }
  const onPromptClick = (e: Event) => {
    e.stopPropagation()
    triggerVault()
  }

  const fog = scene.fog, background = scene.background, shadows = renderer.shadowMap.enabled
  let live = true
  api.register({ replaces: 'flashlight' })
  api.register({
    replaces: 'corridor',
    onInit() {
      scene.fog = new THREE.FogExp2(0xc7d2d8, 0.017)
      scene.background = new THREE.Color(0xc9e0ef)
      renderer.shadowMap.enabled = !lite
      scene.add(world)
      ui.append(prompt)
      window.addEventListener('keydown', onKeyDown)
      if (touch) prompt.addEventListener('click', onPromptClick)
      void placeField(scenery, props, {
        tint: 0xaaa49b, alive: () => live,
        style(material) { if (material.name === 'beam') material.visible = false },
      })
    },
    onUpdate(dt) {
      const p = state.player.position
      const step = field.waves.step(dt, p)
      if (step.caption) window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text: step.caption } }))
      if (step.restarted) resetRun()

      // Smoothly match player elevation to trench floor (0) or open ground (GROUND_Y) when not mid-vault.
      if (field.waves.phase !== 'vaulting') {
        const targetY = field.groundY(p.x, p.z)
        p.y += (targetY - p.y) * (1 - Math.exp(-14 * dt))
        if (Math.abs(targetY - p.y) < 0.002) p.y = targetY
      }

      // Show temporary climb prompt only when the line is clear (or on victory).
      const { phase } = field.waves
      if (phase === 'clear') {
        const label = touch ? 'Tap to climb out' : 'Press [Space] or [E] to climb out'
        if (prompt.textContent !== label) prompt.textContent = label
        prompt.hidden = false
      } else if (phase === 'victory') {
        const label = touch ? 'Tap to play again' : 'Press [Space] or [E] to play again'
        if (prompt.textContent !== label) prompt.textContent = label
        prompt.hidden = false
      } else {
        prompt.hidden = true
      }

      sky.position.copy(p)
      if (!api.reducedMotion) sky.material.uniforms.time.value = state.time
      sun.target.position.set(Math.round(p.x * 20) / 20, 0, Math.round(p.z * 20) / 20)
      sun.position.copy(sun.target.position).add(offset)

      for (const [i, flag] of flags.entries()) {
        if (!api.reducedMotion) {
          const a = flag.geometry.attributes.position
          for (let j = 0; j < a.count; j++) {
            const t = a.getX(j) + 0.62
            a.setZ(j, 0.1 * t * Math.sin(6 * t - state.time * 4 + i))
          }
          a.needsUpdate = true
        }
        const reached = field.waves.trenchIndex > i
        flag.material.color.setHex(reached ? 0x50c9ac : 0xffbf24)
      }
    },
    dispose() {
      live = false
      window.removeEventListener('keydown', onKeyDown)
      if (touch) prompt.removeEventListener('click', onPromptClick)
      prompt.remove()
      scene.remove(world)
      scene.background = background
      scene.fog = fog
      renderer.shadowMap.enabled = shadows
      sun.dispose()
      sky.material.dispose()
      sky.geometry.dispose()
      for (const mesh of [banks, ...batches3D]) mesh.dispose()
      for (const g of [floor, box, sack, ...slabGeos]) g.dispose()
      for (const flag of flags) { flag.geometry.dispose(); flag.material.dispose() }
      for (const o of scenery.children) {
        if (o.name !== 'field-kit' || !(o instanceof THREE.Mesh)) continue
        o.geometry.dispose()
        o.material.map?.dispose()
        o.material.dispose()
      }
      m.dispose()
    },
  })
}
const offset = new THREE.Vector3(-9, 21, -11)
