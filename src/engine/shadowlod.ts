// Shadows from simpler shapes (plan Step 97, performance pass). A mesh can carry a lighter geometry of the same
// shape (`shadowFrom(mesh, geo)`): while the sun's shadow map is drawn it is drawn with that one, and with its own
// everywhere else. The full-detail soldiers and zombies near the camera (15-27k triangles each) cast their shadow
// from their simplified model (`_lod`, 4-8k), and the Mudborn from its far set: the shadow is soft and small on
// screen, the triangles were not. Same draw calls; the swap is undone before anything else is drawn.
import * as THREE from 'three'

const proxied = new Set<THREE.Mesh>()
let installed = false
let on = true

/** Turn the swap on or off (game.ts: off on the High tier, where shadows are drawn from the full models, as the
 *  Realism cheap character shadows in character.ts are). */
export function setShadowLod(v: boolean): void { on = v }

/** Draw `mesh`'s shadow with `geo` (same bones / same place; null: its own geometry again). Does nothing until a
 *  game has called installShadowLod (Fogline does, in game.ts). */
export function shadowFrom(mesh: THREE.Mesh, geo: THREE.BufferGeometry | null): void {
  if (!installed) return
  if (geo && geo !== mesh.geometry) { mesh.userData.shadowGeo = geo; proxied.add(mesh) } else { delete mesh.userData.shadowGeo; proxied.delete(mesh) }
}

/** Hook the renderer's shadow pass (once, before any character loads). */
export function installShadowLod(renderer: THREE.WebGLRenderer): void {
  if (installed) return
  installed = true
  const sm = renderer.shadowMap as THREE.WebGLShadowMap & { render: (lights: THREE.Light[], scene: THREE.Object3D, camera: THREE.Camera) => void }
  const draw = sm.render.bind(sm)
  const own: THREE.BufferGeometry[] = []
  const swapped: THREE.Mesh[] = []
  sm.render = (lights, scene, camera) => {
    if (!on || !proxied.size || !sm.enabled) { draw(lights, scene, camera); return }
    for (const m of proxied) {
      if (!m.parent) { proxied.delete(m); continue } // gone from the scene
      if (!m.visible || !m.castShadow) continue
      swapped.push(m); own.push(m.geometry)
      m.geometry = m.userData.shadowGeo as THREE.BufferGeometry
    }
    try { draw(lights, scene, camera) } finally {
      for (let i = 0; i < swapped.length; i++) swapped[i]!.geometry = own[i]!
      swapped.length = 0; own.length = 0
    }
  }
}
