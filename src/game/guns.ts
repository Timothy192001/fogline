// The guns: their numbers (damage, rate, magazine) and their 3D models, built in code.
// Models are generic period designs (a bolt-action service rifle, a top-break revolver, a pan-fed light
// machine gun, a pump-action trench shotgun) made from turned, lofted and bent shapes; no real product's
// look or markings are copied.
//
// Model space: metres, barrel along -z, the sight line runs along y = SIGHT_Y (see each gun's
// `sightY`), so aiming down the sights is just "put the gun at (0, -sightY, z)".
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export { GUNS, type GunId, type GunDef } from './rules/guns.ts'
import type { GunId } from './rules/guns.ts'

// ------------------------------------------------------------------ materials
let mats: ReturnType<typeof makeMats> | null = null

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  draw(c.getContext('2d')!)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 4
  return t
}

/** Oiled walnut: dark wavy grain, lighter where hands have worn it, the odd dent. */
function grainTexture(): THREE.CanvasTexture {
  // drawn at 64 x 256 and scaled up 4x: sharp enough for the rifle a hand's breadth from your eye
  return canvasTex(256, 1024, (g) => {
    g.scale(4, 4)
    g.fillStyle = '#5e3b22'
    g.fillRect(0, 0, 64, 256)
    // figure: broad soft bands of lighter and darker walnut under the grain lines
    for (let i = 0; i < 9; i++) {
      const x = Math.random() * 64, w = 6 + Math.random() * 16
      const gr = g.createLinearGradient(x - w, 0, x + w, 0)
      const c = Math.random() < 0.5 ? '35,18,6' : '125,82,45'
      gr.addColorStop(0, `rgba(${c},0)`); gr.addColorStop(0.5, `rgba(${c},${0.1 + Math.random() * 0.14})`); gr.addColorStop(1, `rgba(${c},0)`)
      g.fillStyle = gr; g.fillRect(0, 0, 64, 256)
    }
    for (let i = 0; i < 110; i++) {
      const x = Math.random() * 64
      const dark = Math.random() < 0.7
      g.strokeStyle = dark ? `rgba(${25 + Math.random() * 25},${12 + Math.random() * 12},4,${0.18 + Math.random() * 0.3})` : `rgba(140,95,55,${0.08 + Math.random() * 0.1})`
      g.lineWidth = 0.4 + Math.random() * 1.6
      g.beginPath()
      g.moveTo(x, 0)
      const f = 0.02 + Math.random() * 0.03, a = 1.5 + Math.random() * 3
      for (let y = 0; y <= 256; y += 8) g.lineTo(x + Math.sin(y * f + i) * a, y)
      g.stroke()
    }
    // pores: tiny dark flecks along the grain
    for (let i = 0; i < 2200; i++) { g.fillStyle = `rgba(20,10,4,${Math.random() * 0.35})`; g.fillRect(Math.random() * 64, Math.random() * 256, 0.3 + Math.random() * 0.4, 1 + Math.random() * 3) }
    // handling wear and mud
    for (let i = 0; i < 14; i++) {
      g.fillStyle = `rgba(160,120,80,${Math.random() * 0.12})`
      g.beginPath(); g.ellipse(Math.random() * 64, Math.random() * 256, 8 + Math.random() * 20, 18 + Math.random() * 40, 0, 0, 7); g.fill()
    }
    for (let i = 0; i < 10; i++) {
      g.fillStyle = `rgba(55,45,30,${0.15 + Math.random() * 0.2})`
      g.beginPath(); g.ellipse(Math.random() * 64, Math.random() * 256, 2 + Math.random() * 6, 2 + Math.random() * 8, 0, 0, 7); g.fill()
    }
  })
}

/** Blued steel, worn: fine polishing lines along the part, bright metal on the edges, rust freckles. */
function steelTexture(base: string, wear: number): THREE.CanvasTexture {
  return canvasTex(256, 256, (g) => {
    g.scale(2, 2)
    g.fillStyle = base
    g.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 260; i++) {
      g.fillStyle = Math.random() < 0.5 ? `rgba(0,0,0,${Math.random() * 0.12})` : `rgba(200,205,215,${Math.random() * 0.06})`
      g.fillRect(Math.random() * 128, Math.random() * 128, 0.5, 6 + Math.random() * 30)
    }
    for (let i = 0; i < 30 * wear; i++) {
      g.fillStyle = `rgba(170,170,175,${0.05 + Math.random() * 0.1})`
      g.beginPath(); g.ellipse(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 10, 4 + Math.random() * 18, 0, 0, 7); g.fill()
    }
    for (let i = 0; i < 70 * wear; i++) {
      g.fillStyle = `rgba(${90 + Math.random() * 40},${45 + Math.random() * 20},20,${0.15 + Math.random() * 0.35})`
      g.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 2, 1 + Math.random() * 2)
    }
  })
}

/** Paper shotgun hull: red card with a printed band, scuffed. */
function hullTexture(): THREE.CanvasTexture {
  return canvasTex(32, 64, (g) => {
    g.fillStyle = '#8a2a1e'; g.fillRect(0, 0, 32, 64)
    g.fillStyle = 'rgba(30,10,5,0.35)'; g.fillRect(0, 26, 32, 6)
    for (let i = 0; i < 120; i++) { g.fillStyle = `rgba(255,220,190,${Math.random() * 0.08})`; g.fillRect(Math.random() * 32, Math.random() * 64, 1, 3) }
  })
}

function makeMats() {
  return {
    wood: new THREE.MeshStandardMaterial({ map: grainTexture(), roughness: 0.48, metalness: 0 }),
    steel: new THREE.MeshStandardMaterial({ map: steelTexture('#2a2d33', 1), roughness: 0.46, metalness: 0.6, envMapIntensity: 0.6 }),
    worn: new THREE.MeshStandardMaterial({ map: steelTexture('#5a5b60', 0.4), roughness: 0.36, metalness: 0.75, envMapIntensity: 0.7 }),
    dark: new THREE.MeshStandardMaterial({ map: steelTexture('#202226', 1.4), roughness: 0.62, metalness: 0.5, envMapIntensity: 0.5 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xa8843c, roughness: 0.35, metalness: 0.9, envMapIntensity: 0.8 }),
    grip: new THREE.MeshStandardMaterial({ color: 0x1c1814, roughness: 0.6 }),
    bore: new THREE.MeshBasicMaterial({ color: 0x050505 }),
    sling: new THREE.MeshStandardMaterial({ color: 0x5a4027, roughness: 0.85 }),
    hull: new THREE.MeshStandardMaterial({ map: hullTexture(), roughness: 0.8 }),
  }
}
export function gunMats() {
  return (mats ??= makeMats())
}

/** Step 86: gun finishes (medal unlocks) tint the shared gun materials: [steel colour, wood colour, steel roughness
 *  change]. Tim: change these. Every gun model shares the materials, so the Crate's and the racks' guns wear it too. */
export const FINISHES: Record<string, { steel: number; wood: number; rough: number }> = {
  fin_issue: { steel: 0xffffff, wood: 0xffffff, rough: 0 },
  fin_blued: { steel: 0x8796c8, wood: 0xe6dccf, rough: -0.12 },
  fin_oiled: { steel: 0xeeeeee, wood: 0x8a5a40, rough: -0.06 },
  fin_trench: { steel: 0xb28a66, wood: 0xa8a090, rough: 0.2 },
}
let finishRough: Record<string, number> | null = null
export function setGunFinish(id: string): void {
  const f = FINISHES[id] ?? FINISHES.fin_issue, m = gunMats()
  finishRough ??= { steel: m.steel.roughness, worn: m.worn.roughness, dark: m.dark.roughness }
  for (const k of ['steel', 'worn', 'dark'] as const) { m[k].color.setHex(f.steel); m[k].roughness = Math.min(1, Math.max(0.05, finishRough[k] + f.rough)) }
  m.wood.color.setHex(f.wood)
}

