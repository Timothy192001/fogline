// Nests (plan Step 83): what you see. Each is a pulsing mound in a shell hole, lumpy and wet, with a dull red glow
// coming and going through it (one mesh each, sharing a material whose glow and swell beat like a heart), dead men
// half-sunk round it and coils of torn wire (one merged mesh and one LineSegments for all of them). A planted charge
// is a small box with a blinking lamp. Shown in Last Stand only. Rules: rules/nests.ts.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { outsideHeight } from './map.ts'
import { NESTS } from './rules/nests.ts'

export class NestScene {
  readonly group = new THREE.Group()
  private mounds = new Map<string, THREE.Mesh>()
  private mat: THREE.MeshStandardMaterial
  private charge: THREE.Group
  private lamp: THREE.MeshBasicMaterial
  private time = 0

  constructor(scene: THREE.Scene) {
    this.group.name = 'nests'
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.05, emissive: 0x4a0a05, emissiveIntensity: 0.3 })
    const debris: THREE.BufferGeometry[] = [], wire: number[] = []
    NESTS.spots.forEach((s, k) => {
      const r = mulberry(k * 131 + 7), gy = outsideHeight(s.x, s.z)
      // the mound: a squashed, lumpy ball, darker at the bottom, raw red in the folds
      const g = new THREE.IcosahedronGeometry(1.7, 3)
      const p = g.getAttribute('position') as THREE.BufferAttribute, col = new Float32Array(p.count * 3)
      const ph = [r() * 6, r() * 6, r() * 6]
      for (let i = 0; i < p.count; i++) {
        const v = new THREE.Vector3().fromBufferAttribute(p, i).normalize()
        const lump = 1 + 0.18 * Math.sin(v.x * 5 + ph[0]) * Math.sin(v.z * 4 + ph[1]) + 0.1 * Math.sin(v.y * 7 + v.x * 3 + ph[2])
        const y = v.y < -0.1 ? -0.1 : v.y
        p.setXYZ(i, v.x * 1.7 * lump, y * 1.35 * lump, v.z * 1.7 * lump)
        const fold = Math.max(0, Math.sin(v.x * 9 + ph[0]) * Math.sin(v.z * 8 + ph[1]))
        const dark = 0.35 + 0.65 * Math.min(1, Math.max(0, y + 0.3))
        col[i * 3] = (0.07 + fold * 0.2) * dark; col[i * 3 + 1] = (0.045 + fold * 0.015) * dark; col[i * 3 + 2] = (0.04 + fold * 0.02) * dark
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3))
      g.deleteAttribute('uv'); g.computeVertexNormals()
      const m = new THREE.Mesh(g, this.mat)
      m.position.set(s.x, gy - 0.25, s.z)
      m.castShadow = true
      m.name = `nest-${s.id}`
      this.mounds.set(s.id, m)
      this.group.add(m)
      // dead men round it, half in the mud (greatcoat lumps with a head)
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + r(), d = 2.4 + r() * 1.4, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d
        const body = new THREE.CapsuleGeometry(0.2, 1.1, 3, 6).rotateZ(Math.PI / 2).rotateY(r() * 3).translate(x, outsideHeight(x, z) + 0.05, z)
        const head = new THREE.SphereGeometry(0.13, 6, 5).translate(x + Math.cos(a) * 0.7, outsideHeight(x, z) + 0.1, z + Math.sin(a) * 0.7)
        for (const b of [body, head]) { b.deleteAttribute('uv'); debris.push(b.index ? b.toNonIndexed() : b) }
      }
      // torn wire round it
      for (let c = 0; c < 3; c++) {
        const a0 = r() * 6, R = 3.4 + r() * 0.8, n = 26
        let px = 0, py = 0, pz = 0
        for (let i = 0; i <= n; i++) {
          const a = a0 + (i / n) * 2.2, t = (i / n) * Math.PI * 9
          const x = s.x + Math.cos(a) * (R + Math.sin(t) * 0.3), z = s.z + Math.sin(a) * (R + Math.sin(t) * 0.3), y = outsideHeight(x, z) + 0.35 + Math.cos(t) * 0.3
          if (i) wire.push(px, py, pz, x, y, z)
          px = x; py = y; pz = z
        }
      }
    })
    const coat = new THREE.Mesh(mergeGeometries(debris)!, new THREE.MeshStandardMaterial({ color: 0x3e3a2c, roughness: 0.95 }))
    coat.name = 'nest-dead'
    const lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)), new THREE.LineBasicMaterial({ color: 0x2e2a26 }))
    lines.name = 'nest-wire'
    this.group.add(coat, lines)
    // the charge
    this.charge = new THREE.Group()
    this.charge.add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.24), new THREE.MeshStandardMaterial({ color: 0x4a4030, roughness: 0.8 })))
    this.lamp = new THREE.MeshBasicMaterial({ color: 0xff3020 })
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), this.lamp)
    lamp.position.set(0.1, 0.12, 0)
    this.charge.add(lamp)
    this.charge.visible = false
    this.group.add(this.charge)
    scene.add(this.group)
  }

  set visible(on: boolean) { this.group.visible = on }

  /** Which mounds stand (those blown up or not yet grown are hidden). */
  show(active: readonly string[]): void {
    for (const [id, m] of this.mounds) m.visible = active.includes(id)
  }

  /** A charge on the nest `id` (null: none), with `left` seconds of fuse. */
  setCharge(id: string | null, left = 0): void {
    const s = NESTS.spots.find((q) => q.id === id)
    this.charge.visible = !!s
    if (!s) return
    const x = s.x + 1.2, z = s.z + 1.6
    this.charge.position.set(x, outsideHeight(x, z) + 0.12, z)
    this.lamp.color.setHex(Math.sin(this.time * (left < 6 ? 30 : 10)) > 0 ? 0xff3020 : 0x301008)
  }

  update(dt: number, swarming: string | null): void {
    this.time += dt
    const beat = Math.pow(Math.max(0, Math.sin(this.time * (swarming ? 9 : 4.4))), 6)
    this.mat.emissiveIntensity = 0.25 + beat * (swarming ? 2.2 : 1.1)
    for (const [id, m] of this.mounds) { const k = 1 + beat * (id === swarming ? 0.08 : 0.035); m.scale.set(k, 1 + beat * (id === swarming ? 0.12 : 0.05), k) }
  }
}

function mulberry(a: number): () => number {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
