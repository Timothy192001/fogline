// The raid targets out in no-man's-land (plan Step 81): a crashed observation plane, an abandoned artillery position
// and an enemy listening post (the farm is the ruin, already there). Each is one merged mesh with vertex colours
// (three draw calls in all), shown in Last Stand only; their solid parts are added to the walk collision. The search
// spots at them are in rules/search.ts (drawn by searchspots.ts). Rules: rules/raids.ts.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { outsideHeight, sandbagGeometry } from './map.ts'
import { RAIDS } from './rules/raids.ts'
import type { Box } from '../engine/collide.ts'

type Part = { g: THREE.BufferGeometry; c: number }

/** A piece: a geometry, coloured, turned (x, y, z Euler) and put at (x, y, z) in the site's own frame. */
function piece(out: Part[], g: THREE.BufferGeometry, c: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): void {
  g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz)
  g.translate(x, y, z)
  out.push({ g, c })
}

/** Merge a site's pieces into one mesh at (x, z), turned by `yaw`, sitting on the ground there. */
function bakeSite(parts: Part[], x: number, z: number, yaw: number, mat: THREE.Material): THREE.Mesh {
  const gy = outsideHeight(x, z)
  const geos = parts.map(({ g, c }) => {
    const ng = g.index ? g.toNonIndexed() : g
    const own = ng.getAttribute('color') as THREE.BufferAttribute | undefined // (the sandbags' damp undersides)
    const col = new THREE.Color(c).multiplyScalar(SHADE), n = ng.getAttribute('position').count, a = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) { const v = 0.9 + Math.random() * 0.12, o = own ? own.getX(i) : 1; a[i * 3] = col.r * v * o; a[i * 3 + 1] = col.g * v * o; a[i * 3 + 2] = col.b * v * o }
    for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal') ng.deleteAttribute(k)
    ng.setAttribute('color', new THREE.BufferAttribute(a, 3))
    ng.rotateY(yaw)
    ng.translate(x, gy, z)
    // each piece sits on the ground under its middle (the field isn't flat), moved whole so nothing stretches
    ng.computeBoundingBox()
    const bb = ng.boundingBox!, cx = (bb.min.x + bb.max.x) / 2, cz = (bb.min.z + bb.max.z) / 2
    ng.translate(0, outsideHeight(cx, cz) - gy, 0)
    ng.computeVertexNormals()
    return ng
  })
  const m = new THREE.Mesh(mergeGeometries(geos)!, mat)
  m.castShadow = true; m.receiveShadow = true
  return m
}

/** Everything out there is darkened this much (wet, filthy, at night) to sit with the field's own props. */
const SHADE = 0.55
const CANVAS = 0x6e6a4c, DOPE = 0x8c8460, METAL = 0x34332f, WOOD = 0x5a4632, BAG = 0x8a7c5e, RUST = 0x5e3a26, DARK = 0x221e1a

export class RaidSites {
  readonly group = new THREE.Group()
  /** Solid parts, for the walk collision (world boxes). */
  readonly boxes: Box[] = []

