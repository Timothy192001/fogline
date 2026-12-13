// Realism stage 15 (A7.5): a worn canvas backpack. Built from a few rounded shapes (main bag, front pocket, side
// bottle, rolled bedroll on top, two shoulder straps) in dull, slightly worn cloth. It is not skinned: each frame
// it is set on the chest from the spine, neck and shoulder bones, so it rides the lean, bank and breathing.
import * as THREE from 'three'
import type { Body } from './body.ts'

/** Tim: the pack's size (m), where it sits on the back and its colours. */
export const PACK = {
  w: 0.34, h: 0.44, d: 0.17, // main bag
  back: 0.13, // from the upper spine back to the bag's face
  drop: 0.1, // below the upper spine
  canvas: 0x4b4a36, pocket: 0x3f3e2e, strap: 0x2a2620, roll: 0x5a3e2a, bottle: 0x3a4a44,
}

const rounded = (w: number, h: number, d: number, r: number): THREE.BufferGeometry => {
  // a box with its edges pushed out into a pillow: canvas stuffed full, not a crate
  const g = new THREE.BoxGeometry(w, h, d, 6, 8, 4)
  const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3()
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    const nx = v.x / (w / 2), ny = v.y / (h / 2), nz = v.z / (d / 2)
    const sx = 1 - r * ny * ny * 0.5 - r * nz * nz * 0.6, sz = 1 - r * nx * nx * 0.8 - r * ny * ny * 0.3
    v.x *= sx; v.z *= sz; v.y *= 1 - r * nx * nx * 0.25
    p.setXYZ(i, v.x, v.y, v.z)
  }
  g.computeVertexNormals()
  return g
}

/** Build the pack (origin: the middle of the side that lies on the back; +z out from the back, +y up). */
export function buildPack(): THREE.Group {
  const g = new THREE.Group(); g.name = 'pack'
  const cloth = (c: number, r = 0.93): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0 })
  const canvas = cloth(PACK.canvas), pocket = cloth(PACK.pocket), strap = cloth(PACK.strap, 0.85)
  const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, rz = 0): THREE.Mesh => {
    const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); mesh.rotation.set(rx, 0, rz); mesh.castShadow = true; g.add(mesh); return mesh
  }
  add(rounded(PACK.w, PACK.h, PACK.d, 0.35), canvas, 0, 0, PACK.d / 2)
  add(rounded(PACK.w * 0.7, PACK.h * 0.42, 0.07, 0.4), pocket, 0, -PACK.h * 0.2, PACK.d + 0.03)
  add(rounded(PACK.w * 1.02, 0.05, PACK.d * 0.9, 0.5), pocket, 0, PACK.h / 2 - 0.02, PACK.d * 0.5) // lid flap
  add(new THREE.CylinderGeometry(0.075, 0.075, PACK.w * 1.15, 14), cloth(PACK.roll), 0, PACK.h / 2 + 0.06, PACK.d * 0.45, 0, Math.PI / 2) // bedroll
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.035, 0.035, 0.2, 10), cloth(PACK.bottle, 0.6), s * (PACK.w / 2 + 0.03), -PACK.h * 0.12, PACK.d * 0.5).visible = s > 0
  // shoulder straps: a flat band from the top of the bag over the shoulder and down the chest (drawn in pack space)
  for (const s of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(s * 0.09, PACK.h / 2 - 0.04, 0.01), new THREE.Vector3(s * 0.1, PACK.h / 2 + 0.06, -0.06),
      new THREE.Vector3(s * 0.125, PACK.h / 2 + 0.05, -0.18), new THREE.Vector3(s * 0.13, PACK.h / 2 - 0.1, -0.245),
      new THREE.Vector3(s * 0.14, -PACK.h / 2 + 0.08, -0.225), new THREE.Vector3(s * 0.15, -PACK.h / 2 + 0.03, 0.0),
    ])
    const band = new THREE.TubeGeometry(curve, 20, 0.022, 5, false)
    add(band, strap, 0, 0, 0)
  }
  return g
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _f = new THREE.Vector3(), _m = new THREE.Matrix4()

/** Set the pack on a body's back from its bones (call after the pose for the frame is final). */
export function wearPack(pack: THREE.Object3D, b: Body): void {
  const sp = b.bone('spine_03'), lo = b.bone('spine_01'), ne = b.bone('neck_01'), cl = b.bone('clavicle_l'), cr = b.bone('clavicle_r')
  if (!sp || !lo || !ne || !cl || !cr) { pack.visible = false; return }
  pack.visible = true
  ne.getWorldPosition(_a); lo.getWorldPosition(_b); _u.subVectors(_a, _b).normalize() // up the spine
  cl.getWorldPosition(_a); cr.getWorldPosition(_b); _r.subVectors(_a, _b) // right-to-left across the shoulders
  _f.crossVectors(_r, _u).normalize() // out of the chest
  _r.crossVectors(_u, _f).normalize()
  sp.getWorldPosition(_a)
  // the bag's back face sits behind the upper spine; +z of the pack points out of the back (−forward)
  _m.makeBasis(_r.negate(), _u, _b.copy(_f).negate())
  pack.quaternion.setFromRotationMatrix(_m)
  pack.position.copy(_a).addScaledVector(_f, -PACK.back).addScaledVector(_u, -PACK.drop)
}