// ------------------------------------------------------------------ helpers
/** Box from (z0..z1) along the gun with given width/height, centre y. */
function bar(w: number, h: number, z0: number, z1: number, y: number, x = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, Math.abs(z1 - z0))
  g.translate(x, y, (z0 + z1) / 2)
  return g
}
function tube(r: number, z0: number, z1: number, y: number, x = 0, seg = 10, r1 = r): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r1, r, Math.abs(z1 - z0), seg)
  g.rotateX(Math.PI / 2)
  g.translate(x, y, (z0 + z1) / 2)
  return g
}
/** A turned part (barrel, cylinder, cap): [radius, z] pairs in increasing z, spun round the line (x, y). */
function lathe(prof: [number, number][], y: number, x = 0, seg = 14): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(prof.map(([r, z]) => new THREE.Vector2(Math.max(r, 1e-4), z)), seg)
  g.rotateX(Math.PI / 2)
  g.translate(x, y, 0)
  return g
}
/**
 * A bent rod (trigger guard, trigger, sling swivel): an arc of radius R through `arc` radians in the y/z
 * plane (the gun's side view), centred at (y, z). At `start` 0 the arc begins at the back (+z) and runs down
 * under the centre: `arc` PI is a U hanging down (a trigger guard); `sz` stretches it along the gun.
 */
function bend(R: number, r: number, arc: number, y: number, z: number, start = 0, x = 0, sz = 1): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(R, r, 4, arc > 4 ? 10 : 12, arc)
  // the torus arc starts on +x and turns toward +y; +x is turned to +z (behind) and the arc runs downward
  g.rotateZ(Math.PI + start)
  g.rotateY(Math.PI / 2)
  g.scale(1, 1, sz)
  g.translate(x, y, z)
  return g
}
/**
 * A hand grip (revolver butt, machine-gun pistol grip): stations [d, back, front, width] going d metres down
 * the grip, raked back by `rake` radians from straight down, hung from (y, z).
 */
function gripLoft(st: [number, number, number, number][], y: number, z: number, rake: number): THREE.BufferGeometry {
  const g = loft(st)
  g.rotateX(Math.PI / 2 - rake)
  g.translate(0, y, z)
  return g
}
/** A tapered wooden profile: list of [z, top, bottom, width] stations, lofted into a solid. */
function loft(st: [number, number, number, number][], yOff = 0): THREE.BufferGeometry {
  const pos: number[] = []
  const idx: number[] = []
  // 12 points round each station (a rectangle with well-rounded corners, like shaped wood)
  const ring = (z: number, top: number, bot: number, w: number) => {
    const hw = w / 2, hh = (top - bot) / 2, cy = (top + bot) / 2 + yOff
    const c = Math.min(hw, hh) * 0.55
    const pts: [number, number][] = []
    const corners: [number, number, number][] = [[hw - c, hh - c, 0], [-hw + c, hh - c, Math.PI / 2], [-hw + c, -hh + c, Math.PI], [hw - c, -hh + c, Math.PI * 1.5]]
    for (const [cx, cyy, a0] of corners) for (let k = 0; k < 3; k++) { const a = a0 + (k / 2) * (Math.PI / 2); pts.push([cx + Math.cos(a) * c, cyy + Math.sin(a) * c]) }
    return pts.reverse().map(([x, y]) => [x, cy + y, z])
  }
  const N = 12
  for (const s of st) for (const p of ring(...s)) pos.push(...p)
  for (let i = 0; i < st.length - 1; i++) for (let k = 0; k < N; k++) {
    const a = i * N + k, b = i * N + ((k + 1) % N), c = a + N, d = b + N
    // stations run toward -z or +z: keep the faces pointing out either way
    if (st[i + 1][0] < st[i][0]) idx.push(a, c, b, b, c, d)
    else idx.push(a, b, c, b, d, c)
  }
  const flip = st[1][0] > st[0][0]
  for (const i of [0, st.length - 1]) for (let k = 1; k < N - 1; k++) {
    const o = i * N
    if ((i === 0) === flip) idx.push(o, o + k + 1, o + k)
    else idx.push(o, o + k, o + k + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals() // shared corners: smooth wood, not facets
  // grain runs along the gun
  const p = g.getAttribute('position')
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * 4 + p.getY(i) * 3; uv[i * 2 + 1] = p.getZ(i) * 1.2 }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return g
}
/** A leather sling: a flat strap through the given points (it hangs in the y/z plane, width across x). */
function strap(pts: THREE.Vector3[], w = 0.026, t = 0.003): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(pts)
  const n = 20
  const pos: number[] = [], idx: number[] = []
  const X = new THREE.Vector3(1, 0, 0), tan = new THREE.Vector3(), nrm = new THREE.Vector3()
  for (let i = 0; i <= n; i++) {
    const p = curve.getPoint(i / n)
    curve.getTangent(i / n, tan)
    nrm.crossVectors(tan, X).normalize().multiplyScalar(t / 2)
    for (const [sx, sn] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) pos.push(p.x + sx * w / 2 + nrm.x * sn, p.y + nrm.y * sn, p.z + nrm.z * sn)
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
    const a = i * 4 + k, b = i * 4 + ((k + 1) % 4), c = a + 4, d = b + 4
    idx.push(a, b, c, b, d, c)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((n + 1) * 8), 2))
  return g
}
const merge = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => {
  if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2))
  if (!g.getAttribute('normal')) g.computeVertexNormals()
  return g
}), false)!
/** A disc lying flat on the gun's side (normal along x): screw heads, dials, marking discs. */
function sideDisc(r: number, t: number, x: number, y: number, z: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, t, 14)
  g.rotateZ(Math.PI / 2)
  g.translate(x, y, z)
  return g
}
/** A slotted screw head on the right side. */
function screw(x: number, y: number, z: number): THREE.BufferGeometry {
  return merge([sideDisc(0.0035, 0.0016, x, y, z), bar(0.0012, 0.0055, z - 0.0006, z + 0.0006, y, x + 0.001)])
}
/** Spun copies of a part round the line (x 0, y): flutes, ribs, chambers. */
function around(n: number, y: number, make: () => THREE.BufferGeometry, a0 = 0): THREE.BufferGeometry[] {
  return Array.from({ length: n }, (_, i) => { const g = make(); g.rotateZ(a0 + (i / n) * Math.PI * 2); g.translate(0, y, 0); return g })
}

export interface GunModel {
  root: THREE.Group
  /** Moving parts the animations drive. */
  parts: Record<string, THREE.Object3D>
  /** Where the bullet and flash come out, in model space. */
  muzzle: THREE.Vector3
  /** Where empty cases fly out from. */
  ejector: THREE.Vector3
  /** Height of the sight line above the model origin. */
  sightY: number
  /** Where the hands hold it (model space). */
  gripR: THREE.Vector3
  gripL: THREE.Vector3
  /** Where the right hand goes to work the action (rifle bolt knob). */
  action?: THREE.Vector3
  /** Box-magazine guns (Step 38): the way the magazine comes out (model space, unit), and the slide's travel (m). */
  magOut?: THREE.Vector3
  slideBack?: number
}

function finish(root: THREE.Group): void {
  root.traverse((o) => { if (o instanceof THREE.Mesh) o.frustumCulled = false })
}

