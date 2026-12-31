import * as THREE from 'three'
import { spillPlacement, spillPower, spillRed } from '../transomRedSpill.ts'
import type { BodycamAPI } from '../registry.ts'

// Only the glass is opaque and unlit. The other unlit mesh is the existing
// additive reflection on the wood, which remains entirely lamp-owned.
function glassPower(lamp: THREE.Object3D) {
  for (const part of lamp.children) {
    if (!(part instanceof THREE.Mesh) || !(part.geometry instanceof THREE.BufferGeometry)) continue
    const m = part.material
    if (!(m instanceof THREE.MeshBasicMaterial) || !m.vertexColors || m.transparent ||
        m.blending !== THREE.NormalBlending || !(m.color instanceof THREE.Color)) continue
    const color = part.geometry.getAttribute('color')
    if (color?.itemSize !== 3 || !color.count || color.count !== part.geometry.getAttribute('position')?.count) continue
    return lamp.visible && part.visible && m.visible && m.colorWrite ? spillPower(m.color.r) : 0
  }
}

function makeSpill(source: THREE.BufferGeometry, eye: THREE.Camera) {
  const p = source.getAttribute('position'), stock = source.getAttribute('uv')
  if (!(p instanceof THREE.BufferAttribute) || p.itemSize !== 3 || p.normalized ||
      !(stock instanceof THREE.BufferAttribute) || stock.itemSize !== 2 || stock.normalized) return
  const fit = spillPlacement(p.array, stock.array)
  if (!fit) return

  const geometry = new THREE.PlaneGeometry(fit.width, fit.height, 32, 12)
  const uv = geometry.getAttribute('uv')
  const color = new THREE.BufferAttribute(new Float32Array(uv.count * 3), 3)
  for (let i = 0; i < uv.count; i++) {
    const red = spillRed(uv.getX(i), uv.getY(i))
    color.setXYZ(i, red, red * 0.009, red * 0.06)
  }
  geometry.setAttribute('color', color)
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, blending: THREE.AdditiveBlending,
    depthTest: true, depthWrite: false,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'Ward transom red spill'
  mesh.position.set(0, fit.y, fit.z)
  mesh.raycast = () => {}
  // Puddles draw the hall with a second camera, including transparent
  // children of the hall. Keep the backing glow out of that floor pass.
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    material.opacity = camera === eye ? 1 : 0
  }
  return mesh
}

export function registerBodycamModule({ scene, camera, register }: BodycamAPI) {
  let target: THREE.Mesh | undefined
  let source: THREE.BufferGeometry | undefined
  let spill: ReturnType<typeof makeSpill>

  function detach() {
    spill?.removeFromParent()
    spill?.geometry.dispose()
    spill?.material.dispose()
    target = source = spill = undefined
  }

  register({
    order: 90, // after the power indicator (80), before puddles (95)
    onBeforeRender() {
      const hall = scene.children.find(o => o.name === 'Asylum corridor')
      const transom = hall?.children.find(o => o.name === 'Ward transom')
      const lamp = hall?.children.find(o => o.name === 'Ward warning lamp')
      const power = lamp && glassPower(lamp)
      if (!(transom instanceof THREE.Mesh) || !(transom.geometry instanceof THREE.BufferGeometry) ||
          !(transom.material instanceof THREE.Material) || !transom.material.depthWrite ||
          transom.material.transparent || power === undefined) {
        detach()
        return
      }

      // Measure the combined batch only once, including negative results.
      if (transom !== target || transom.geometry !== source) {
        detach()
        target = transom
        source = transom.geometry
        spill = makeSpill(transom.geometry, camera)
        if (spill) transom.add(spill)
      }
      if (!spill) return
      spill.visible = transom.material.visible && power > 0
      spill.material.color.setScalar(power)
    },
    dispose: detach,
  })
}
