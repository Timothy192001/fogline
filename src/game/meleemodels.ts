// Melee weapon models (plan Step 42), made in code: the bayonet (fixed under the rifle's muzzle), the trench club
// and the entrenching tool. Original shapes in the guns' materials; each material merged to one mesh.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { gunMats } from './guns.ts'

type Mat = keyof ReturnType<typeof gunMats>

function group(parts: [Mat, THREE.BufferGeometry][], name: string): THREE.Group {
  const by = new Map<Mat, THREE.BufferGeometry[]>()
  for (const [m, g] of parts) {
    const ng = g.index ? g.toNonIndexed() : g
    ng.deleteAttribute('uv')
    by.set(m, [...(by.get(m) ?? []), ng])
  }
  const root = new THREE.Group()
  root.name = name
  for (const [m, gs] of by) {
    const mesh = new THREE.Mesh(mergeGeometries(gs)!, gunMats()[m])
    mesh.geometry.computeVertexNormals()
    mesh.frustumCulled = false
    root.add(mesh)
  }
  return root
}

function box(w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, rz = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d)
  g.rotateX(rx); g.rotateZ(rz)
  g.translate(x, y, z)
  return g
}
function rod(r0: number, r1: number, len: number, y0: number, seg = 8): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r1, r0, len, seg)
  g.translate(0, y0 + len / 2, 0)
  return g
}

/** The bayonet: a long single-edged blade from its muzzle ring forward along -z (origin at the ring). */
export function buildBayonet(): THREE.Group {
  // the blade: a flat four-sided taper, the back straight, to a point
  const blade = new THREE.CylinderGeometry(0.0008, 0.011, 0.4, 4, 1)
  blade.rotateY(Math.PI / 4)
  blade.scale(0.3, 1, 1.4)
  blade.rotateX(-Math.PI / 2)
  blade.translate(0, -0.024, -0.26)
  return group([
    ['worn', blade],
    ['steel', box(0.008, 0.03, 0.012, 0, -0.012, -0.055)], // cross guard
    ['steel', new THREE.TorusGeometry(0.011, 0.0025, 5, 10).translate(0, 0, -0.05)], // the muzzle ring
    ['wood', box(0.014, 0.022, 0.1, 0, -0.024, 0.0)], // grip under the barrel
    ['steel', box(0.016, 0.012, 0.014, 0, -0.022, 0.055)], // pommel on the lug
  ], 'bayonet')
}

/** The trench club: a wooden haft with a grip wrap and a heavy head studded with iron. Grip at the origin, head up +y. */
export function buildClub(): THREE.Group {
  const parts: [Mat, THREE.BufferGeometry][] = [
    ['wood', rod(0.017, 0.02, 0.4, -0.08)], // haft
    ['wood', rod(0.028, 0.034, 0.17, 0.3, 10)], // the head
    ['sling', rod(0.02, 0.02, 0.12, -0.06)], // leather grip wrap
    ['steel', rod(0.021, 0.021, 0.02, -0.1)], // butt cap
    ['steel', rod(0.036, 0.036, 0.018, 0.29, 10)], // iron band
  ]
  // hobnail studs round the head in three rings
  for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + r * 0.5
    const y = 0.34 + r * 0.045
    parts.push(['dark', box(0.012, 0.012, 0.012, Math.cos(a) * 0.035, y, Math.sin(a) * 0.035, a, 0.7)])
  }
  return group(parts, 'club')
}

/** The entrenching tool: a short wooden handle and a squared steel spade blade. Grip at the origin, blade up +y. */
export function buildSpade(): THREE.Group {
  const blade = new THREE.BoxGeometry(0.15, 0.17, 0.004, 3, 3)
  // dish it a little and round the tip
  const p = blade.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i)
    p.setZ(i, p.getZ(i) + (x * x) * 1.6)
    if (y > 0.05) p.setX(i, x * (1 - (y - 0.05) * 1.5))
  }
  blade.translate(0, 0.46, 0)
  return group([
    ['wood', rod(0.014, 0.016, 0.36, -0.05)], // handle
    ['dark', rod(0.017, 0.012, 0.08, 0.3)], // the socket
    ['dark', box(0.02, 0.05, 0.006, 0, 0.33, 0)], // straps down the handle
    ['worn', blade],
    ['steel', box(0.15, 0.01, 0.012, 0, 0.375, 0)], // the blade's top edge
  ], 'spade')
}
