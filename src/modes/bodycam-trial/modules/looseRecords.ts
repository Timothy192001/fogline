import * as THREE from 'three'
import { meterBeam } from '../asylumMaterials.ts'
import { RECORDS, blast, clearance, flutter, recordCount, recordPages, scatter, thud, tilt, wake } from '../looseRecords.ts'
import type { BodycamAPI } from '../registry.ts'

/** A sheet lying on its back, one corner lifted and the middle creased where
 * it was once folded. Never below its own origin, or the floor would show. */
function sheetGeometry() {
  const geometry = new THREE.PlaneGeometry(RECORDS.width, RECORDS.length, 4, 6).rotateX(-Math.PI / 2)
  const { position } = geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i) / RECORDS.width + 0.5, v = position.getZ(i) / RECORDS.length + 0.5
    position.setY(i, 0.034 * Math.max(0, u + v - 1.25) ** 2 / 0.5625 + 0.007 * (1 - Math.abs(2 * v - 1)))
  }
  geometry.computeVertexNormals()
  return geometry
}

function sheetMaterial() {
  const side = 256
  const map = new THREE.DataTexture(recordPages(side), side, side)
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.generateMipmaps = map.needsUpdate = true
  map.anisotropy = 4
  const material = new THREE.MeshStandardMaterial({
    map, color: new THREE.Color().setRGB(0.31, 0.275, 0.2), roughness: 0.93, side: THREE.DoubleSide,
  })
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float page;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = 0.5 * (vMapUv + vec2(mod(page, 2.0), floor(page * 0.5)));')
    // Dim it up close the way the rest of the ward is, or it burns out.
    shader.fragmentShader = meterBeam(shader.fragmentShader)
  }
  material.customProgramCacheKey = () => 'bodycam-loose-records'
  return material
}

export function registerBodycamModule({ scene, camera, settings, register }: BodycamAPI): void {
  const sheets = scatter(recordCount(settings.quality))
  /** Where everybody was on the last step, and how long since they fell. */
  const people = new Map<THREE.Object3D, { x: number; z: number; alive: boolean; fallen: number }>()
  const matrix = new THREE.Matrix4(), at = new THREE.Vector3(), size = new THREE.Vector3(1, 1, 1)
  const turn = new THREE.Quaternion(), tip = new THREE.Quaternion()
  const up = new THREE.Vector3(0, 1, 0), across = new THREE.Vector3(1, 0, 0)
  let mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | undefined
  let floor = 0

  function draw(index: number) {
    const s = sheets[index]
    turn.setFromAxisAngle(up, s.yaw).multiply(tip.setFromAxisAngle(across, tilt(s)))
    mesh!.setMatrixAt(index, matrix.compose(at.set(s.x, floor + clearance(s), s.z), turn, size))
    mesh!.instanceMatrix.needsUpdate = true
  }

  function follow(root: THREE.Object3D, alive: boolean, dt: number) {
    const { x, z } = root.position
    const last = people.get(root)
    if (!last) {
      people.set(root, { x, z, alive, fallen: Infinity })
      return
    }
    if (last.alive && !alive) last.fallen = 0
    if (!alive && last.fallen < RECORDS.drop) {
      last.fallen += dt
      if (last.fallen >= RECORDS.drop) thud(sheets, x, z)
    }
    const dx = x - last.x, dz = z - last.z
    // A longer jump is a new arrival, not a stride.
    if (alive && last.alive && dt > 0 && Math.hypot(dx, dz) < 0.6) wake(sheets, x, z, dx / dt, dz / dt, dt)
    Object.assign(last, { x, z, alive })
  }

  register({
    order: 30, // after the zombies and the partner have moved
    onInit({ state }) {
      floor = state.player.position.y
      const geometry = sheetGeometry()
      geometry.setAttribute('page', new THREE.InstancedBufferAttribute(Float32Array.from(sheets, s => s.page), 1))
      mesh = new THREE.InstancedMesh(geometry, sheetMaterial(), sheets.length)
      mesh.name = 'Loose records'
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      mesh.userData.bodycamNoCollide = true // sight lines and bullets look past it
      mesh.frustumCulled = false
      mesh.receiveShadow = true
      mesh.castShadow = settings.quality !== 'low'
      sheets.forEach((_, i) => draw(i))
      scene.add(mesh)
    },
    onShot({ player }) {
      camera.getWorldDirection(at)
      const flat = Math.hypot(at.x, at.z)
      // Pointing straight up or down, the body still faces somewhere.
      const [fx, fz] = flat > 0.05 ? [at.x / flat, at.z / flat] : [-Math.sin(player.yaw), -Math.cos(player.yaw)]
      blast(sheets, player.position.x, player.position.z, fx, fz)
    },
    onUpdate(dt, { player, zombies }) {
      if (!mesh || dt <= 0) return
      wake(sheets, player.position.x, player.position.z, player.velocity.x, player.velocity.z, dt)
      for (const { root, alive } of zombies) follow(root, alive, dt)
      sheets.forEach((s, i) => {
        if (s.resting) return
        flutter(s, dt)
        draw(i)
      })
    },
    dispose() {
      mesh?.removeFromParent()
      mesh?.geometry.dispose()
      mesh?.material.map?.dispose()
      mesh?.material.dispose()
      mesh?.dispose()
      mesh = undefined
      people.clear()
    },
  })
}
