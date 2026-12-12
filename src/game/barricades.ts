// Sandbag barricades on the parapet (plan Step 21). Rules and numbers: rules/barricade.ts. Here: what they
// look like (a plank frame with layers of sandbags, all instanced: 2 draw calls for the lot), the bags that
// are pulled off and flop into the trench, and the hold-use rebuild.
import * as THREE from 'three'
import { BARRICADE, Barricades } from './rules/barricade.ts'
import { T, outsideHeight, sandbagGeometry, type MapBuild } from './map.ts'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Audio } from '../engine/audio.ts'

/** Where the bags sit across the parapet (z) and how tall a layer is (m). */
const Z = T.front - 0.5
const LAYER = 0.14
const BAGS = 2 // per layer
const FALLEN = 24 // bags lying in the trench at once (the oldest is tidied away)

interface Fall { slot: number; t: number; from: THREE.Vector3; to: THREE.Vector3; spin: THREE.Euler; i: number }

export class BarricadeLine {
  readonly state = new Barricades()
  readonly xs = BARRICADE.xs
  private bags: THREE.InstancedMesh
  private frame: THREE.Mesh
  private base: number[]
  private falls: Fall[] = []
  private lying: { slot: number; i: number }[] = []
  private nextSlot = 0
  private m4 = new THREE.Matrix4()
  private q = new THREE.Quaternion()
  private s = new THREE.Vector3(1, 1, 1)
  private v = new THREE.Vector3()
  private hidden = new THREE.Matrix4().makeScale(0, 0, 0)
  /** Per layer, a little jitter so the stacks don't look machine-made. */
  private jitter: { dx: number; ry: number }[] = []

