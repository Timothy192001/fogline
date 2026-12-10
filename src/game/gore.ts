// Gore: blood mist on hits, blood pooled on the ground, limbs that fly off and tumble, and blood
// pumping from the stump for a moment. Everything is pooled (made once at the start, reused).
// The Gore setting: Full = all of it, Reduced = less blood and no flying limbs, Off = none.
import * as THREE from 'three'
import { settings } from '../engine/settings.ts'
import type { Puffs } from './effects.ts'
import { groundAt } from './map.ts'
import type { PartId } from './limbs.ts'

// ------------------------------------------------------------------ blood splats on the ground
function splatTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const blob = (x: number, y: number, r: number, a: number) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r)
    gr.addColorStop(0, `rgba(255,255,255,${a})`)
    gr.addColorStop(0.7, `rgba(255,255,255,${a * 0.9})`)
    gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill()
  }
  blob(64, 64, 34, 0.9)
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * 6.28, d = 20 + Math.random() * 40
    blob(64 + Math.cos(a) * d, 64 + Math.sin(a) * d, 2 + Math.random() * 9, 0.85)
  }
  const t = new THREE.CanvasTexture(c)
  return t
}

class Splats {
  readonly mesh: THREE.InstancedMesh
  private i = 0
  private m4 = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private e = new THREE.Euler()
  constructor(scene: THREE.Scene, private size = 80) {
    const g = new THREE.PlaneGeometry(1, 1)
    g.rotateX(-Math.PI / 2)
    const mat = new THREE.MeshStandardMaterial({
      color: 0x4a0807, alphaMap: splatTexture(), transparent: true, depthWrite: false, roughness: 0.18, metalness: 0,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    })
    this.mesh = new THREE.InstancedMesh(g, mat, size)
    this.mesh.frustumCulled = false
    this.mesh.receiveShadow = true
    for (let k = 0; k < size; k++) this.mesh.setMatrixAt(k, this.m4.makeScale(0, 0, 0))
    scene.add(this.mesh)
  }
  add(x: number, z: number, r: number): void {
    const y = groundAt(x, z) + 0.012
    this.e.set(0, Math.random() * 6.28, 0)
    this.q.setFromEuler(this.e)
    this.m4.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(r, 1, r * (0.7 + Math.random() * 0.6)))
    this.mesh.setMatrixAt(this.i, this.m4)
    this.mesh.instanceMatrix.needsUpdate = true
    this.i = (this.i + 1) % this.size
  }
}

// ------------------------------------------------------------------ flying limbs
interface Flying {
  g: THREE.Group
  v: THREE.Vector3
  w: THREE.Vector3
  t: number
  resting: boolean
  bleed: number
}

const SKIN = 0x6f7562
const CLOTH = 0x48432f

/** Simple stand-in pieces: a limb is a tapered capsule with a torn red end (seen for a second, tumbling). */
function makeLimbMeshes() {
  const skin = new THREE.MeshStandardMaterial({ color: SKIN, roughness: 0.8 })
  const cloth = new THREE.MeshStandardMaterial({ color: CLOTH, roughness: 0.95 })
  const flesh = new THREE.MeshStandardMaterial({ color: 0x5a0b0a, roughness: 0.35, emissive: 0x120000 })
  const bone = new THREE.MeshStandardMaterial({ color: 0xd8cfb8, roughness: 0.5 })
  const cap = (r: number, y: number) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(r, 10), flesh)
    m.rotation.x = Math.PI / 2
    m.position.y = y
    const b = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.3, r * 0.32, r * 0.8, 6), bone)
    b.position.y = y + r * 0.3
    return [m, b]
  }
  const piece = (kind: 'arm' | 'forearm' | 'leg' | 'shin' | 'head'): THREE.Group => {
    const g = new THREE.Group()
    if (kind === 'head') {
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), skin)
      h.scale.set(0.9, 1.1, 1)
      g.add(h, ...cap(0.05, -0.1))
      return g
    }
    const L = kind === 'arm' ? 0.55 : kind === 'forearm' ? 0.32 : kind === 'leg' ? 0.85 : 0.48
    const r = kind === 'arm' ? 0.05 : kind === 'forearm' ? 0.042 : kind === 'leg' ? 0.075 : 0.055
    const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(r, L - r * 2, 3, 8), kind === 'forearm' ? skin : cloth)
    sleeve.position.y = -L / 2
    g.add(sleeve, ...cap(r, 0))
    // hand or boot at the far end
    const endMat = kind === 'arm' || kind === 'forearm' ? skin : new THREE.MeshStandardMaterial({ color: 0x241c15, roughness: 0.7 })
    const end = new THREE.Mesh(new THREE.BoxGeometry(kind === 'leg' || kind === 'shin' ? 0.1 : 0.07, kind === 'leg' || kind === 'shin' ? 0.09 : 0.1, kind === 'leg' || kind === 'shin' ? 0.24 : 0.04), endMat)
    end.position.set(0, -L, kind === 'leg' || kind === 'shin' ? 0.06 : 0)
    g.add(end)
    return g
  }
  return piece
}

function limbKind(id: PartId): 'arm' | 'forearm' | 'leg' | 'shin' | 'head' {
  if (id === 'head') return 'head'
  if (id.startsWith('upperarm')) return 'arm'
  if (id.startsWith('forearm')) return 'forearm'
  if (id.startsWith('thigh')) return 'leg'
  return 'shin'
}

export class Gore {
  private splats: Splats
  private flying: Flying[] = []
  private piece = makeLimbMeshes()
  private pool = new Map<string, THREE.Group[]>()
  private gushes: { at: THREE.Object3D; t: number; dir: THREE.Vector3 }[] = []
  private v = new THREE.Vector3()

