import * as THREE from 'three'
import { meterBeam } from '../asylumMaterials.ts'
import { ScarCursor, fractureMaps, fractureQuad, struckPane } from '../doorGlassFractures.ts'
import type { BodycamAPI } from '../registry.ts'

function texture(data: Uint8Array<ArrayBuffer>, side: number) {
  const map = new THREE.DataTexture(data, side, side)
  map.generateMipmaps = true
  map.magFilter = THREE.LinearFilter
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.needsUpdate = true
  return map
}

/** One quad per scar slot. Only live glass slots enter the index buffer. */
function batch(capacity: number, low: boolean) {
  const maps = fractureMaps(low ? 128 : 256)
  const material = new THREE.MeshStandardMaterial({
    map: texture(maps.color, maps.side), normalMap: texture(maps.normal, maps.side),
    roughness: 0.32, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })
  material.onBeforeCompile = shader => { shader.fragmentShader = meterBeam(shader.fragmentShader) }
  const geometry = new THREE.BufferGeometry()
  function attribute(size: number) {
    return new THREE.BufferAttribute(new Float32Array(capacity * 4 * size), size).setUsage(THREE.DynamicDrawUsage)
  }
  const position = attribute(3), normal = attribute(3), uv = attribute(2)
  geometry.setAttribute('position', position)
  geometry.setAttribute('normal', normal)
  geometry.setAttribute('uv', uv)
  const index = new THREE.BufferAttribute(new Uint16Array(capacity * 6), 1).setUsage(THREE.DynamicDrawUsage)
  geometry.setIndex(index)
  geometry.setDrawRange(0, 0)
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Door glass fractures'
  mesh.userData.bodycamNoCollide = true
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.renderOrder = 1 // blend over Bullet scars consistently as the camera turns

  const active = new Set<number>()
  function reindex() {
    let n = 0
    for (const slot of active) {
      const i = 4 * slot
      index.set([i, i + 1, i + 2, i, i + 2, i + 3], n)
      n += 6
    }
    geometry.setDrawRange(0, n)
    index.needsUpdate = true
  }

  return {
    retire(slot: number) {
      if (active.delete(slot)) reindex()
    },
    clear() {
      active.clear()
      geometry.setDrawRange(0, 0)
      mesh.removeFromParent()
    },
    place(slot: number, glass: THREE.Mesh, column: number, local: THREE.Matrix4) {
      const { index, attributes: { position: vertices } } = glass.geometry
      if (!index || !(vertices instanceof THREE.BufferAttribute) || vertices.itemSize !== 3) return
      const pane = struckPane({ name: glass.name, index: index.array, position: vertices.array }, column, local.elements)
      if (!pane) return
      if (!mesh.parent) glass.add(mesh)
      fractureQuad(pane, local.elements, slot).forEach((p, corner) => {
        const i = slot * 4 + corner
        position.setXYZ(i, p.x, p.y, p.z)
        normal.setXYZ(i, pane.nx, 0, pane.nz)
        uv.setXY(i, p.s, p.t)
      })
      position.needsUpdate = normal.needsUpdate = uv.needsUpdate = true
      active.add(slot)
      reindex()
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.map?.dispose()
      material.normalMap?.dispose()
      material.dispose()
    },
  }
}

export function registerBodycamModule({ scene, settings, register }: BodycamAPI) {
  const local = new THREE.Matrix4(), inverse = new THREE.Matrix4()
  let scars: THREE.InstancedMesh | undefined
  let glass: THREE.Mesh | undefined
  let marks: ReturnType<typeof batch> | undefined
  let cursor = new ScarCursor()

  function release() {
    marks?.dispose()
    marks = scars = glass = undefined
    cursor = new ScarCursor()
  }

  function connect() {
    const pool = scene.getObjectByName('Bullet scars')
    if (!(pool instanceof THREE.InstancedMesh) || !pool.geometry.getAttribute('column')) return
    scars = pool
    marks = batch(pool.instanceMatrix.count, settings.quality === 'low')
  }

  function prune() {
    if (!scars) return
    if (scars.parent?.parent !== scene) return release()
    if (!scars.count) cursor.read(scars.instanceMatrix.version, 0, scars.instanceMatrix.count)
    if (glass && (!scars.count || !scars.visible || !scars.parent.visible ||
      !glass.visible || !glass.parent?.visible || glass.parent.parent !== scene)) {
      marks?.clear()
      glass = undefined
    }
  }

  register({
    order: 6, // immediately after impacts (5), before recoil can matter
    onInit: connect,
    onShot() {
      prune()
      if (!scars) connect()
      if (!scars || !marks) return
      const { instanceMatrix, count } = scars
      const slot = cursor.read(instanceMatrix.version, count, instanceMatrix.count)
      if (slot === undefined) return
      marks.retire(slot)
      if (!scars.visible || !scars.parent?.visible) return
      if (!glass) {
        const hall = scene.children.find(o => o.visible && o.name === 'Asylum corridor')
        const sheet = hall?.children.find(o => o.visible && o.name === 'Asylum glass')
        if (!(sheet instanceof THREE.Mesh)) return
        glass = sheet
      }
      scars.updateWorldMatrix(true, false)
      glass.updateWorldMatrix(true, false)
      scars.getMatrixAt(slot, local)
      inverse.copy(glass.matrixWorld).invert()
      local.premultiply(scars.matrixWorld).premultiply(inverse)
      marks.place(slot, glass, scars.geometry.getAttribute('column').getX(slot), local)
    },
    onUpdate: prune,
    dispose: release,
  })
}