  constructor(scene: THREE.Scene) {
    this.group.name = 'raid-sites'
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.05 })
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
    const cyl = (r0: number, r1: number, h: number, n = 10) => new THREE.CylinderGeometry(r0, r1, h, n)
    const solid = (sx: number, sz: number, yaw: number, lx: number, lz: number, hw: number, hd: number, top: number) => {
      const c = Math.cos(yaw), s = Math.sin(yaw), x = sx + lx * c + lz * s, z = sz - lx * s + lz * c
      this.boxes.push({ minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd, top: outsideHeight(x, z) + top })
    }

    // ---- the crashed observation plane: nose down in a shell hole, one wing torn off, the tail up
    {
      const S = RAIDS.sites.plane, yaw = 0.55, P: Part[] = []
      piece(P, cyl(0.28, 0.52, 6.2, 6), CANVAS, 0, 0.75, 0, Math.PI / 2 + 0.16, 0, 0) // fuselage, nose (−z) down
      piece(P, cyl(0.46, 0.46, 0.55, 12), METAL, 0, 0.3, -3.25, Math.PI / 2 + 0.16) // engine cowling
      piece(P, box(0.1, 2.3, 0.06), WOOD, 0.1, 0.55, -3.6, 0, 0, 0.9) // one propeller blade, bent into the mud
      piece(P, box(4.6, 0.07, 1.25), DOPE, -2.6, 0.62, -1.2, 0, 0.05, 0.08) // lower wing, left: still on
      piece(P, box(3.8, 0.07, 1.25), DOPE, 3.2, 0.18, -0.4, 0.1, -0.35, -0.12) // lower wing, right: torn off, lying flat
      piece(P, box(4.4, 0.07, 1.25), DOPE, -1.9, 1.55, -1.0, 0, 0.1, 0.32) // upper wing, slumped on its struts
      for (const sx of [-1.0, -3.2]) piece(P, box(0.05, 1.0, 0.05), WOOD, sx, 1.08, -1.1, 0, 0, 0.32)
      piece(P, box(0.06, 0.95, 0.85), CANVAS, 0, 1.75, 2.95, -0.16) // fin
      piece(P, box(2.3, 0.05, 0.7), DOPE, 0, 1.3, 2.85, -0.16) // tailplane
      piece(P, box(0.7, 0.05, 0.9), DARK, 0, 1.16, -0.4, 0.16) // the open cockpit
      piece(P, cyl(0.32, 0.32, 0.1, 12), DARK, 1.6, 0.32, -1.9, 0, 0, Math.PI / 2 - 0.3) // a wheel, off
      for (let i = 0; i < 7; i++) piece(P, box(0.3 + Math.random() * 0.5, 0.04, 0.2 + Math.random() * 0.4), i % 2 ? DOPE : METAL, -3 + Math.random() * 7, 0.04, 1 + Math.random() * 3, 0, Math.random() * 3, (Math.random() - 0.5) * 0.4)
      const m = bakeSite(P, S.x, S.z, yaw, mat); m.name = 'raid-plane'; this.group.add(m)
      for (const lz of [-2.4, -0.8, 0.8, 2.2]) solid(S.x, S.z, yaw, 0, lz, 0.55, 0.55, 1.2)
    }

    // ---- the abandoned artillery position: a sandbagged pit, a field gun still in it, shell boxes
    {
      const S = RAIDS.sites.guns, yaw = 0.2, P: Part[] = []
      const ringR = 4.6
      for (let i = 0; i < 44; i++) {
        const a = (i / 44) * Math.PI * 2
        if (Math.abs(Math.sin(a / 2)) < 0.16) continue // the opening at the back (+z), for the limber
        for (let row = 0; row < 3; row++) piece(P, sandbagGeometry(), BAG, Math.sin(a) * ringR, 0.08 + row * 0.15, Math.cos(a) * ringR, 0, a + (row % 2 ? 0.08 : 0), 0) // along the ring
        if (i % 3 === 0) solid(S.x, S.z, yaw, Math.sin(a) * ringR, Math.cos(a) * ringR, 0.5, 0.5, 0.45)
      }
      // the gun: wheels, axle, shield, barrel cocked up at the fog, trail back to the spade
      for (const sx of [-0.8, 0.8]) piece(P, cyl(0.62, 0.62, 0.1, 16), WOOD, sx, 0.62, 0, 0, 0, Math.PI / 2)
      piece(P, cyl(0.05, 0.05, 1.7, 6), METAL, 0, 0.62, 0, 0, 0, Math.PI / 2)
      piece(P, box(1.5, 0.95, 0.05), METAL, 0, 0.95, -0.35, -0.12)
      piece(P, cyl(0.075, 0.09, 2.7, 10), METAL, 0, 1.1, -1.0, Math.PI / 2 - 0.35)
      piece(P, box(0.34, 0.34, 0.7), METAL, 0, 0.82, 0.3, -0.35)
      piece(P, box(0.22, 0.2, 2.8), WOOD, 0, 0.4, 1.5, 0.22)
      piece(P, box(0.6, 0.35, 0.06), RUST, 0, 0.12, 2.85, 0.3)
      // spent cases and a tumbled stack of shells
      for (let i = 0; i < 12; i++) piece(P, cyl(0.06, 0.06, 0.32, 6), RUST, -2.4 + Math.random() * 1.8, 0.06, 1.2 + Math.random() * 1.6, Math.PI / 2, Math.random() * 3, 0)
      for (let i = 0; i < 6; i++) piece(P, cyl(0.07, 0.07, 0.5, 6), METAL, 2.1 + (i % 3) * 0.16, 0.25 + Math.floor(i / 3) * 0.15, 1.6, Math.PI / 2, 0, 0)
      const m = bakeSite(P, S.x, S.z, yaw, mat); m.name = 'raid-guns'; this.group.add(m)
      solid(S.x, S.z, yaw, 0, 0, 0.9, 0.7, 1.4)
    }

    // ---- the enemy listening post: a sandbagged hole with a tin roof, a periscope, a telephone and a wire reel
    {
      const S = RAIDS.sites.post, yaw = Math.PI + 0.3, P: Part[] = []
      for (let i = 0; i < 9; i++) {
        const a = -Math.PI / 2 + (i / 8) * Math.PI // a horseshoe facing +z (toward our line); open at the back
        for (let row = 0; row < 4; row++) piece(P, sandbagGeometry(), BAG, Math.sin(a) * 1.9, 0.08 + row * 0.15, Math.cos(a) * 1.9 - 0.2, 0, a + (row % 2) * 0.1, 0)
        solid(S.x, S.z, yaw, Math.sin(a) * 1.9, Math.cos(a) * 1.9 - 0.2, 0.4, 0.4, 0.6)
      }
      piece(P, box(2.6, 0.04, 1.9), RUST, 0, 1.0, 0.1, 0.12) // corrugated sheet roof (rust)
      for (const [x, z] of [[-1.1, -0.7], [1.1, -0.7]]) piece(P, box(0.1, 1.0, 0.1), WOOD, x, 0.5, z)
      piece(P, box(0.06, 1.4, 0.06), METAL, 0.5, 1.2, 1.2) // periscope
      piece(P, box(0.12, 0.08, 0.14), METAL, 0.5, 1.92, 1.22)
      piece(P, box(0.28, 0.2, 0.18), DARK, -0.7, 0.45, 0.6) // field telephone on a ledge
      piece(P, cyl(0.22, 0.22, 0.3, 12), WOOD, 0.9, 0.22, -1.0, 0, 0, Math.PI / 2) // cable reel
      const m = bakeSite(P, S.x, S.z, yaw, mat); m.name = 'raid-post'; this.group.add(m)
    }
    scene.add(this.group)
  }

  set visible(on: boolean) { this.group.visible = on }
}