// ------------------------------------------------------------------ rifle
function buildRifle(): GunModel {
  const M = gunMats()
  const root = new THREE.Group()
  // wood: butt with a comb, a slim wrist for the hand, the fore-end running almost to the muzzle
  const stock = loft([
    [0.468, 0.016, -0.118, 0.040],
    [0.44, 0.02, -0.114, 0.043],
    [0.36, 0.022, -0.1, 0.044],
    [0.26, 0.012, -0.078, 0.040],
    [0.17, -0.002, -0.06, 0.031],
    [0.1, -0.006, -0.064, 0.03],
    [0.05, -0.004, -0.05, 0.036],
    [-0.02, -0.002, -0.044, 0.04],
    [-0.12, -0.002, -0.04, 0.04],
    [-0.3, -0.002, -0.034, 0.036],
    [-0.5, 0.0, -0.028, 0.03],
    [-0.522, 0.0, -0.022, 0.026],
  ])
  const guard = loft([
    [-0.115, 0.028, 0.0, 0.034],
    [-0.3, 0.026, 0.0, 0.032],
    [-0.51, 0.022, 0.0, 0.028],
  ])
  root.add(new THREE.Mesh(merge([stock, guard]), M.wood))
  // blued steel
  const steel = merge([
    // barrel: stepped taper out to a crowned muzzle
    lathe([[0, -0.69], [0.0062, -0.69], [0.0078, -0.687], [0.0082, -0.68], [0.0085, -0.6], [0.0095, -0.5], [0.0112, -0.25], [0.0125, -0.12], [0.0125, -0.1], [0, -0.1]], 0.012, 0, 12),
    // receiver: a round body with a ring at the front, tang running back over the wrist
    lathe([[0, -0.118], [0.0165, -0.116], [0.0178, -0.11], [0.0178, -0.062], [0.0156, -0.056], [0.0156, 0.068], [0.012, 0.074], [0, 0.076]], 0.014, 0, 12),
    bar(0.026, 0.012, 0.06, -0.1, 0.0),
    bar(0.012, 0.004, 0.07, 0.165, 0.005),
    // magazine box and floor plate
    bar(0.022, 0.046, -0.02, -0.096, -0.06),
    bar(0.026, 0.004, -0.014, -0.1, -0.084),
    // trigger guard (a bent strap) and a curved trigger
    bend(0.022, 0.0026, Math.PI, -0.048, 0.03, 0, 0, 1.25),
    bend(0.016, 0.0022, 1.2, -0.046, 0.014, -0.6),
    // butt plate, wrapping over the heel
    bar(0.044, 0.138, 0.466, 0.474, -0.051),
    bar(0.04, 0.004, 0.44, 0.474, 0.017),
    // barrel bands with sling swivels
    bar(0.043, 0.064, -0.3, -0.312, -0.003), bend(0.008, 0.0017, Math.PI * 2, -0.042, -0.306),
    bar(0.037, 0.058, -0.43, -0.44, -0.001),
    // nose cap, bayonet lug, cleaning rod
    bar(0.034, 0.036, -0.515, -0.558, 0.006),
    bar(0.006, 0.008, -0.53, -0.57, -0.017),
    tube(0.0026, -0.52, -0.662, -0.011, 0, 6), lathe([[0, -0.668], [0.0038, -0.666], [0.0038, -0.658], [0, -0.656]], -0.011, 0, 8),
    // rear sight: base, a folded ladder leaf, and the U-notch (sight line through it at y 0.052)
    bar(0.022, 0.012, -0.115, -0.155, 0.031),
    bar(0.016, 0.003, -0.128, -0.18, 0.0385),
    bar(0.02, 0.004, -0.15, -0.158, 0.041),
    bar(0.0065, 0.012, -0.124, -0.128, 0.05, -0.0058),
    bar(0.0065, 0.012, -0.124, -0.128, 0.05, 0.0058),
    bar(0.018, 0.006, -0.124, -0.128, 0.042),
    // front sight: a thin blade on a ring, with protecting ears either side
    bar(0.0022, 0.02, -0.6, -0.606, 0.042),
    bar(0.0026, 0.032, -0.596, -0.61, 0.038, -0.009),
    bar(0.0026, 0.032, -0.596, -0.61, 0.038, 0.009),
    lathe([[0, -0.613], [0.012, -0.612], [0.012, -0.594], [0, -0.593]], 0.012, 0, 12),
    bar(0.022, 0.014, -0.594, -0.612, 0.025),
    // butt swivel
    bend(0.008, 0.0017, Math.PI * 2, -0.114, 0.36),
    // receiver: flat sides below the round top, and the charger bridge arching over the bolt way
    bar(0.034, 0.02, -0.112, 0.06, 0.004),
    bar(0.005, 0.01, 0.018, 0.03, 0.031, -0.0125), bar(0.005, 0.01, 0.018, 0.03, 0.031, 0.0125),
    bar(0.03, 0.004, 0.016, 0.032, 0.037),
    // magazine cut-off plate (right) and the safety catch (left, by the thumb)
    bar(0.003, 0.009, -0.07, -0.042, 0.004, 0.018),
    bar(0.004, 0.007, 0.046, 0.074, 0.018, -0.0185), bar(0.006, 0.006, 0.07, 0.078, 0.024, -0.0185),
    // magazine: ribbed sides and a catch in front of the trigger guard
    bar(0.023, 0.003, -0.024, -0.092, -0.045), bar(0.023, 0.003, -0.024, -0.092, -0.07),
    bar(0.008, 0.012, -0.01, -0.018, -0.058),
    // screws through the furniture (heads on the right side)
    ...[[-0.306, -0.003, 0.0222], [-0.435, -0.001, 0.0192], [-0.535, 0.002, 0.0177], [0.05, -0.03, 0.0185], [0.2, -0.035, 0.0165]].map(([z, y, x]) => screw(x, y, z)),
    // long-range 'volley' sight dial on the left of the fore-end
    sideDisc(0.012, 0.002, -0.0195, -0.01, -0.21), bar(0.002, 0.003, -0.2, -0.22, -0.004, -0.021),
  ])
  root.add(new THREE.Mesh(steel, M.steel))
  // brass marking disc let into the butt, and finger grooves cut along the fore-end
  root.add(new THREE.Mesh(sideDisc(0.016, 0.0015, 0.0215, -0.048, 0.3), M.brass))
  root.add(new THREE.Mesh(merge([-1, 1].map((sx) => bar(0.0016, 0.005, -0.13, -0.27, -0.014, sx * 0.0198))), M.grip))
  const bore = new THREE.Mesh(tube(0.0034, -0.6905, -0.689, 0.012, 0, 8), M.bore)
  root.add(bore)
  // the bolt: a body that slides back, with a handle that turns up (handle.children[1] is the knob)
  const bolt = new THREE.Group()
  bolt.position.set(0, 0.022, -0.02)
  const boltBody = new THREE.Mesh(merge([tube(0.0075, 0.1, -0.06, 0, 0, 10), bar(0.012, 0.012, 0.1, 0.12, 0.0), bar(0.004, 0.01, 0.112, 0.124, 0.008),
    // the cocking piece at the back: a knurled knob you can feel is cocked
    tube(0.0085, 0.12, 0.146, 0.001, 0, 12), ...[0.126, 0.132, 0.138].map((z) => tube(0.0092, z - 0.0015, z + 0.0015, 0.001, 0, 12)), bar(0.004, 0.006, 0.12, 0.15, 0.009)]), M.worn)
  const handle = new THREE.Group()
  handle.position.set(0, 0, 0.07)
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0045, 0.06, 6), M.worn)
  arm.rotation.z = Math.PI / 2 + 0.25
  arm.position.set(0.03, -0.007, 0)
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 6), M.worn)
  knob.position.set(0.058, -0.015, 0)
  handle.add(arm, knob)
  bolt.add(boltBody, handle)
  root.add(bolt)
  // a charger clip of 5 rounds (shown in the hand during reload)
  const clip = new THREE.Group()
  const round = lathe([[0, -0.0375], [0.006, -0.0375], [0.006, 0.012], [0.0045, 0.022], [0.0042, 0.028], [0.0032, 0.0375], [0, 0.039]], 0, 0, 8)
  round.rotateX(-Math.PI / 2) // point up
  const rounds = merge(Array.from({ length: 5 }, (_, i) => { const g = round.clone(); g.translate(0, 0.0375, (i - 2) * 0.0115); return g }))
  clip.add(new THREE.Mesh(rounds, M.brass))
  clip.add(new THREE.Mesh(bar(0.012, 0.004, -0.03, 0.03, 0), M.steel))
  clip.visible = false
  root.add(clip)
  // a leather sling, front swivel to butt swivel, hanging slack
  root.add(new THREE.Mesh(strap([new THREE.Vector3(0, -0.05, -0.306), new THREE.Vector3(0, -0.12, -0.16), new THREE.Vector3(0, -0.15, 0.06), new THREE.Vector3(0, -0.13, 0.28), new THREE.Vector3(0, -0.122, 0.36)]), M.sling))
  finish(root)
  return {
    root, parts: { bolt, handle, clip },
    muzzle: new THREE.Vector3(0, 0.012, -0.69), ejector: new THREE.Vector3(0.02, 0.03, -0.04),
    sightY: 0.052,
    gripR: new THREE.Vector3(0.0, -0.03, 0.1), gripL: new THREE.Vector3(-0.0, -0.03, -0.27),
    action: new THREE.Vector3(0.06, 0.004, 0.05),
  }
}

