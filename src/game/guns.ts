// The guns: their numbers (damage, rate, magazine) and their 3D models, built in code.
// Models are generic period designs (a bolt-action service rifle, a top-break revolver, a light
// machine gun) made from simple shapes; no real product's look or markings are copied.
//
// Model space: metres, barrel along -z, the sight line runs along y = SIGHT_Y (see each gun's
// `sightY`), so aiming down the sights is just "put the gun at (0, -sightY, z)".
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

export type GunId = 'rifle' | 'pistol' | 'mg'

export interface GunDef {
  id: GunId
  name: string
  /** Rounds in the gun when full, and spare rounds you start with. */
  mag: number
  spare: number
  /** Seconds between shots (for the rifle this includes working the bolt). */
  interval: number
  auto: boolean
  /** Damage by body part group. Head is always a kill for rifle/mg. */
  damage: { head: number; torso: number; limb: number }
  /** Spread (degrees) from the hip and aiming. */
  hipSpread: number
  adsSpread: number
  /** Camera kick (radians) per shot. */
  kick: number
  /** Field of view when aiming. */
  adsFov: number
  /** Reload time (s): `reload` for a full empty reload. */
  reload: number
  sound: string
  range: number
}

export const GUNS: Record<GunId, GunDef> = {
  rifle: {
    id: 'rifle', name: 'Service rifle', mag: 10, spare: 50, interval: 1.05, auto: false,
    damage: { head: 999, torso: 110, limb: 70 }, hipSpread: 2.2, adsSpread: 0.08, kick: 0.05, adsFov: 40,
    reload: 2.9, sound: 'rifle', range: 220,
  },
  pistol: {
    id: 'pistol', name: 'Revolver', mag: 6, spare: 36, interval: 0.34, auto: false,
    damage: { head: 999, torso: 55, limb: 35 }, hipSpread: 1.6, adsSpread: 0.45, kick: 0.04, adsFov: 58,
    reload: 2.4, sound: 'pistol', range: 90,
  },
  mg: {
    id: 'mg', name: 'Light machine gun', mag: 47, spare: 141, interval: 0.11, auto: true,
    damage: { head: 999, torso: 70, limb: 45 }, hipSpread: 3.2, adsSpread: 0.6, kick: 0.018, adsFov: 50,
    reload: 3.6, sound: 'mg', range: 200,
  },
}

// ------------------------------------------------------------------ materials
let mats: ReturnType<typeof makeMats> | null = null

function grainTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 64; c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#6a4428'
  g.fillRect(0, 0, 64, 256)
  for (let i = 0; i < 90; i++) {
    const x = Math.random() * 64
    g.strokeStyle = `rgba(${30 + Math.random() * 30},${15 + Math.random() * 15},5,${0.15 + Math.random() * 0.25})`
    g.lineWidth = 0.5 + Math.random() * 1.5
    g.beginPath()
    g.moveTo(x, 0)
    for (let y = 0; y <= 256; y += 16) g.lineTo(x + Math.sin(y * 0.03 + i) * 2.5, y)
    g.stroke()
  }
  // handling wear: lighter patches
  for (let i = 0; i < 12; i++) {
    g.fillStyle = `rgba(150,110,70,${Math.random() * 0.12})`
    g.beginPath(); g.ellipse(Math.random() * 64, Math.random() * 256, 10 + Math.random() * 20, 20 + Math.random() * 40, 0, 0, 7); g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return t
}

function makeMats() {
  return {
    wood: new THREE.MeshStandardMaterial({ map: grainTexture(), roughness: 0.55, metalness: 0 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x45474b, roughness: 0.42, metalness: 0.75 }),
    worn: new THREE.MeshStandardMaterial({ color: 0x6a6b70, roughness: 0.35, metalness: 0.85 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xb08a3e, roughness: 0.3, metalness: 1 }),
    grip: new THREE.MeshStandardMaterial({ color: 0x1c1814, roughness: 0.6 }),
    sling: new THREE.MeshStandardMaterial({ color: 0x5b5236, roughness: 0.95 }),
  }
}
export function gunMats() {
  return (mats ??= makeMats())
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
  g.rotateX(Math.PI / 2) // along z; r = end at z1 side... (top -> -z)
  g.translate(x, y, (z0 + z1) / 2)
  return g
}
/** A tapered wooden profile: list of [z, top, bottom, width] stations, lofted into a solid. */
function loft(st: [number, number, number, number][]): THREE.BufferGeometry {
  const pos: number[] = []
  const idx: number[] = []
  // 8 points round each station (chamfered rectangle)
  const ring = (z: number, top: number, bot: number, w: number) => {
    const c = Math.min(0.008, (top - bot) * 0.25, w * 0.25)
    const hw = w / 2
    return [
      [-hw + c, top], [hw - c, top], [hw, top - c], [hw, bot + c], [hw - c, bot], [-hw + c, bot], [-hw, bot + c], [-hw, top - c],
    ].map(([x, y]) => [x, y, z])
  }
  for (const s of st) for (const p of ring(...s)) pos.push(...p)
  const N = 8
  for (let i = 0; i < st.length - 1; i++) for (let k = 0; k < N; k++) {
    const a = i * N + k, b = i * N + ((k + 1) % N), c = a + N, d = b + N
    idx.push(a, c, b, b, c, d)
  }
  // end caps
  for (const i of [0, st.length - 1]) for (let k = 1; k < N - 1; k++) {
    const o = i * N
    if (i === 0) idx.push(o, o + k, o + k + 1)
    else idx.push(o, o + k + 1, o + k)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  const ni = g.toNonIndexed()
  ni.computeVertexNormals()
  // grain runs along the gun
  const p = ni.getAttribute('position')
  const uv = new Float32Array(p.count * 2)
  for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * 4 + p.getY(i) * 3; uv[i * 2 + 1] = p.getZ(i) * 1.2 }
  ni.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  return ni
}
const merge = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => { if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2)); return g }), false)!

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
}