  constructor(scene: THREE.Scene, private puffs: Puffs) {
    this.splats = new Splats(scene)
    // make the pieces up front so nothing is built mid-fight
    for (const k of ['arm', 'forearm', 'leg', 'shin', 'head']) {
      const list: THREE.Group[] = []
      for (let i = 0; i < 6; i++) { const g = this.piece(k as 'arm'); g.visible = false; scene.add(g); list.push(g) }
      this.pool.set(k, list)
    }
  }

  get level(): 'full' | 'reduced' | 'off' { return settings.gore }

  /** A bullet went into a body. */
  hit(point: THREE.Vector3, dir: THREE.Vector3, head: boolean): void {
    if (this.level === 'off') return
    const full = this.level === 'full'
    // exit spray, along the bullet
    this.puffs.burst(point, dir, { count: full ? (head ? 12 : 7) : 3, speed: head ? 4 : 2.6, spread: 0.45, size: [0.04, head ? 0.6 : 0.4], life: 0.8, alpha: full ? 0.75 : 0.4, color: 0x5a0a08, drag: 3, grav: -3 })
    // drops land behind the zombie
    const n = full ? 2 : 1
    for (let i = 0; i < n; i++) {
      const d = 0.4 + Math.random() * 1.4
      this.splats.add(point.x + dir.x * d + (Math.random() - 0.5) * 0.4, point.z + dir.z * d + (Math.random() - 0.5) * 0.4, (full ? 0.35 : 0.2) + Math.random() * 0.25)
    }
  }

  /** Blood pooling under a body (deaths). */
  bloodPool(x: number, z: number): void {
    if (this.level === 'off') return
    this.splats.add(x, z, this.level === 'full' ? 0.9 + Math.random() * 0.5 : 0.5)
  }

  /**
   * A limb came off: send a piece flying from `from` (world), pushed along the bullet, and pump
   * blood from the stump (`stump` follows the zombie) for a moment.
   */
  sever(id: PartId, from: THREE.Vector3, dir: THREE.Vector3, stump: THREE.Object3D | undefined): void {
    if (this.level === 'off') return
    const full = this.level === 'full'
    if (stump) this.gushes.push({ at: stump, t: full ? 1.6 : 0.6, dir: dir.clone() })
    this.puffs.burst(from, dir, { count: full ? 14 : 5, speed: 3.5, spread: 0.6, size: [0.05, 0.55], life: 0.9, alpha: full ? 0.8 : 0.4, color: 0x560806, drag: 2.5, grav: -4 })
    if (!full) return
    const kind = limbKind(id)
    const list = this.pool.get(kind)!
    // reuse the oldest piece of this kind
    const g = list.shift()!
    list.push(g)
    const old = this.flying.findIndex((f) => f.g === g)
    if (old >= 0) this.flying.splice(old, 1)
    g.visible = true
    g.position.copy(from)
    g.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)
    const v = dir.clone().setY(0).normalize().multiplyScalar(2 + Math.random() * 2.5)
    v.y = 2.5 + Math.random() * 2.5
    this.flying.push({ g, v, w: new THREE.Vector3((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18), t: 0, resting: false, bleed: 0.9 })
  }

  update(dt: number): void {
    // tumbling limbs: gravity, bounce, roll to a stop, then lie there (pieces are reused oldest-first)
    for (const f of this.flying) {
      f.t += dt
      if (f.bleed > 0) {
        f.bleed -= dt
        if (Math.random() < dt * 25) this.puffs.burst(f.g.position, this.v.set(0, -1, 0), { count: 1, speed: 0.5, spread: 1, size: [0.03, 0.15], life: 0.5, alpha: 0.7, color: 0x500705, drag: 1, grav: -5 })
      }
      if (f.resting) continue
      f.v.y -= 9.8 * dt
      f.g.position.addScaledVector(f.v, dt)
      f.g.rotation.x += f.w.x * dt; f.g.rotation.y += f.w.y * dt; f.g.rotation.z += f.w.z * dt
      const gy = groundAt(f.g.position.x, f.g.position.z) + 0.06
      if (f.g.position.y < gy) {
        f.g.position.y = gy
        if (f.v.y < -1.5) this.splats.add(f.g.position.x, f.g.position.z, 0.25 + Math.random() * 0.2)
        f.v.y = -f.v.y * 0.3
        f.v.x *= 0.55; f.v.z *= 0.55
        f.w.multiplyScalar(0.5)
        if (f.v.lengthSq() < 0.3) {
          f.resting = true
          // lie flat-ish
          f.g.rotation.x = Math.PI / 2 + (Math.random() - 0.5) * 0.4
        }
      }
    }
    // stumps pumping blood
    for (let i = this.gushes.length - 1; i >= 0; i--) {
      const gsh = this.gushes[i]
      gsh.t -= dt
      if (gsh.t <= 0 || !gsh.at.visible) { this.gushes.splice(i, 1); continue }
      if (Math.random() < dt * 30) {
        gsh.at.getWorldPosition(this.v)
        const d = new THREE.Vector3(0, 1, 0).applyQuaternion(gsh.at.getWorldQuaternion(new THREE.Quaternion()))
        this.puffs.burst(this.v, d, { count: 1, speed: 1.4 + Math.sin(gsh.t * 12) * 0.6, spread: 0.25, size: [0.03, 0.18], life: 0.6, alpha: 0.85, color: 0x5a0806, drag: 0.6, grav: -7 })
      }
    }
  }
}