// ------------------------------------------------------------------ revolver
function buildPistol(): GunModel {
  const M = gunMats()
  const root = new THREE.Group()
  // the part that tips down on reload: barrel + cylinder, hinged at the front-bottom of the frame
  const top = new THREE.Group()
  top.position.set(0, -0.01, -0.035)
  const topG = merge([
    lathe([[0, -0.135], [0.0062, -0.135], [0.0074, -0.131], [0.0078, -0.02], [0.0098, -0.012], [0.0098, 0.0], [0, 0.0]], 0.03, 0, 14), // barrel
    bar(0.007, 0.01, 0.0, -0.132, 0.039), // rib on top
    bar(0.0025, 0.009, -0.118, -0.128, 0.0515), // front sight blade
    bar(0.012, 0.016, -0.004, -0.05, 0.016), // hinge lug under the barrel
    bar(0.016, 0.01, 0.062, 0.0, 0.042), // top strap
    bar(0.024, 0.012, 0.062, 0.074, 0.04), // latch
    bar(0.004, 0.006, 0.07, 0.074, 0.049, -0.004), bar(0.004, 0.006, 0.07, 0.074, 0.049, 0.004), // rear notch in the latch
  ])
  top.add(new THREE.Mesh(topG, M.steel))
  top.add(new THREE.Mesh(tube(0.0028, -0.1355, -0.134, 0.03, 0, 8), M.bore))
  // the cylinder: fluted, six brass case heads showing at the back (it turns a sixth on each shot)
  const cyl = new THREE.Group()
  cyl.position.set(0, 0.02, 0)
  cyl.add(new THREE.Mesh(lathe([[0, 0.012], [0.017, 0.012], [0.0192, 0.015], [0.0192, 0.053], [0.017, 0.056], [0, 0.056]], 0, 0, 18), M.worn))
  cyl.add(new THREE.Mesh(merge(around(6, 0, () => bar(0.0045, 0.0025, 0.02, 0.046, 0.0188), Math.PI / 6)), M.dark))
  cyl.add(new THREE.Mesh(merge(around(6, 0, () => lathe([[0, 0.0558], [0.0046, 0.0558], [0.0046, 0.0572], [0, 0.0572]], 0.0108, 0, 8))), M.brass))
  top.add(cyl)
  root.add(top)
  const frame = merge([
    bar(0.02, 0.036, 0.045, -0.04, 0.002), // frame under the cylinder
    bar(0.018, 0.032, 0.066, 0.056, 0.02), // standing breech
    bend(0.014, 0.0022, Math.PI, -0.026, 0.026, 0, 0, 1.2), // trigger guard
    bend(0.012, 0.002, 1.2, -0.022, 0.016, -0.6), // trigger
    bar(0.014, 0.012, 0.075, 0.062, 0.006), // frame top behind the cylinder
    bar(0.019, 0.03, 0.04, 0.082, -0.008), // frame back to the grip
  ])
  root.add(new THREE.Mesh(frame, M.steel))
  // hammer with a chequered spur
  const hammer = new THREE.Group()
  hammer.position.set(0, 0.01, 0.066)
  hammer.add(new THREE.Mesh(merge([bar(0.006, 0.024, 0.0, 0.01, 0.006), bar(0.008, 0.006, 0.006, 0.02, 0.02)]), M.worn))
  root.add(hammer)
  // the grip: a bird's-head butt, dark chequered panels, a lanyard ring
  const grip = gripLoft([
    [0.0, 0.017, -0.016, 0.026],
    [0.03, 0.019, -0.018, 0.031],
    [0.07, 0.02, -0.016, 0.032],
    [0.095, 0.017, -0.011, 0.028],
    [0.106, 0.01, -0.005, 0.021],
  ], -0.006, 0.07, 0.38)
  root.add(new THREE.Mesh(grip, M.grip))
  root.add(new THREE.Mesh(bend(0.007, 0.0015, Math.PI * 2, -0.104, 0.118), M.steel)) // lanyard ring
  const shells = new THREE.Group()
  root.add(shells)
  finish(root)
  return {
    root, parts: { top, cyl, shells, hammer },
    muzzle: new THREE.Vector3(0, 0.02, -0.17), ejector: new THREE.Vector3(0, 0.02, 0.03),
    sightY: 0.047,
    gripR: new THREE.Vector3(0, -0.045, 0.085), gripL: new THREE.Vector3(-0.01, -0.06, 0.075),
  }
}

// ------------------------------------------------------------------ light machine gun
export function fitBelt(model: GunModel): void {
  const M = gunMats()
  const { pan, carry } = model.parts
  carry.visible = false
  pan.clear()
  model.gripL.set(-0.006, -0.046, -0.294)
  // Same attachment origin as the pan. Slide the whole assembly out to the left on reload.
  const box = new THREE.Mesh(merge([
    bar(0.092, 0.128, -0.075, 0.065, -0.135, -0.016),
    bar(0.096, 0.008, -0.078, 0.068, -0.073, -0.016),
    ...[-0.05, 0.04].map(z => bar(0.095, 0.13, z, z + 0.006, -0.135, -0.016)),
  ]), M.grip)
  const rounds = Array.from({length: 5}, (_, i) => {
    const x = -0.02 - i * 0.014, y = -0.027 - 0.002 * i * i
    return merge([tube(0.006, -0.023, 0.04, y, x), tube(0.001, -0.046, -0.023, y, x, 8, 0.005)])
  })
  const links = rounds.map((_, i) => {
    const x = -0.02 - i * 0.014, y = -0.027 - 0.002 * i * i
    return merge([tube(0.0066, -0.01, 0.012, y, x), bar(0.017, 0.003, -0.004, 0.006, y, x)])
  })
  const patina = M.brass.clone()
  patina.color.setHex(0x826743)
  patina.roughness = 0.52
  pan.add(box, new THREE.Mesh(merge(rounds), patina), new THREE.Mesh(merge(links), M.steel))
  const guard = loft([[-0.2, -0.024, -0.044, 0.05], [-0.22, -0.014, -0.058, 0.069],
    [-0.31, -0.014, -0.058, 0.069], [-0.33, -0.024, -0.044, 0.05]])
  model.root.add(new THREE.Mesh(guard, M.wood))
  const rails = merge([
    ...[-1, 1].map(s => bar(0.005, 0.012, 0.15, 0.16, 0.047, s * 0.006)),
    ...[-0.52,-0.36,-0.14].map(z => tube(0.037, z, z + 0.009, 0, 0, 24)),
    bar(0.044, 0.006, -0.105, 0.135, 0.028),
    ...Array.from({length: 9}, (_, i) => bar(0.042, 0.003, i * 0.008, i * 0.008 + 0.003, 0.032)),
  ])
  model.root.add(new THREE.Mesh(rails, M.worn))
  model.sightY = 0.054
  finish(model.root)
}