// ------------------------------------------------------------------ rifle
function buildRifle(): GunModel {
  const M = gunMats()
  const root = new THREE.Group()
  // wood: butt, wrist, fore-end, upper handguard
  const stock = loft([
    [0.46, 0.012, -0.115, 0.042],
    [0.40, 0.018, -0.105, 0.044],
    [0.20, 0.0, -0.05, 0.036],
    [0.12, -0.006, -0.042, 0.03],
    [0.06, -0.004, -0.048, 0.034],
    [-0.12, -0.004, -0.045, 0.040],
    [-0.40, -0.004, -0.036, 0.036],
    [-0.52, -0.004, -0.03, 0.032],
  ])
  const guard = loft([
    [-0.11, 0.026, -0.004, 0.036],
    [-0.30, 0.024, -0.004, 0.034],
    [-0.52, 0.02, -0.004, 0.03],
  ])
  root.add(new THREE.Mesh(merge([stock, guard]), M.wood))
  // steel: receiver, barrel, nose cap, magazine, trigger guard, butt plate, bands, sights
  const steel = merge([
    tube(0.0155, 0.07, -0.11, 0.014, 0, 12), // receiver
    bar(0.026, 0.012, 0.06, -0.1, 0.0), // receiver base
    tube(0.0085, -0.5, -0.66, 0.012, 0, 10), // exposed barrel
    bar(0.034, 0.03, -0.52, -0.57, 0.006), // nose cap
    bar(0.02, 0.05, -0.02, -0.095, -0.062), // magazine box
    bar(0.006, 0.004, 0.05, -0.02, -0.058), // trigger guard bottom
    bar(0.006, 0.02, 0.05, 0.045, -0.05),
    bar(0.006, 0.012, 0.0, 0.026, -0.052), // trigger
    bar(0.046, 0.13, 0.462, 0.47, -0.05), // butt plate
    bar(0.04, 0.038, -0.30, -0.315, 0.008), // band
    // rear sight: a raised base and a U-notch leaf (the sight line runs through the notch at y 0.052)
    bar(0.02, 0.016, -0.11, -0.14, 0.032),
    bar(0.0065, 0.012, -0.124, -0.128, 0.05, -0.0058),
    bar(0.0065, 0.012, -0.124, -0.128, 0.05, 0.0058),
    bar(0.018, 0.006, -0.124, -0.128, 0.042),
    // front sight: a thin blade on a tall base, with protecting ears either side
    bar(0.0022, 0.02, -0.6, -0.606, 0.042),
    bar(0.0026, 0.032, -0.596, -0.61, 0.038, -0.009),
    bar(0.0026, 0.032, -0.596, -0.61, 0.038, 0.009),
    bar(0.022, 0.016, -0.594, -0.612, 0.024),
  ])
  root.add(new THREE.Mesh(steel, M.steel))
  // the bolt: a body that slides back, with a handle that turns up
  const bolt = new THREE.Group()
  bolt.position.set(0, 0.022, -0.02)
  const boltBody = new THREE.Mesh(tube(0.0075, 0.1, -0.06, 0, 0, 8), M.worn)
  const handle = new THREE.Group()
  handle.position.set(0, 0, 0.07)
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.06, 6), M.worn)
  arm.rotation.z = Math.PI / 2 + 0.25
  arm.position.set(0.03, -0.007, 0)
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.009, 10, 8), M.worn)
  knob.position.set(0.058, -0.015, 0)
  handle.add(arm, knob)
  bolt.add(boltBody, handle)
  root.add(bolt)
  // a charger clip of 5 rounds (shown in the hand during reload)
  const clip = new THREE.Group()
  const round = new THREE.CylinderGeometry(0.0045, 0.006, 0.075, 6)
  const rounds = merge(Array.from({ length: 5 }, (_, i) => { const g = round.clone(); g.translate(0, 0.0375, (i - 2) * 0.0115); return g }))
  clip.add(new THREE.Mesh(rounds, M.brass))
  clip.add(new THREE.Mesh(bar(0.012, 0.004, -0.03, 0.03, 0), M.steel))
  clip.visible = false
  root.add(clip)
  // sling hanging under
  const sling = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.004, 4, 24, Math.PI), M.sling)
  sling.scale.set(0.06, 0.32, 1)
  sling.rotation.set(0, Math.PI / 2, Math.PI)
  sling.position.set(-0.024, -0.055, 0.06)
  root.add(sling)
  root.traverse((o) => { if (o instanceof THREE.Mesh) o.frustumCulled = false })
  return {
    root, parts: { bolt, handle, clip },
    muzzle: new THREE.Vector3(0, 0.012, -0.67), ejector: new THREE.Vector3(0.02, 0.03, -0.04),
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
    tube(0.0075, -0.0, -0.13, 0.03, 0, 10), // barrel (relative to hinge)
    bar(0.012, 0.012, 0.0, -0.13, 0.04), // rib on top
    bar(0.003, 0.008, -0.12, -0.126, 0.05), // front sight
    bar(0.018, 0.016, 0.06, 0.0, 0.034), // top strap
  ])
  top.add(new THREE.Mesh(topG, M.steel))
  const cyl = new THREE.Mesh(tube(0.019, 0.055, 0.01, 0.02, 0, 12), M.worn)
  top.add(cyl)
  root.add(top)
  const frame = merge([
    bar(0.02, 0.04, 0.045, -0.04, 0.0), // frame under cylinder
    bar(0.016, 0.018, 0.06, 0.045, 0.01), // standing breech
    bar(0.005, 0.004, 0.035, -0.005, -0.032), // trigger guard
    bar(0.004, 0.016, 0.02, 0.026, -0.025), // trigger
    bar(0.006, 0.012, 0.07, 0.058, 0.033), // hammer
    bar(0.004, 0.006, 0.063, 0.055, 0.0445), // rear notch
  ])
  root.add(new THREE.Mesh(frame, M.steel))
  const grip = new THREE.Mesh(loft([
    [0.065, 0.0, -0.02, 0.026],
    [0.085, -0.03, -0.06, 0.03],
    [0.1, -0.075, -0.095, 0.03],
  ]), M.grip)
  root.add(grip)
  const shells = new THREE.Group()
  root.add(shells)
  root.traverse((o) => { if (o instanceof THREE.Mesh) o.frustumCulled = false })
  return {
    root, parts: { top, cyl, shells },
    muzzle: new THREE.Vector3(0, 0.02, -0.17), ejector: new THREE.Vector3(0, 0.02, 0.03),
    sightY: 0.047,
    gripR: new THREE.Vector3(0, -0.045, 0.085), gripL: new THREE.Vector3(-0.01, -0.06, 0.075),
  }
}

