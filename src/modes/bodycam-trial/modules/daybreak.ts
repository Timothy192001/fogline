import * as THREE from 'three'
import { overcast } from '../../bodycam-trench-warfare/overcast.ts'
import { fieldPose, mulberry, placeField, type FieldProp } from '../../../engine/fieldkit.ts'
import { createTrenchMaterials } from '../../bodycam-trench-warfare/trenchMaterials.ts'
import { BANKS, LANES, ROWS, WALLS } from '../daybreak.ts'
import type { BodycamAPI } from '../registry.ts'

export function registerBodycamModule(api: BodycamAPI) {
  if (!api.field) return
  const { scene, renderer, state, settings } = api
  const lite = settings.quality === 'low'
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
    const fill = 0.5 / Math.pow(x**4 + y**4 + z**4, 0.25)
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

  const floor = new THREE.PlaneGeometry(52, 114)
  const uv = floor.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 14, uv.getY(i) * 31)
  const mud = new THREE.Mesh(floor, m.mud)
  mud.rotation.x = -Math.PI / 2
  mud.position.set(0, -0.04, -52)
  mud.receiveShadow = true
  world.add(mud)

  // The solid bank boxes double as cheap raycast targets. Decorative
  // boards, sacking and rubble never participate in the HUD sight test.
  const banks = new THREE.InstancedMesh(box, m.bank, WALLS.length)
  WALLS.forEach((w, i) => {
    prop.scale.set(w.x1 - w.x0, 2, w.z1 - w.z0)
    prop.position.set((w.x1 + w.x0) / 2, 0.81, (w.z0 + w.z1) / 2)
    prop.updateMatrix()
    banks.setMatrixAt(i, prop.matrix)
  })
  banks.castShadow = banks.receiveShadow = true
  world.add(banks)

  function wall(x: number, z: number, dx: number, dz: number) {
    const count = Math.ceil(Math.hypot(dx, dz) / 2.25)
    const width = Math.hypot(dx, dz) / count, yaw = Math.atan2(-dz, dx)
    const c = Math.cos(yaw), s = Math.sin(yaw)
    for (let i = 0; i < count; i++) {
      const a = x + dx * i / count, b = z + dz * i / count
      const h = 1.76 + random() * 0.14
      put(m.planks, a + c * width / 2, h / 2 - 0.04, b - s * width / 2, width + 0.02, h, 0.13, yaw)
      put(m.post, a, 0.93, b, 0.19, 2.04 + random() * 0.24, 0.33, yaw, random() * 0.07 - 0.035)
      for (let n = 0; n < 3; n++) {
        const u = (n + 0.5) * width / 3
        put(m.sack, a + u * c, 1.9 + random() * 0.04, b - u * s, width * 0.35, 0.27, 0.47,
          yaw + random() * 0.13, random() * 0.16 - 0.08)
      }
      if (i % 5 === 1) put(m.post, a + c * width / 2, 0.87, b - s * width / 2, width * 1.07, 0.14, 0.23, yaw, 0.57)
    }
  }
  for (const b of BANKS) {
    wall(b.x0, b.z0, 0, b.z1 - b.z0)
    wall(b.x1, b.z0, 0, b.z1 - b.z0)
    wall(b.x0, b.z0, b.x1 - b.x0, 0)
    wall(b.x0, b.z1, b.x1 - b.x0, 0)
  }
  for (const x of [-25, 25]) wall(x, -108, 0, 112)
  for (const z of [-108, 4]) wall(-25, z, 50, 0)
  for (const x of LANES) {
    for (let z = -107; z < 4; z += 0.42) {
      if (ROWS.some(row => Math.abs(row - z) < 1.8) || random() < 0.04) continue
      put(m.duckboard, x, -0.05, z, 1.36 + random() * 0.22, 0.09, 0.4, random() * 0.04 - 0.02)
    }
  }
  const props: [FieldProp, THREE.Matrix4][] = []
  for (let z = 0; z > -109; z -= 5) {
    for (const side of [-1, 1]) {
      props.push([random() > 0.5 ? 'snag_a' : 'snag_c', fieldPose(side * (27 + random() * 8), 1.5, z, random() * 6, 0.5 + random() * 0.6)])
    }
  }
  for (const b of BANKS) {
    const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2
    props.push(['snag_b', fieldPose(x, 1.71, z, random() * 6, 0.85)])
    props.push(['fence', fieldPose(x, 1.76, z + 3, random() * 4)])
  }
  props.push(['ruin_b', fieldPose(-5, 1.6, -111, 0.3)], ['ruin_a', fieldPose(15, 1.6, 8, 3)])
  // Give the crossings different silhouettes, including from the side lanes.
  props.push(['ruin_a', fieldPose(-11, 1.75, -14, 0.5, 0.85)],
    ['ruin_b', fieldPose(12, 1.75, -59, -0.9)], ['ruin_a', fieldPose(-12, 1.75, -85, 1.4)])
  for (const [x, z] of [[5, -7], [6, -29], [7, -46], [-6, -71], [-7, -99]]) {
    put(m.post, x, 4.2, z, 0.18, 5, 0.18)
    for (const y of [5.8, 6.35]) {
      put(m.post, x, y, z, 2.6, 0.11, 0.13)
      for (const dx of [-1.1, -0.7, 0.7, 1.1]) put(m.post, x + dx, y + 0.12, z, 0.1, 0.25, 0.1)
    }
  }
  const scenery = new THREE.Group()
  const { sky } = overcast()
  sky.userData.bodycamNoCollide = true
  scenery.add(sky)
  scenery.userData.bodycamNoCollide = true
  world.add(scenery)

  // Flags along the centre route give a bearing from either flank.
  const flags = ROWS.slice(1).map((z, i) => {
    const x = i % 2 ? -2 : 2
    put(m.post, x, 2, z, 0.085, 4, 0.085)
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.83, 12, 1),
      new THREE.MeshStandardMaterial({ color: 0xffbf24, side: THREE.DoubleSide }))
    flag.position.set(x + 0.65, 3.46, z)
    flag.frustumCulled = false
    scenery.add(flag)
    return flag
  })
  const batches3D: THREE.InstancedMesh[] = []
  for (const [material, matrices] of batches) {
    const mesh = new THREE.InstancedMesh(material === m.sack ? sack : box, material, matrices.length)
    matrices.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, new THREE.Color().setScalar(0.63 + random() * 0.48))
    })
    mesh.castShadow = mesh.receiveShadow = true
    batches3D.push(mesh)
    scenery.add(mesh)
  }
  const fill = new THREE.HemisphereLight(0xe4f1ff, 0xbfaa89, 3.2)
  const sun = new THREE.DirectionalLight(0xffedd0, 2.9)
  sun.castShadow = !lite
  sun.shadow.mapSize.setScalar(1024)
  Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 19, bottom: -19, near: 1, far: 65 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.022
  sun.shadow.bias = -0.00025
  world.add(fill, sun, sun.target)
  const fog = scene.fog, background = scene.background, shadows = renderer.shadowMap.enabled
  let live = true, captured = 0
  api.register({ replaces: 'flashlight' })
  api.register({
    replaces: 'corridor',
    onInit() {
      scene.fog = new THREE.FogExp2(0xc7d2d8, 0.021)
      scene.background = new THREE.Color(0xc9e0ef)
      renderer.shadowMap.enabled = !lite
      scene.add(world)
      void placeField(scenery, props, {
        tint: 0xaaa49b, alive: () => live,
        // Detached rafters on these ruins silhouette against the sky from below.
        style(material) { if (material.name === 'beam') material.visible = false },
      })
    },
    onUpdate() {
      const p = state.player.position
      sky.position.copy(p)
      if (!api.reducedMotion) sky.material.uniforms.time.value = state.time
      sun.target.position.set(Math.round(p.x * 20) / 20, 0, Math.round(p.z * 20) / 20)
      sun.position.copy(sun.target.position).add(offset)
      for (const [i, flag] of flags.entries()) {
        if (!api.reducedMotion) {
          const a = flag.geometry.attributes.position
          for (let j = 0; j < a.count; j++) {
            const t = a.getX(j) + 0.65
            a.setZ(j, 0.11 * t * Math.sin(6 * t - state.time * 4 + i))
          }
          a.needsUpdate = true
        }
        if (state.player.down || i !== captured || Math.hypot(p.x - (flag.position.x - 0.65), p.z - flag.position.z) > 4) continue
        flag.material.color.setHex(0x50c9ac)
        captured++
        const text = captured === flags.length ? 'Line secured. Stay sharp.' : 'Post ' + captured + ' secure. Move up!'
        window.dispatchEvent(new CustomEvent('bodycam:radio', { detail: { text } }))
      }
    },
    dispose() {
      live = false
      scene.remove(world)
      scene.background = background
      scene.fog = fog
      renderer.shadowMap.enabled = shadows
      sun.dispose()
      sky.material.dispose()
      sky.geometry.dispose()
      for (const mesh of [banks, ...batches3D]) mesh.dispose()
      for (const g of [floor, box, sack]) g.dispose()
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