function buildMg(): GunModel {
  const M = gunMats()
  const root = new THREE.Group()
  const wood = merge([
    loft([[0.43, 0.004, -0.104, 0.04], [0.4, 0.01, -0.098, 0.042], [0.3, 0.012, -0.07, 0.04], [0.19, 0.006, -0.042, 0.034]]),
    // a pistol grip, raked back
    gripLoft([[0.0, 0.016, -0.016, 0.028], [0.05, 0.018, -0.017, 0.03], [0.085, 0.016, -0.013, 0.028], [0.092, 0.01, -0.008, 0.022]], -0.034, 0.122, 0.3),
  ])
  root.add(new THREE.Mesh(wood, M.wood))
  const steel = merge([
    bar(0.04, 0.05, 0.19, -0.12, 0.0), // receiver
    bar(0.034, 0.012, 0.15, -0.1, -0.03), // trigger housing
    // the cooling jacket: a fat shroud with rings at each end and a tapered front
    lathe([[0, -0.64], [0.012, -0.64], [0.03, -0.6], [0.034, -0.58], [0.034, -0.14], [0.036, -0.135], [0.036, -0.12], [0, -0.12]], 0.0, 0, 24),
    lathe([[0, -0.57], [0.0362, -0.57], [0.0362, -0.555], [0, -0.555]], 0, 0, 24),
    // muzzle with a cone flash hider
    lathe([[0, -0.75], [0.016, -0.75], [0.011, -0.71], [0.0095, -0.7], [0.0095, -0.64], [0, -0.64]], 0.0, 0, 14),
    bar(0.004, 0.02, -0.6, -0.606, 0.044), // front sight
    bar(0.016, 0.012, 0.165, 0.145, 0.034, -0.007), bar(0.016, 0.012, 0.165, 0.145, 0.034, 0.007), // rear sight
    bend(0.02, 0.0025, Math.PI, -0.04, 0.12, 0, 0, 1.2), // trigger guard
    bend(0.014, 0.0022, 1.2, -0.042, 0.106, -0.6), // trigger
    // gas cylinder under the jacket, bipod legs folded forward along it, a carrying handle on top
    tube(0.008, -0.12, -0.55, -0.044, 0, 8),
    tube(0.0045, -0.2, -0.56, -0.05, -0.018, 6), tube(0.0045, -0.2, -0.56, -0.05, 0.018, 6),
    bar(0.05, 0.01, -0.18, -0.21, -0.042),

    // cocking handle on the right, butt plate
    bar(0.02, 0.008, 0.03, 0.015, 0.006, 0.028),
    bar(0.042, 0.112, 0.43, 0.438, -0.05),
  ])
  root.add(new THREE.Mesh(steel, M.dark))
  // the fins of the cooling jacket, showing through cut-outs as ribs along it
  root.add(new THREE.Mesh(merge(around(16, 0, () => bar(0.004, 0.004, -0.15, -0.55, 0.034))), M.dark))
  root.add(new THREE.Mesh(tube(0.006, -0.7505, -0.749, 0, 0, 10), M.bore))
  // flat pan magazine on top: ribbed, with a hub (turns a step each shot)
  const pan = new THREE.Group()
  pan.position.set(0, 0.04, 0.0)
  pan.add(new THREE.Mesh(merge([
    new THREE.CylinderGeometry(0.11, 0.11, 0.026, 28),
    ...Array.from({ length: 12 }, (_, i) => { const g = new THREE.BoxGeometry(0.09, 0.004, 0.008); g.translate(0.055, 0.014, 0); g.rotateY((i / 12) * Math.PI * 2); return g }),
  ]), M.worn))
  pan.add(new THREE.Mesh(merge([new THREE.CylinderGeometry(0.022, 0.026, 0.036, 14), new THREE.CylinderGeometry(0.105, 0.105, 0.004, 28).translate(0, -0.012, 0)]), M.dark))
  const carry = new THREE.Mesh(bend(0.03, 0.004, Math.PI, 0.036, -0.28, Math.PI, 0, 1.4), M.dark)
  root.add(pan, carry)
  finish(root)
  return {
    root, parts: { pan, carry },
    muzzle: new THREE.Vector3(0, 0, -0.75), ejector: new THREE.Vector3(0.025, -0.01, 0.0),
    sightY: 0.04,
    gripR: new THREE.Vector3(0, -0.06, 0.1), gripL: new THREE.Vector3(-0.02, -0.035, -0.2),
  }
}

// ------------------------------------------------------------------ trench shotgun
/** One shotgun shell: red paper hull with a brass head (along +y, base at 0). */
export function shellGeometry(): { hull: THREE.BufferGeometry; head: THREE.BufferGeometry } {
  const hull = lathe([[0, 0.012], [0.0098, 0.012], [0.0098, 0.06], [0.006, 0.0625], [0, 0.063]], 0, 0, 10)
  const head = lathe([[0, 0], [0.0108, 0], [0.0108, 0.0016], [0.01, 0.0018], [0.0101, 0.0125], [0, 0.0125]], 0, 0, 10)
  for (const g of [hull, head]) g.rotateX(-Math.PI / 2)
  return { hull, head }
}

function buildShotgun(): GunModel {
  const M = gunMats()
  const root = new THREE.Group()
  // straight-wristed stock
  const stock = loft([
    [0.098, 0.022, -0.03, 0.033],
    [0.15, 0.012, -0.044, 0.03],
    [0.22, 0.01, -0.062, 0.033],
    [0.31, 0.014, -0.088, 0.04],
    [0.44, 0.016, -0.116, 0.042],
    [0.456, 0.016, -0.118, 0.041],
  ])
  root.add(new THREE.Mesh(stock, M.wood))
  const steel = merge([
    // receiver: a tall box with a rounded top, ejection port on the right, loading port underneath
    bar(0.034, 0.05, 0.1, -0.09, -0.004),
    lathe([[0, -0.09], [0.017, -0.09], [0.017, 0.1], [0, 0.1]], 0.016, 0, 14),
    bar(0.02, 0.006, 0.1, 0.18, 0.02), // tang over the wrist
    // barrel and the magazine tube under it, with its cap
    lathe([[0, -0.565], [0.0092, -0.565], [0.0105, -0.56], [0.0105, -0.12], [0.0118, -0.11], [0.0118, -0.09], [0, -0.09]], 0.016, 0, 16),
    lathe([[0, -0.505], [0.0098, -0.505], [0.0098, -0.09], [0, -0.09]], -0.014, 0, 12),
    lathe([[0, -0.53], [0.007, -0.53], [0.0105, -0.522], [0.0105, -0.5], [0, -0.5]], -0.014, 0, 12),
    // the clamp joining barrel and tube, with a bayonet lug and a sling swivel
    bar(0.024, 0.046, -0.49, -0.51, 0.001),
    bar(0.006, 0.008, -0.51, -0.55, -0.026),
    bend(0.008, 0.0017, Math.PI * 2, -0.034, -0.5),
    // bead front sight on a stud
    bar(0.006, 0.006, -0.548, -0.556, 0.03),
    // trigger guard and trigger
    bend(0.02, 0.0026, Math.PI, -0.032, 0.075, 0, 0, 1.2),
    bend(0.014, 0.0022, 1.2, -0.034, 0.061, -0.6),
    // butt plate, butt swivel
    bar(0.042, 0.136, 0.456, 0.464, -0.051),
    bend(0.008, 0.0017, Math.PI * 2, -0.114, 0.36),
    // heat shield: a perforated half-tube over the barrel (slats with gaps, on two side rails)
    ...Array.from({ length: 11 }, (_, i) => {
      const g = new THREE.CylinderGeometry(0.0165, 0.0165, 0.02, 14, 1, true, -Math.PI / 2, Math.PI)
      g.rotateX(Math.PI / 2); g.rotateZ(Math.PI / 2)
      g.translate(0, 0.016, -0.135 - i * 0.03)
      return g
    }),
    bar(0.003, 0.004, -0.125, -0.455, 0.016, 0.0158), bar(0.003, 0.004, -0.125, -0.455, 0.016, -0.0158),
  ])
  root.add(new THREE.Mesh(steel, M.steel))
  root.add(new THREE.Mesh(merge([
    bar(0.002, 0.018, -0.05, 0.03, 0.012, 0.0172), // ejection port (dark opening)
    bar(0.022, 0.002, -0.06, 0.04, -0.03), // loading port
    bar(0.006, 0.002, -0.09, 0.1, 0.0335), // sighting groove
  ]), M.bore))
  root.add(new THREE.Mesh(tube(0.0075, -0.5655, -0.564, 0.016, 0, 10), M.bore))
  root.add(new THREE.Mesh(lathe([[0, -0.554], [0.0026, -0.554], [0.0026, -0.548], [0, -0.548]], 0.0352, 0, 8), M.brass))
  // the pump: a grooved wooden slide on the magazine tube, with its two action bars into the receiver
  const pump = new THREE.Group()
  pump.add(new THREE.Mesh(loft([[-0.16, 0.002, -0.03, 0.036], [-0.17, 0.006, -0.034, 0.04], [-0.31, 0.006, -0.034, 0.04], [-0.32, 0.002, -0.03, 0.036]]), M.wood))
  pump.add(new THREE.Mesh(merge([
    ...Array.from({ length: 9 }, (_, i) => bar(0.041, 0.0025, -0.18 - i * 0.015, -0.186 - i * 0.015, -0.031)),
    ...[-1, 1].map((s) => bar(0.0025, 0.0025, -0.185 - 0, -0.305, -0.01, s * 0.0202)),
  ]), M.grip))
  pump.add(new THREE.Mesh(merge([bar(0.003, 0.006, -0.08, -0.17, -0.012, 0.014), bar(0.003, 0.006, -0.08, -0.17, -0.012, -0.014)]), M.worn))
  root.add(pump)
  // an exposed hammer at the back of the receiver
  const hammer = new THREE.Group()
  hammer.position.set(0, 0.02, 0.1)
  hammer.add(new THREE.Mesh(merge([bar(0.006, 0.02, 0.0, 0.01, 0.006), bar(0.008, 0.006, 0.004, 0.02, 0.016)]), M.worn))
  root.add(hammer)
  // a shell in the hand while loading (stands base-up near the loading port)
  const sg = shellGeometry()
  const shell = new THREE.Group()
  shell.add(new THREE.Mesh(sg.hull, M.hull), new THREE.Mesh(sg.head, M.brass))
  shell.visible = false
  root.add(shell)
  root.add(new THREE.Mesh(strap([new THREE.Vector3(0, -0.042, -0.5), new THREE.Vector3(0, -0.1, -0.3), new THREE.Vector3(0, -0.15, 0.02), new THREE.Vector3(0, -0.13, 0.28), new THREE.Vector3(0, -0.122, 0.36)]), M.sling))
  finish(root)
  return {
    root, parts: { pump, hammer, shell },
    muzzle: new THREE.Vector3(0, 0.016, -0.57), ejector: new THREE.Vector3(0.02, 0.012, -0.01),
    sightY: 0.0355,
    gripR: new THREE.Vector3(0, -0.03, 0.15), gripL: new THREE.Vector3(0, -0.03, -0.24),
    action: new THREE.Vector3(0, -0.03, -0.24),
  }
}