// ------------------------------------------------------------------ light machine gun
function buildMg(): GunModel {
  const M = gunMats()
  const root = new THREE.Group()
  const wood = loft([
    [0.42, 0.0, -0.1, 0.04],
    [0.3, 0.01, -0.07, 0.04],
    [0.18, 0.005, -0.045, 0.034],
  ])
  root.add(new THREE.Mesh(merge([wood, loft([[0.12, -0.03, -0.1, 0.028], [0.09, -0.03, -0.11, 0.028]])]), M.wood))
  const steel = merge([
    bar(0.04, 0.05, 0.18, -0.12, 0.0), // receiver
    tube(0.032, -0.12, -0.62, 0.0, 0, 14), // cooling jacket
    tube(0.009, -0.62, -0.7, 0.0, 0, 8), // muzzle
    bar(0.004, 0.02, -0.6, -0.606, 0.04), // front sight
    bar(0.016, 0.012, 0.15, 0.13, 0.034, -0.007), bar(0.016, 0.012, 0.15, 0.13, 0.034, 0.007),
    bar(0.006, 0.004, 0.11, 0.06, -0.05),
  ])
  root.add(new THREE.Mesh(steel, M.steel))
  // flat pan magazine on top
  const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.028, 20), M.worn)
  pan.position.set(0, 0.04, 0.0)
  root.add(pan)
  // cooling fins showing through the jacket ends
  root.traverse((o) => { if (o instanceof THREE.Mesh) o.frustumCulled = false })
  return {
    root, parts: { pan },
    muzzle: new THREE.Vector3(0, 0, -0.72), ejector: new THREE.Vector3(0.025, -0.01, 0.0),
    sightY: 0.04,
    gripR: new THREE.Vector3(0, -0.06, 0.1), gripL: new THREE.Vector3(-0.02, -0.035, -0.2),
  }
}

export function buildGun(id: GunId): GunModel {
  return id === 'rifle' ? buildRifle() : id === 'pistol' ? buildPistol() : buildMg()
}

/** A single brass case (for ejected shells). */
export function caseGeometry(rifle: boolean): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rifle ? 0.0045 : 0.0048, rifle ? 0.0062 : 0.0052, rifle ? 0.056 : 0.024, 6)
  return g
}
