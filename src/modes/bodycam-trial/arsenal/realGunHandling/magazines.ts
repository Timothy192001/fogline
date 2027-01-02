import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { DROP, fall, release, type Spent } from '../../magazineDrop.ts'
import { CLEAR_TIME, dropOrigin, wellTravel } from './motion.ts'

/** Keep the original finishes and flash uniforms. Pack small fixed details
 * (witness holes, plate, feed lips) into the steel draw with vertex colour. */
function batch(nodes: THREE.Object3D[]) {
  const source = nodes[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  const base = source.material
  const material = base.clone()
  material.onBeforeCompile = base.onBeforeCompile
  material.customProgramCacheKey = base.customProgramCacheKey
  material.vertexColors = true
  material.color.setScalar(1)
  const parts = nodes.map(o => {
    const m = o as typeof source
    m.updateMatrix()
    const geometry = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()
    geometry.applyMatrix4(m.matrix)
    const rgb = new Float32Array(3 * geometry.attributes.position.count)
    for (let i = 0; i < rgb.length; i += 3) m.material.color.toArray(rgb, i)
    geometry.setAttribute('color', new THREE.BufferAttribute(rgb, 3))
    return geometry
  })
  const merged = mergeGeometries(parts)
  parts.forEach(p => p.dispose())
  return new THREE.Mesh(merged, material)
}

export interface Carrier {
  position: { y: number }
  velocity: { x: number; z: number }
}

/** One release from the visible well, with the first few centimetres
 * constrained by its axis. Hand off in world space, so looking aside or
 * walking away can never take the spent magazine along. */
export function makeMagazines(scene: THREE.Scene, seated: THREE.Object3D) {
  const round = seated.getObjectByName('round')
  const shells = seated.children.filter(o => o instanceof THREE.Mesh)
  const tips = round?.children.filter(o => o instanceof THREE.Mesh)
  const pistol = seated.parent
  if (!pistol || !shells.length || !tips?.length || !round) return
  // The seated mesh is also used by the incoming hand. Keep the rest
  // matrix independently so that a slow frame can cross both tracks.
  const well = seated.matrix.clone()
  const body = batch(shells), top = batch(tips)
  seated.add(body)
  round.add(top)
  const surface = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, metalness: 0.4 })
  // Keep the existing floor steel's visibility in the dark. Roll off a
  // direct flashlight hit like weaponModel, retaining the world lighting
  // and the colour difference between steel and the polymer floor plate.
  surface.color.setScalar(2.2)
  surface.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 peak = vec3(0.045) + diffuseColor.rgb * 1.6;
      outgoingLight = peak * (vec3(1.0) - exp(-outgoingLight / peak));
      #include <opaque_fragment>`)
  }
  // The preferred magazine is narrower than the shared collision box.
  body.geometry.computeBoundingBox()
  const floorOffset = body.geometry.boundingBox!.max.x - DROP.half[0]
  const pool = [body, top].map(m => {
    m.visible = false
    const instances = new THREE.InstancedMesh(m.geometry, surface, DROP.kept)
    instances.visible = false
    instances.count = 0
    instances.frustumCulled = false
    instances.name = 'Released ' + (m === body ? 'magazines' : 'rounds')
    scene.add(instances)
    return instances
  })
  const hidden: THREE.Object3D[] = [...shells, ...tips]
  const falling = seated.parent?.parent?.parent?.children.find(o => o !== seated.parent?.parent && o.getObjectByName('round'))
  if (falling) hidden.push(falling)
  // The fallback module emits even when singlePistol hides its rig. Its pool
  // has a different origin and release time. Let it draw only on that rig.
  for (const name of ['Spent magazines', 'Spent magazine rounds']) {
    const mesh = scene.getObjectByName(name)
    if (mesh) hidden.push(mesh)
  }

  const slots = Array.from({ length: DROP.kept }, () => ({
    spent: null as Spent | null, age: 0, loaded: false,
    dirty: false, origin: new THREE.Vector3(),
  }))
  const center = new THREE.Vector3(), facing = new THREE.Vector3(), turn = new THREE.Quaternion()
  const size = new THREE.Vector3(1, 1, 1)
  const matrix = new THREE.Matrix4(), none = new THREE.Matrix4().makeScale(0, 0, 0)
  const middle = 0.061
  let next = 0
  function drop(loaded: boolean, age: number) {
    const slot = slots[next]
    next = (next + 1) % slots.length
    slot.loaded = loaded
    slot.spent = null
    slot.age = age
    slot.dirty = true
    for (const p of pool) p.count = Math.min(slots.length, p.count + 1)
  }

  function update(dt: number) {
    for (let i = 0; i < pool[0].count; i++) {
      const slot = slots[i]
      if (slot.spent?.resting) continue
      if (slot.spent) fall(slot.spent, dt)
      else slot.age += dt
      slot.dirty = true
    }
  }

  const draw = (camera: THREE.Camera, player: Carrier) => {
    body.visible = top.visible = true
    let changed = false
    for (let i = 0; i < pool[0].count; i++) {
      const slot = slots[i]
      if (!slot.dirty) continue
      changed = true
      slot.dirty = false
      if (!slot.spent) {
        // Follow the moving well through the release flick, including the
        // faster turn of an empty reload. Only detach when fully clear.
        pistol.updateWorldMatrix(true, false)
        matrix.multiplyMatrices(pistol.matrixWorld, well)
        center.set(0, -wellTravel(slot.age), 0).applyMatrix4(matrix)
        matrix.setPosition(center)
        if (slot.age >= CLEAR_TIME) {
          center.set(0, -middle, 0).applyMatrix4(matrix)
          turn.setFromRotationMatrix(matrix.extractRotation(matrix))
          camera.getWorldDirection(facing)
          facing.y = 0
          facing.normalize()
          dropOrigin(center.x, center.z, slot.origin)
          center.sub(slot.origin)
          const spent = release([center.x, center.y, center.z], [turn.x, turn.y, turn.z, turn.w],
            player.velocity, facing, player.position.y + floorOffset, Math.random)
          spent.velocity[1] = Math.min(spent.velocity[1], -1)
          fall(spent, slot.age - CLEAR_TIME)
          slot.spent = spent
        }
      }
      if (slot.spent) {
        // Physics is about the centre. The mesh origin is at the feed lips.
        matrix.compose(center.fromArray(slot.spent.at).add(slot.origin), turn.fromArray(slot.spent.turn), size)
        center.set(0, middle, 0).applyMatrix4(matrix)
        matrix.setPosition(center)
      }
      pool[0].setMatrixAt(i, matrix)
      pool[1].setMatrixAt(i, slot.loaded ? matrix : none)
    }
    for (const p of pool) {
      p.visible = p.count > 0
      if (changed) p.instanceMatrix.needsUpdate = true
    }
  }

  return {
    hidden, update, drop, draw,
    restore() {
      body.visible = top.visible = false
      for (const p of pool) p.visible = false
    },
    dispose() {
      for (const p of pool) { p.removeFromParent(); p.dispose() }
      surface.dispose()
      for (const m of [body, top]) {
        m.removeFromParent()
        m.geometry.dispose()
        m.material.dispose()
      }
    },
  }
}