/**
 * A distant rifle (the squad's 24, mostly 5-40 m away): stock, handguard, barrel, receiver, magazine and
 * bolt handle in about 250 triangles, same size, grips and muzzle as the full one. `parts.clip` is an empty
 * hidden group so code written for the full rifle still works.
 */
function buildRifleLite(): GunModel {
  const M = gunMats()
  const root = new THREE.Group()
  const wood = merge([
    loft([[0.468, 0.016, -0.118, 0.04], [0.36, 0.022, -0.1, 0.044], [0.17, -0.002, -0.06, 0.031], [0.05, -0.004, -0.05, 0.036], [-0.3, -0.002, -0.034, 0.036], [-0.522, 0.0, -0.022, 0.026]]),
    bar(0.032, 0.026, -0.11, -0.51, 0.013),
  ])
  root.add(new THREE.Mesh(wood, M.wood))
  root.add(new THREE.Mesh(merge([
    tube(0.009, -0.5, -0.69, 0.012, 0, 6),
    tube(0.016, 0.07, -0.115, 0.014, 0, 6),
    bar(0.022, 0.046, -0.02, -0.096, -0.06),
    bar(0.034, 0.03, -0.515, -0.558, 0.006),
    bar(0.044, 0.136, 0.466, 0.474, -0.051),
    bar(0.05, 0.006, 0.06, 0.07, 0.016, 0.028), // bolt handle
  ]), M.steel))
  const clip = new THREE.Group()
  clip.visible = false
  root.add(clip)
  finish(root)
  return {
    root, parts: { clip },
    muzzle: new THREE.Vector3(0, 0.012, -0.69), ejector: new THREE.Vector3(0.02, 0.03, -0.04),
    sightY: 0.052,
    gripR: new THREE.Vector3(0.0, -0.03, 0.1), gripL: new THREE.Vector3(-0.0, -0.03, -0.27),
  }
}

// ------------------------------------------------------------------ self-loading pistol (Step 38)
// A generic early self-loader: a slab-sided slide over a short frame, a raked grip with wooden panels holding a
// seven-round magazine, an exposed hammer. The slide runs back on each shot and stays back when it's empty.
function buildSemi(): GunModel {
  const M = gunMats()
  const root = new THREE.Group()
  const rake = 0.3
  root.add(new THREE.Mesh(merge([
    bar(0.02, 0.02, 0.068, -0.112, 0.0), // frame under the slide
    bar(0.016, 0.012, -0.08, -0.112, -0.012), // dust cover
    bend(0.015, 0.0022, Math.PI, -0.022, 0.02, 0, 0, 1.15), // trigger guard
    bend(0.012, 0.002, 1.2, -0.018, 0.012, -0.6), // trigger
    gripLoft([[0.0, 0.014, -0.014, 0.022], [0.09, 0.014, -0.014, 0.022], [0.1, 0.012, -0.012, 0.02]], -0.004, 0.06, rake), // grip frame
  ]), M.steel))
  // wooden grip panels either side
  const panel = (x: number) => { const g = gripLoft([[0.012, 0.012, -0.012, 0.004], [0.08, 0.012, -0.012, 0.004]], -0.004, 0.06, rake); g.translate(x, 0, 0); return g }
  root.add(new THREE.Mesh(merge([panel(0.012), panel(-0.012)]), M.wood))
  // the slide: slab sides, grip grooves at the back, sights, the ejection port on the right
  const slide = new THREE.Group()
  slide.position.set(0, 0.022, 0)
  slide.add(new THREE.Mesh(merge([
    bar(0.024, 0.026, 0.072, -0.152, 0),
    bar(0.02, 0.004, 0.072, -0.152, 0.014),
    bar(0.003, 0.006, -0.14, -0.148, 0.019), // front sight
    bar(0.006, 0.006, 0.058, 0.066, 0.019, -0.0045), bar(0.006, 0.006, 0.058, 0.066, 0.019, 0.0045), // rear notch
  ]), M.steel))
  slide.add(new THREE.Mesh(merge([
    ...Array.from({ length: 6 }, (_, i) => bar(0.0254, 0.018, 0.05 - i * 0.006, 0.048 - i * 0.006, -0.001)),
    bar(0.002, 0.01, -0.02, -0.05, 0.004, 0.0121), // ejection port
  ]), M.dark))
  slide.add(new THREE.Mesh(tube(0.0035, -0.1525, -0.151, 0.0, 0, 8), M.bore))
  root.add(slide)
  // hammer with a round spur
  const hammer = new THREE.Group()
  hammer.position.set(0, 0.014, 0.07)
  hammer.add(new THREE.Mesh(merge([bar(0.006, 0.02, 0, 0.008, 0.008), lathe([[0, -0.004], [0.007, -0.004], [0.007, 0.004], [0, 0.004]], 0.018, 0, 10).rotateY(Math.PI / 2).translate(0, 0, 0.008)]), M.worn))
  root.add(hammer)
  // the magazine: inside the grip, its base plate showing at the bottom (slides out along the grip)
  const magOut = new THREE.Vector3(0, -Math.cos(rake), Math.sin(rake))
  const mag = new THREE.Group()
  mag.position.set(0, -0.004, 0.06)
  mag.add(new THREE.Mesh(merge([
    gripLoft([[0.0, 0.009, -0.009, 0.014], [0.098, 0.009, -0.009, 0.014]], 0, 0, rake),
    gripLoft([[0.098, 0.012, -0.012, 0.02], [0.106, 0.012, -0.012, 0.02]], 0, 0, rake), // base plate
  ]), M.dark))
  mag.add(new THREE.Mesh(lathe([[0, -0.009], [0.0045, -0.009], [0.0045, 0.006], [0.003, 0.009], [0, 0.0095]], 0, 0, 8).translate(0, 0.003, 0), M.brass)) // top round
  mag.userData.home = mag.position.clone()
  root.add(mag)
  finish(root)
  return {
    root, parts: { slide, hammer, mag },
    muzzle: new THREE.Vector3(0, 0.022, -0.153), ejector: new THREE.Vector3(0.014, 0.03, -0.035),
    sightY: 0.044,
    gripR: new THREE.Vector3(0, -0.045, 0.08), gripL: new THREE.Vector3(-0.01, -0.06, 0.07),
    magOut, slideBack: 0.032,
  }
}