  constructor(scene: THREE.Scene, map: MapBuild, private audio: Audio) {
    const n = this.xs.length
    this.base = this.xs.map((x) => Math.max(0, outsideHeight(x, Z) * 0.5) + 0.06 + 2 * 0.13 + 0.08)
    const total = n * BARRICADE.segments * BAGS + FALLEN
    this.bags = new THREE.InstancedMesh(sandbagGeometry(), map.mats.burlap, total)
    this.bags.name = 'barricade-bags'
    this.bags.castShadow = false
    this.bags.receiveShadow = true
    const c = new THREE.Color()
    let seed = 7
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
    for (let i = 0; i < total; i++) {
      const v = 0.6 + rnd() * 0.35
      c.setRGB(v, v * 0.95, v * 0.86)
      this.bags.setColorAt(i, c)
      this.jitter.push({ dx: (rnd() - 0.5) * 0.08, ry: (rnd() - 0.5) * 0.18 })
    }
    // the plank frames: two posts, a sill and a top rail each, merged into one mesh
    const parts: THREE.BufferGeometry[] = []
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, rz = 0) => {
      const g = new THREE.BoxGeometry(w, h, d)
      if (rz) g.rotateZ(rz)
      g.translate(x, y, z)
      parts.push(g)
    }
    this.xs.forEach((x, i) => {
      const y0 = this.base[i]
      const top = y0 + BARRICADE.segments * LAYER + 0.08
      for (const side of [-1, 1]) box(0.11, top - y0 + 0.5, 0.11, x + side * 0.72, (top + y0 - 0.5) / 2, Z - 0.22)
      box(1.6, 0.09, 0.16, x, top, Z - 0.22) // top rail
      box(1.55, 0.06, 0.05, x, y0 + 0.36, Z - 0.3, 0.42) // a brace across the outside
    })
    const merged = mergeGeometries(parts)
    this.frame = new THREE.Mesh(merged, map.mats.wood)
    this.frame.name = 'barricade-frames'
    this.frame.castShadow = true
    this.frame.receiveShadow = true
    scene.add(this.bags, this.frame)
    for (let i = 0; i < total; i++) this.bags.setMatrixAt(i, this.hidden)
    for (let i = 0; i < n; i++) this.draw(i)
    this.fitCount()
    // instances move (falling bags): a sphere round the whole line so it is never wrongly culled
    this.bags.boundingSphere = new THREE.Sphere(new THREE.Vector3((this.xs[0] + this.xs[n - 1]) / 2, 0, 0), (this.xs[n - 1] - this.xs[0]) / 2 + 6)
  }

  /** Where barricade i is (on the parapet). */
  at(i: number, out = new THREE.Vector3()): THREE.Vector3 { return out.set(this.xs[i], this.base[i], Z) }

  /** Stand-in for a zombie at barricade i: where it waits outside. */
  outside(i: number): { x: number; z: number } { return { x: this.xs[i], z: T.front - 1.4 } }

  /** Draw only up to the last fallen-bag slot in use (hidden instances still cost triangles). */
  private fitCount(): void {
    const first = this.xs.length * BARRICADE.segments * BAGS
    let last = first
    for (const f of this.falls) last = Math.max(last, f.slot + 1)
    for (const f of this.lying) last = Math.max(last, f.slot + 1)
    this.bags.count = last
  }

  /** Redraw barricade i's standing layers. */
  private draw(i: number): void {
    const layers = this.state.layers[i]
    for (let l = 0; l < BARRICADE.segments; l++) for (let b = 0; b < BAGS; b++) {
      const slot = (i * BARRICADE.segments + l) * BAGS + b
      if (l >= layers) { this.bags.setMatrixAt(slot, this.hidden); continue }
      const j = this.jitter[slot]
      const off = (l % 2) * 0.12 - 0.06
      this.v.set(this.xs[i] + (b - 0.5) * 0.62 + off + j.dx, this.base[i] + LAYER * (l + 0.5), Z)
      this.q.setFromEuler(new THREE.Euler(0, j.ry, 0))
      this.bags.setMatrixAt(slot, this.m4.compose(this.v, this.q, this.s))
    }
    this.bags.instanceMatrix.needsUpdate = true
  }

  /** A zombie pulls the top layer off barricade i: its bags flop into the trench. False if none left. */
  tear(i: number): boolean {
    const l = this.state.layers[i] - 1
    if (!this.state.tear(i)) return false
    this.draw(i)
    for (let b = 0; b < BAGS; b++) {
      const slot = this.freeSlot(i)
      const from = new THREE.Vector3(this.xs[i] + (b - 0.5) * 0.62, this.base[i] + LAYER * (l + 0.5), Z)
      const to = new THREE.Vector3(this.xs[i] + (Math.random() - 0.5) * 1.6, T.duck + 0.07, -0.3 + Math.random() * 0.9)
      this.falls.push({ slot, t: -b * 0.12, from, to, spin: new THREE.Euler((Math.random() - 0.5) * 0.4, Math.random() * Math.PI, (Math.random() - 0.5) * 0.4), i })
    }
    this.fitCount()
    this.audio.play('drag', { at: this.at(i), volume: 0.8, ref: 6, cap: 'barricade' })
    this.audio.play('rip', { at: this.at(i), volume: 0.7, ref: 5, rate: 0.9 + Math.random() * 0.2 }) // Step 94: the sacking tears
    return true
  }

  /** Put one layer back on barricade i (a bag lying nearby is picked up). Returns the Pay it earns, -1 if whole. */
  repair(i: number, wave: number, pay: number): number {
    const got = this.state.repair(i, wave, pay)
    if (got < 0) return got
    this.draw(i)
    // tidy one of its fallen bags away
    for (let k = 0; k < BAGS; k++) {
      const idx = this.lying.findIndex((f) => f.i === i)
      if (idx < 0) break
      this.bags.setMatrixAt(this.lying[idx].slot, this.hidden)
      this.lying.splice(idx, 1)
    }
    this.fitCount()
    this.bags.instanceMatrix.needsUpdate = true
    this.audio.play('thud', { at: this.at(i), volume: 0.5, ref: 4 })
    return got
  }

  /** A slot for a falling bag: a free one, or the oldest one lying in the trench. */
  private freeSlot(i: number): number {
    const first = this.xs.length * BARRICADE.segments * BAGS
    const used = new Set([...this.falls.map((f) => f.slot), ...this.lying.map((f) => f.slot)])
    for (let k = 0; k < FALLEN; k++) {
      const slot = first + ((this.nextSlot + k) % FALLEN)
      if (!used.has(slot)) { this.nextSlot = (this.nextSlot + k + 1) % FALLEN; return slot }
    }
    const old = this.lying.shift()!
    void i
    return old.slot
  }

  update(dt: number): void {
    if (!this.falls.length) return
    for (let k = this.falls.length - 1; k >= 0; k--) {
      const f = this.falls[k]
      f.t += dt
      const u = Math.min(1, Math.max(0, f.t / 0.55))
      this.v.lerpVectors(f.from, f.to, u)
      this.v.y = THREE.MathUtils.lerp(f.from.y, f.to.y, u * u) + Math.sin(u * Math.PI) * 0.35
      const e = new THREE.Euler(f.spin.x * u * 3, f.spin.y * u, f.spin.z * u * 3)
      this.q.setFromEuler(e)
      this.bags.setMatrixAt(f.slot, this.m4.compose(this.v, this.q, this.s))
      if (u >= 1) {
        this.falls.splice(k, 1)
        this.lying.push({ slot: f.slot, i: f.i })
        this.audio.play('thud', { at: f.to, volume: 0.6, ref: 4 })
      }
    }
    this.bags.instanceMatrix.needsUpdate = true
  }

  /** Back to whole (a new game). */
  reset(): void {
    this.state.reset()
    for (let i = 0; i < this.xs.length; i++) this.draw(i)
    for (const f of [...this.falls, ...this.lying]) this.bags.setMatrixAt(f.slot, this.hidden)
    this.falls.length = 0
    this.lying.length = 0
    this.fitCount()
    this.bags.instanceMatrix.needsUpdate = true
  }
}
