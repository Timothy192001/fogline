// Grenades in the world (plan Step 40; the rules are in rules/grenades.ts): the two models (a segmented hand
// grenade and a stick grenade, generic period shapes made in code), the ones in flight, the arc shown while you
// hold the throw, a ring where it will first land, and a copy in your hand (the view model's scene).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { bake } from './pickups.ts'
import { GRENADES, arc, stepGrenade, type Flying, type GrenadeKind } from './rules/grenades.ts'

const POOL = 6
const ARC_N = 64

let geos: Record<GrenadeKind, { body: THREE.BufferGeometry; trim: THREE.BufferGeometry }> | null = null
let mats: { iron: THREE.MeshStandardMaterial; trim: THREE.MeshStandardMaterial; wood: THREE.MeshStandardMaterial; can: THREE.MeshStandardMaterial } | null = null

function lathe(prof: [number, number][], seg = 12): THREE.BufferGeometry {
  return new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(r, 1e-4), y)), seg)
}
const merge = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => { g.deleteAttribute('uv'); return g }), false)!

function make(): void {
  if (geos) return
  // hand grenade: an egg of cast iron in a grid of segments (rings and ribs), a fuze and a spoon lever on top
  const egg = lathe([[0, -0.045], [0.018, -0.042], [0.028, -0.03], [0.031, -0.01], [0.03, 0.012], [0.024, 0.03], [0.013, 0.04], [0, 0.041]], 12)
  const rings = [-0.028, -0.012, 0.004, 0.02].map((y) => new THREE.TorusGeometry(0.03 - Math.abs(y) * 0.2, 0.0028, 4, 12).rotateX(Math.PI / 2).translate(0, y, 0))
  const ribs = Array.from({ length: 6 }, (_, i) => new THREE.BoxGeometry(0.004, 0.07, 0.006).translate(0, -0.002, 0.03).rotateY((i / 6) * Math.PI * 2))
  const fuze = lathe([[0, 0.038], [0.009, 0.038], [0.009, 0.056], [0, 0.058]], 8)
  const spoon = new THREE.BoxGeometry(0.008, 0.07, 0.004).rotateZ(0.12).translate(0.02, 0.02, 0.0)
  const ring = new THREE.TorusGeometry(0.009, 0.0015, 4, 10).translate(-0.012, 0.055, 0)
  // stick grenade: a tin can head on a long wooden handle, a cap at the end (for the pull cord)
  const can = lathe([[0, 0.0], [0.034, 0.0], [0.035, 0.004], [0.035, 0.09], [0.03, 0.098], [0.014, 0.1], [0, 0.1]], 14).translate(0, 0.25, 0)
  const handle = lathe([[0, 0], [0.013, 0], [0.014, 0.01], [0.014, 0.25], [0.016, 0.255], [0, 0.255]], 8)
  const cap = lathe([[0, -0.012], [0.015, -0.012], [0.015, 0.006], [0, 0.006]], 8)
  geos = {
    frag: { body: merge([egg, ...rings, ...ribs]), trim: merge([fuze, spoon, ring]) },
    stick: { body: merge([handle]), trim: merge([can, cap]) },
  }
  mats = {
    iron: new THREE.MeshStandardMaterial({ color: 0x4a4b3a, roughness: 0.75, metalness: 0.3 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x8a8578, roughness: 0.45, metalness: 0.6 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 0.8 }),
    can: new THREE.MeshStandardMaterial({ color: 0x3e4432, roughness: 0.6, metalness: 0.4 }),
  }
}

/** A grenade model (stick grenades: origin at the handle's end; hand grenades: at the middle). */
export function grenadeModel(kind: GrenadeKind): THREE.Group {
  make()
  const g = new THREE.Group()
  const G = geos![kind], M = mats!
  g.add(new THREE.Mesh(G.body, kind === 'frag' ? M.iron : M.wood), new THREE.Mesh(G.trim, kind === 'frag' ? M.trim : M.can))
  return g
}

interface Live { kind: GrenadeKind; f: Flying; fuse: number; o: THREE.Group; spin: THREE.Vector3 }

export class GrenadeScene {
  private live: Live[] = []
  private pool: Record<GrenadeKind, THREE.Group[]> = { frag: [], stick: [] }
  private line: THREE.Line
  private ring: THREE.Mesh
  /** The one in your hand (view model space). */
  readonly hand: Record<GrenadeKind, THREE.Group>