// ------------------------------------------------------------------ trench submachine gun (Step 38)
// A generic early submachine gun: a short wooden carbine stock with a pistol grip, a round receiver, a barrel in
// a perforated cooling jacket, a long magazine sticking out to the left, a cocking knob on the right.
function buildSmg(): GunModel {
  const M = gunMats()
  const root = new THREE.Group()
  root.add(new THREE.Mesh(merge([
    loft([[0.36, 0.0, -0.096, 0.038], [0.33, 0.006, -0.09, 0.04], [0.22, 0.008, -0.062, 0.036], [0.12, 0.004, -0.034, 0.03], [0.06, 0.004, -0.03, 0.034]]),
    gripLoft([[0.0, 0.015, -0.015, 0.026], [0.05, 0.017, -0.016, 0.028], [0.082, 0.015, -0.012, 0.026], [0.088, 0.01, -0.008, 0.02]], -0.03, 0.105, 0.3),
    loft([[-0.02, -0.012, -0.036, 0.034], [-0.17, -0.012, -0.03, 0.03], [-0.18, -0.014, -0.026, 0.026]]), // fore-end
  ]), M.wood))
  root.add(new THREE.Mesh(merge([
    lathe([[0, -0.165], [0.0175, -0.165], [0.0185, -0.16], [0.0185, 0.05], [0.017, 0.06], [0, 0.062]], 0, 0, 16), // receiver
    lathe([[0, -0.37], [0.0105, -0.37], [0.0155, -0.36], [0.0155, -0.165], [0, -0.165]], 0, 0, 16), // jacket
    lathe([[0, -0.392], [0.0075, -0.392], [0.0075, -0.37], [0, -0.37]], 0, 0, 10), // muzzle
    bar(0.028, 0.012, 0.1, -0.02, -0.022), // trigger housing
    bend(0.017, 0.0024, Math.PI, -0.036, 0.1, 0, 0, 1.2), // trigger guard
    bend(0.012, 0.002, 1.2, -0.036, 0.09, -0.6), // trigger
    lathe([[0, -0.072], [0.016, -0.072], [0.016, -0.05], [0, -0.05]], 0, -0.03, 10).rotateZ(Math.PI / 2).translate(-0.008, 0.0, 0), // magazine well, left
    bar(0.004, 0.012, -0.35, -0.356, 0.022), // front sight
    bar(0.016, 0.01, 0.04, 0.03, 0.022), bar(0.005, 0.008, 0.032, 0.036, 0.03, -0.005), bar(0.005, 0.008, 0.032, 0.036, 0.03, 0.005), // rear sight
    bar(0.04, 0.098, 0.36, 0.366, -0.048), // butt plate
    bend(0.007, 0.0016, Math.PI * 2, -0.098, 0.28), // sling swivel
  ]), M.dark))
  // holes in the jacket: dark dots in rows round it
  root.add(new THREE.Mesh(merge(around(6, 0, () => merge(Array.from({ length: 6 }, (_, i) => bar(0.0035, 0.002, -0.19 - i * 0.028, -0.2 - i * 0.028, 0.0153))), Math.PI / 6)), M.bore))
  root.add(new THREE.Mesh(tube(0.0045, -0.3925, -0.391, 0, 0, 8), M.bore))
  // the magazine, out to the left
  const mag = new THREE.Group()
  mag.position.set(-0.02, 0, -0.061)
  mag.add(new THREE.Mesh(merge([new THREE.BoxGeometry(0.115, 0.026, 0.014).translate(-0.0575, 0, 0), new THREE.BoxGeometry(0.006, 0.03, 0.018).translate(-0.115, 0, 0)]), M.worn))
  mag.userData.home = mag.position.clone()
  root.add(mag)
  // the cocking knob, on the right, running in a slot
  const slide = new THREE.Group()
  slide.position.set(0.019, 0.004, 0.02)
  slide.add(new THREE.Mesh(merge([bar(0.008, 0.006, 0.006, -0.006, 0, 0.002), lathe([[0, -0.006], [0.007, -0.006], [0.007, 0.006], [0, 0.006]], 0, 0, 10).rotateZ(Math.PI / 2).translate(0.012, 0, 0)]), M.worn))
  root.add(slide)
  root.add(new THREE.Mesh(bar(0.001, 0.004, 0.05, -0.04, 0.004, 0.0186), M.bore)) // the slot
  finish(root)
  return {
    root, parts: { slide, mag },
    muzzle: new THREE.Vector3(0, 0, -0.392), ejector: new THREE.Vector3(0.02, 0.012, -0.02),
    sightY: 0.032,
    gripR: new THREE.Vector3(0, -0.06, 0.1), gripL: new THREE.Vector3(-0.0, -0.038, -0.12),
    magOut: new THREE.Vector3(-1, 0, 0), slideBack: 0.05,
  }
}

// ------------------------------------------------------------------ scoped rifle (Step 39)
// The service rifle with a long telescope on a side mount over the left of the receiver (clear of the bolt and the
// clips), rubber eyecup at the back, a wider objective bell at the front.
function buildScoped(): GunModel {
  const M = gunMats()
  const m = buildRifle()
  const x = -0.03, y = 0.066
  const scope = merge([
    lathe([[0, -0.26], [0.0165, -0.26], [0.0165, -0.215], [0.0105, -0.19], [0.0105, 0.07], [0.014, 0.09], [0.014, 0.13], [0, 0.13]], y, x, 16),
    lathe([[0, -0.03], [0.0125, -0.03], [0.0125, 0.0], [0, 0.0]], y, x, 12), // turret ring
    bar(0.012, 0.016, -0.026, -0.004, y + 0.012, x), bar(0.016, 0.012, -0.026, -0.004, y, x - 0.012), // turrets
    bar(0.026, 0.008, -0.08, -0.1, y - 0.016, x + 0.012), bar(0.026, 0.008, 0.03, 0.05, y - 0.016, x + 0.012), // the side mount
    bar(0.008, 0.04, -0.1, 0.05, 0.03, -0.022), // its plate on the receiver
  ])
  m.root.add(new THREE.Mesh(scope, M.dark))
  m.root.add(new THREE.Mesh(merge([lathe([[0, 0.128], [0.0125, 0.128], [0.0125, 0.131], [0, 0.131]], y, x, 12), lathe([[0, -0.262], [0.0145, -0.262], [0.0145, -0.259], [0, -0.259]], y, x, 12)]), new THREE.MeshStandardMaterial({ color: 0x223040, roughness: 0.1, metalness: 0.5 }))) // the glass at each end
  finish(m.root)
  return m
}

// ------------------------------------------------------------------ flamethrower (Step 41)
// A generic portable flame projector, the gun end only: a long steel lance with a cage of rings at the nozzle and a
// pilot burner under it, a valve wheel, a wooden rear grip and a front grip, a hose dropping away to the backpack,
// and a small spare fuel bottle clipped on the left (the "magazine" that is swapped on reload).
function buildFlamer(): GunModel {
  const M = gunMats()
  const root = new THREE.Group()
  root.add(new THREE.Mesh(merge([
    gripLoft([[0.0, 0.016, -0.016, 0.028], [0.05, 0.018, -0.017, 0.03], [0.085, 0.016, -0.013, 0.028]], -0.02, 0.1, 0.25),
    gripLoft([[0.0, 0.015, -0.015, 0.026], [0.07, 0.016, -0.015, 0.028]], -0.02, -0.16, 0.1),
  ]), M.wood))
  root.add(new THREE.Mesh(merge([
    lathe([[0, -0.5], [0.014, -0.5], [0.012, -0.47], [0.012, 0.12], [0.016, 0.14], [0.016, 0.16], [0, 0.16]], 0, 0, 14), // the lance
    ...[-0.47, -0.44, -0.41].map((z) => lathe([[0, z - 0.004], [0.021, z - 0.004], [0.021, z + 0.004], [0, z + 0.004]], 0, 0, 14)), // nozzle cage
    tube(0.005, -0.12, -0.46, -0.024, 0, 8), // the pilot burner's pipe
    lathe([[0, 0.04], [0.008, 0.04], [0.008, 0.06], [0, 0.06]], 0.026, 0, 8), // valve stem
    bend(0.017, 0.0022, Math.PI, -0.03, 0.11, 0, 0, 1.2), // trigger guard
    bend(0.012, 0.002, 1.2, -0.03, 0.1, -0.6), // trigger
  ]), M.dark))
  root.add(new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.003, 4, 14).rotateX(Math.PI / 2).translate(0, 0.07, 0.05), M.worn)) // valve wheel
  root.add(new THREE.Mesh(tube(0.009, -0.501, -0.5, 0, 0, 10), M.bore))
  // the hose: from under the back of the lance down out of sight
  root.add(new THREE.Mesh(strap([new THREE.Vector3(0, -0.01, 0.16), new THREE.Vector3(0, -0.06, 0.24), new THREE.Vector3(0.02, -0.2, 0.3), new THREE.Vector3(0.05, -0.4, 0.3)], 0.024, 0.02), M.grip))
  const mag = new THREE.Group()
  mag.position.set(-0.035, -0.01, -0.08)
  mag.add(new THREE.Mesh(lathe([[0, -0.07], [0.022, -0.066], [0.024, -0.05], [0.024, 0.05], [0.018, 0.068], [0.008, 0.075], [0, 0.075]], 0, 0, 12), M.worn))
  mag.userData.home = mag.position.clone()
  root.add(mag)
  finish(root)
  return {
    root, parts: { mag },
    muzzle: new THREE.Vector3(0, 0, -0.5), ejector: new THREE.Vector3(0, 0, 0),
    sightY: 0.03,
    gripR: new THREE.Vector3(0, -0.06, 0.11), gripL: new THREE.Vector3(0, -0.05, -0.15),
    magOut: new THREE.Vector3(-1, 0, 0), slideBack: 0,
  }
}

// ------------------------------------------------------------------ Storm Coil (Step 43)
// An original weird-science gun: a wooden grip and stock under a brass frame, a glass tube along the top with a
// blue-white core, four copper coil windings round it, a forked brass emitter at the front, a cable dropping away to
// the backpack battery, and a glass battery cell clipped on the left (the "magazine" swapped on reload).
let coilGlow: THREE.MeshBasicMaterial | null = null
/** The Storm Coil's core glow (game.ts brightens it on a shot). */
export function coilGlowMat(): THREE.MeshBasicMaterial { return (coilGlow ??= new THREE.MeshBasicMaterial({ color: 0x7fc8ff, transparent: true, opacity: 0.75 })) }
function buildCoil(): GunModel {
  const M = gunMats()
  const root = new THREE.Group()
  const copper = new THREE.MeshStandardMaterial({ color: 0xb0603a, roughness: 0.35, metalness: 0.9, envMapIntensity: 0.8 })
  const glass = new THREE.MeshStandardMaterial({ color: 0xbfd8e0, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.35, depthWrite: false })
  root.add(new THREE.Mesh(merge([
    gripLoft([[0.0, 0.016, -0.016, 0.028], [0.05, 0.018, -0.017, 0.03], [0.085, 0.016, -0.013, 0.028]], -0.03, 0.1, 0.25), // rear grip
    bar(0.036, 0.05, 0.14, 0.34, 0.0), // a short stock
  ]), M.wood))
  root.add(new THREE.Mesh(merge([
    bar(0.03, 0.022, -0.3, 0.16, 0.0), // the frame under the tube
    bar(0.008, 0.05, -0.28, -0.26, 0.03, 0.014), bar(0.008, 0.05, -0.28, -0.26, 0.03, -0.014), // front posts
    bar(0.008, 0.05, 0.1, 0.12, 0.03, 0.014), bar(0.008, 0.05, 0.1, 0.12, 0.03, -0.014), // rear posts
    tube(0.004, -0.42, -0.29, 0.045, 0.012, 6), tube(0.004, -0.42, -0.29, 0.045, -0.012, 6), // the emitter's fork
    lathe([[0, -0.3], [0.02, -0.3], [0.02, -0.28], [0, -0.28]], 0.045, 0, 12), lathe([[0, 0.1], [0.02, 0.1], [0.02, 0.12], [0, 0.12]], 0.045, 0, 12), // end caps
    bend(0.017, 0.0022, Math.PI, -0.04, 0.11, 0, 0, 1.2), // trigger guard
  ]), M.brass))
  root.add(new THREE.Mesh(merge([-0.22, -0.13, -0.04, 0.05].map((z) => lathe([[0, z - 0.016], [0.019, z - 0.016], [0.0205, z - 0.008], [0.019, z], [0.0205, z + 0.008], [0.019, z + 0.016], [0, z + 0.016]], 0.045, 0, 12))), copper)) // coil windings
  root.add(new THREE.Mesh(tube(0.015, -0.28, 0.1, 0.045, 0, 12), glass))
  root.add(new THREE.Mesh(tube(0.006, -0.28, 0.1, 0.045, 0, 6), coilGlowMat())) // the glowing core
  root.add(new THREE.Mesh(merge([lathe([[0, -0.43], [0.006, -0.43], [0.006, -0.42], [0, -0.42]], 0.045, 0.012, 6), lathe([[0, -0.43], [0.006, -0.43], [0.006, -0.42], [0, -0.42]], 0.045, -0.012, 6)]), M.dark)) // fork tips
  // the cable: from under the back of the frame down out of sight
  root.add(new THREE.Mesh(strap([new THREE.Vector3(0, -0.01, 0.14), new THREE.Vector3(0, -0.06, 0.22), new THREE.Vector3(0.02, -0.2, 0.3), new THREE.Vector3(0.05, -0.4, 0.3)], 0.016, 0.016), M.grip))
  const mag = new THREE.Group()
  mag.position.set(-0.034, 0.0, -0.1)
  mag.add(new THREE.Mesh(lathe([[0, -0.05], [0.016, -0.05], [0.016, 0.05], [0, 0.05]], 0, 0, 10), glass))
  mag.add(new THREE.Mesh(lathe([[0, -0.045], [0.009, -0.045], [0.009, 0.045], [0, 0.045]], 0, 0, 8), coilGlowMat()))
  mag.add(new THREE.Mesh(merge([lathe([[0, -0.058], [0.018, -0.058], [0.018, -0.048], [0, -0.048]], 0, 0, 10), lathe([[0, 0.048], [0.018, 0.048], [0.018, 0.058], [0, 0.058]], 0, 0, 10)]), M.brass))
  mag.userData.home = mag.position.clone()
  root.add(mag)
  finish(root)
  return {
    root, parts: { mag },
    muzzle: new THREE.Vector3(0, 0.045, -0.43), ejector: new THREE.Vector3(0, 0, 0),
    sightY: 0.075,
    gripR: new THREE.Vector3(0, -0.07, 0.11), gripL: new THREE.Vector3(0, -0.03, -0.18),
    magOut: new THREE.Vector3(-1, 0, 0), slideBack: 0,
  }
}

/** `lite`: a low-detail rifle for soldiers seen at a distance (only the rifle has one). */
export function buildGun(id: GunId, opts: { lite?: boolean } = {}): GunModel {
  if (opts.lite && id === 'rifle') return buildRifleLite()
  return id === 'rifle' ? buildRifle() : id === 'pistol' ? buildPistol() : id === 'shotgun' ? buildShotgun() : id === 'semi' ? buildSemi() : id === 'smg' ? buildSmg() : id === 'scoped' ? buildScoped() : id === 'flamer' ? buildFlamer() : id === 'coil' ? buildCoil() : buildMg()
}

/** A single brass case (for ejected shells): bottle-necked for the rifle and machine gun. */
export function caseGeometry(rifle: boolean): THREE.BufferGeometry {
  return rifle
    ? lathe([[0, -0.028], [0.0062, -0.028], [0.006, 0.012], [0.0045, 0.02], [0.0042, 0.028], [0, 0.028]], 0, 0, 8).rotateX(-Math.PI / 2)
    : lathe([[0, -0.012], [0.0056, -0.012], [0.0056, -0.011], [0.005, -0.0105], [0.0048, 0.012], [0, 0.012]], 0, 0, 8).rotateX(-Math.PI / 2)
}