  constructor(scene: THREE.Scene, vmScene: THREE.Scene) {
    for (const k of ['frag', 'stick'] as GrenadeKind[]) for (let i = 0; i < POOL; i++) {
      const o = grenadeModel(k)
      o.visible = false
      o.traverse((m) => { m.castShadow = false })
      scene.add(o)
      this.pool[k].push(o)
    }
    // the arc: a dashed line drawn over everything, and a ring where it lands
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_N * 3), 3))
    this.line = new THREE.Line(geo, new THREE.LineDashedMaterial({ color: 0xf0e2b0, dashSize: 0.25, gapSize: 0.18, transparent: true, opacity: 0.85, depthTest: false }))
    this.line.renderOrder = 10
    this.line.frustumCulled = false
    this.line.visible = false
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.42, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf0e2b0, transparent: true, opacity: 0.7, depthTest: false }))
    this.ring.renderOrder = 10
    this.ring.visible = false
    scene.add(this.line, this.ring)
    this.hand = { frag: grenadeModel('frag'), stick: grenadeModel('stick') }
    this.hand.frag.position.set(-0.15, -0.14, -0.36)
    this.hand.frag.scale.setScalar(0.7)
    this.hand.stick.position.set(-0.15, -0.26, -0.36)
    this.hand.stick.scale.setScalar(0.7)
    this.hand.stick.rotation.set(0.3, 0, 0.35)
    for (const h of Object.values(this.hand)) { h.visible = false; h.traverse((o) => { o.frustumCulled = false }); vmScene.add(h) }
  }

  /** While the throw is held: show the arc from `p` with velocity `v` (or hide it with null). */
  preview(kind: GrenadeKind | null, p?: THREE.Vector3, v?: THREE.Vector3, ground?: (x: number, z: number) => number): void {
    this.hand.frag.visible = kind === 'frag'
    this.hand.stick.visible = kind === 'stick'
    if (!kind || !p || !v || !ground) { this.line.visible = this.ring.visible = false; return }
    const pts = arc(p, v, GRENADES.kinds[kind], ground, 0.04, 3)
    const a = this.line.geometry.getAttribute('position') as THREE.BufferAttribute
    const n = Math.min(ARC_N, pts.length)
    for (let i = 0; i < ARC_N; i++) { const q = pts[Math.min(i, n - 1)]; a.setXYZ(i, q.x, q.y, q.z) }
    a.needsUpdate = true
    this.line.geometry.setDrawRange(0, n)
    this.line.geometry.computeBoundingSphere()
    this.line.computeLineDistances()
    this.line.visible = true
    const end = pts[n - 1]
    this.ring.position.set(end.x, end.y + 0.03, end.z)
    this.ring.visible = true
  }

  /** Let one go: from `p` at `v`, going off after `fuse` s. */
  throw(kind: GrenadeKind, p: THREE.Vector3, v: THREE.Vector3, fuse: number): void {
    const o = this.pool[kind].find((g) => !g.visible) ?? this.pool[kind][0]
    const old = this.live.findIndex((l) => l.o === o)
    if (old >= 0) this.live.splice(old, 1)
    o.visible = true
    o.position.copy(p)
    this.live.push({ kind, f: { p: { x: p.x, y: p.y, z: p.z }, v: { x: v.x, y: v.y, z: v.z }, resting: false }, fuse, o, spin: new THREE.Vector3(6 + Math.random() * 6, Math.random() * 3, Math.random() * 3) })
  }

  /** Fly, bounce, burn the fuses; `boom` is called where each goes off. */
  update(dt: number, ground: (x: number, z: number) => number, boom: (kind: GrenadeKind, at: THREE.Vector3) => void): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const l = this.live[i]
      stepGrenade(l.f, GRENADES.kinds[l.kind], dt, ground)
      l.o.position.set(l.f.p.x, l.f.p.y, l.f.p.z)
      if (!l.f.resting) { l.o.rotation.x += l.spin.x * dt; l.o.rotation.y += l.spin.y * dt; l.o.rotation.z += l.spin.z * dt }
      else if (l.kind === 'stick') l.o.rotation.set(Math.PI / 2, l.o.rotation.y, 0) // lies on its side
      l.fuse -= dt
      if (l.fuse <= 0) {
        l.o.visible = false
        this.live.splice(i, 1)
        boom(l.kind, l.o.position.clone().setY(l.f.p.y + 0.1))
      }
    }
  }

  /** The box of stick grenades on the back wall: a little crate with handles sticking up. */
  stickBox(scene: THREE.Scene, x: number, y: number, z: number): THREE.Group {
    const g = new THREE.Group()
    const wood = new THREE.MeshStandardMaterial({ color: 0x5c4630, roughness: 0.9 })
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.28, 0.3), wood)
    box.position.y = 0.14
    g.add(box)
    for (let i = 0; i < 4; i++) {
      const s = grenadeModel('stick')
      s.rotation.set(Math.PI, 0, (i - 1.5) * 0.08)
      s.position.set(-0.16 + i * 0.105, 0.62, (i % 2) * 0.06 - 0.03)
      g.add(s)
    }
    g.position.set(x, y, z)
    scene.add(g)
    bake(g, false) // one draw call
    return g
  }

  /** How many are in flight or lying about (tests). */
  get count(): number { return this.live.length }

  clear(): void { for (const l of this.live) l.o.visible = false; this.live.length = 0; this.preview(null) }
}
