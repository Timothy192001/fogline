// Defences you place (plan Step 80). Rules: rules/defences.ts. What you see out in no-man's-land:
//   - wire belts: a concertina coil on iron pickets (one LineSegments for every belt, one mesh for the pickets);
//     torn wire loses coils as its health goes;
//   - sandbag walls: three rows of the line's own sandbags (one instanced mesh for all of them); clawed walls lose
//     their top bags;
//   - minefields: the traps' spring mines, four to a field (one instanced mesh);
//   - petrol pits: a dark wet hollow (one mesh for all of them) that burns with flame quads (as the fires do).
// The third mounted gun is a MountedGun that game.ts adds to the emplacements and shows when it's placed.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { outsideHeight, sandbagGeometry } from './map.ts'
import { Quads, flameTexture } from './fires.ts'
import { MineField, TRAPS, type Mine } from './rules/traps.ts'
import { DEFENCES, minesAt, type Placed } from './rules/defences.ts'

const MAX_BAGS = 6 * 33, MAX_MINES = 6 * 4, FLAMES = 48

export class DefenceScene {
  /** Tonight's minefield mines (and which socket each came from). */
  readonly mines = new MineField()
  readonly mineOf = new Map<Mine, number>()
  /** Burning pits: socket → seconds of fire left. */
  readonly fire = new Map<number, number>()
  private group = new THREE.Group()
  private wire: THREE.LineSegments
  private pickets: THREE.Mesh
  private bags: THREE.InstancedMesh
  private pits: THREE.Mesh
  private mineMesh: THREE.InstancedMesh
  private flames: Quads
  private puffs: { t: number; life: number; a: number; r: number; spin: number }[] = []
  private key = ''
  private time = 0
  private m4 = new THREE.Matrix4()
  private v = new THREE.Vector3()
  private q = new THREE.Quaternion()
  private s = new THREE.Vector3()

  constructor(private scene: THREE.Scene, burlap: THREE.Material) {
    this.group.name = 'defences'
    this.wire = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x3a3630 }))
    this.pickets = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x2e2a26, roughness: 0.8, metalness: 0.4 }))
    this.bags = new THREE.InstancedMesh(sandbagGeometry(), burlap, MAX_BAGS)
    this.bags.castShadow = true
    this.pits = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: 0x14110d, roughness: 0.15, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -2 }))
    const mg = new THREE.CylinderGeometry(0.06, 0.065, 0.12, 10).translate(0, 0.06, 0)
    this.mineMesh = new THREE.InstancedMesh(mg, new THREE.MeshStandardMaterial({ color: 0x3a3a34, roughness: 0.6, metalness: 0.5 }), MAX_MINES)
    this.flames = new Quads(FLAMES, flameTexture(), true)
    this.flames.mesh.name = 'pit-flames'
    for (let i = 0; i < FLAMES; i++) this.puffs.push({ t: Math.random(), life: 0.5 + Math.random() * 0.5, a: Math.random() * Math.PI * 2, r: Math.sqrt(Math.random()), spin: (Math.random() - 0.5) * 0.5 })
    for (const o of [this.wire, this.pickets, this.bags, this.pits, this.mineMesh, this.flames.mesh]) { o.visible = false; o.frustumCulled = false; this.group.add(o) }
    scene.add(this.group)
  }

  /** Dusk (or a new list): lay tonight's mines and draw what stands. */
  show(list: Placed[]): void {
    this.mines.reset(); this.mineOf.clear(); this.fire.clear()
    for (const p of list) {
      if (p.id !== 'mines' || p.hp <= 0) continue
      const n = Math.round((p.hp / 100) * DEFENCES.kinds.mines.count)
      for (const [x, z] of minesAt(p.s).slice(0, n)) { const k: Mine = { x, z, phase: 'armed', t: 0 }; this.mines.mines.push(k); this.mineOf.set(k, p.s) }
    }
    this.key = ''
    this.refresh(list)
  }

  /** Redraw the wire and the walls when their health has moved on a step (cheap to call every frame). */
  refresh(list: Placed[]): void {
    const key = list.map((p) => `${p.s}${p.id}${Math.ceil(p.hp / 10)}`).join()
    if (key === this.key) return
    this.key = key
    // wire: two coils on pickets; torn coils drop out as health goes
    const lines: number[] = [], posts: THREE.BufferGeometry[] = []
    const bagAt: THREE.Matrix4[] = [], pits: THREE.BufferGeometry[] = []
    for (const p of list) {
      const k = DEFENCES.sockets[p.s]
      if (p.hp <= 0) continue
      const rnd = mulberry(p.s * 97 + 13)
      if (p.id === 'wire') {
        const [hx, hz] = DEFENCES.kinds.wire.half, keep = p.hp / 100
        for (const [dz, r] of [[-hz * 0.4, 0.42], [hz * 0.45, 0.34]] as [number, number][]) {
          const steps = Math.round(hx * 2 * 18)
          let px = 0, py = 0, pz = 0
          for (let i = 0; i <= steps; i++) {
            const x = k.x - hx + (i / steps) * hx * 2, a = (i / 18) * Math.PI * 2 * 2.6
            const z = k.z + dz + Math.sin(a) * r * 0.55, y = outsideHeight(x, z) + r + Math.cos(a) * r
            if (i > 0 && rnd() < keep) lines.push(px, py, pz, x, y, z)
            px = x; py = y; pz = z
          }
        }
        for (let x = k.x - hx; x <= k.x + hx + 0.01; x += 2.5) for (const dz of [-hz, hz]) {
          const zz = k.z + dz * 0.8, g = outsideHeight(x, zz)
          posts.push(new THREE.BoxGeometry(0.05, 1.05, 0.05).rotateZ((rnd() - 0.5) * 0.25).translate(x, g + 0.42, zz))
        }
      } else if (p.id === 'sandbags') {
        const [hx] = DEFENCES.kinds.sandbags.half, per = Math.floor((hx * 2) / 0.6), rows = 3
        const show = Math.ceil((p.hp / 100) * per * rows)
        let n = 0
        for (let row = 0; row < rows; row++) for (let i = 0; i < per - (row % 2); i++) {
          if (n++ >= show) break
          const x = k.x - hx + 0.3 + i * 0.6 + (row % 2) * 0.3 + (rnd() - 0.5) * 0.04
          for (const dz of [-0.17, 0.17]) {
            const y = outsideHeight(x, k.z + dz) - 0.02 + 0.08 + row * 0.15
            bagAt.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, k.z + dz), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (rnd() - 0.5) * 0.12 + (rnd() < 0.5 ? Math.PI : 0), (rnd() - 0.5) * 0.06)), new THREE.Vector3(1, 1, 1)))
          }
        }
      } else if (p.id === 'petrol') {
        const r = DEFENCES.kinds.petrol.r, g = new THREE.CircleGeometry(r, 20).rotateX(-Math.PI / 2)
        const pos = g.getAttribute('position') as THREE.BufferAttribute
        for (let i = 0; i < pos.count; i++) { const x = pos.getX(i) + k.x, z = pos.getZ(i) + k.z; pos.setXYZ(i, x, outsideHeight(x, z) + 0.04, z) }
        g.deleteAttribute('uv'); g.computeVertexNormals()
        pits.push(g)
      }
    }
    this.wire.geometry.dispose()
    this.wire.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lines, 3))
    this.wire.visible = lines.length > 0
    this.pickets.geometry.dispose()
    this.pickets.geometry = posts.length ? mergeGeometries(posts.map((g) => { g.deleteAttribute('uv'); return g }))! : new THREE.BufferGeometry()
    this.pickets.visible = posts.length > 0
    for (let i = 0; i < Math.min(MAX_BAGS, bagAt.length); i++) this.bags.setMatrixAt(i, bagAt[i])
    this.bags.count = Math.min(MAX_BAGS, bagAt.length)
    this.bags.visible = this.bags.count > 0
    this.bags.instanceMatrix.needsUpdate = true
    this.pits.geometry.dispose()
    this.pits.geometry = pits.length ? mergeGeometries(pits)! : new THREE.BufferGeometry()
    this.pits.visible = pits.length > 0
  }

  update(dt: number): void {
    this.time += dt
    for (const [s, t] of this.fire) { if (t - dt <= 0) this.fire.delete(s); else this.fire.set(s, t - dt) }
    // mines in the ground (and jumping)
    let n = 0
    for (const k of this.mines.mines) {
      if (k.phase === 'gone' || n >= MAX_MINES) continue
      const g = outsideHeight(k.x, k.z)
      const up = k.phase === 'jump' ? Math.sin((k.t / TRAPS.mines.jump) * Math.PI * 0.5) * 1.0 : -0.06
      this.v.set(k.x, g + up, k.z)
      this.q.setFromEuler(new THREE.Euler(k.phase === 'jump' ? k.t * 9 : 0, 0, 0))
      this.mineMesh.setMatrixAt(n++, this.m4.compose(this.v, this.q, this.s.set(1, 1, 1)))
    }
    this.q.identity()
    this.mineMesh.count = n
    this.mineMesh.visible = n > 0
    this.mineMesh.instanceMatrix.needsUpdate = true
    // burning pits share the flame quads
    const burning = [...this.fire.entries()]
    this.flames.mesh.visible = burning.length > 0
    if (!burning.length) return
    const fog = this.scene.fog as THREE.FogExp2 | null
    if (fog) { this.flames.mat.uniforms.fogColor.value.copy(fog.color); this.flames.mat.uniforms.fogDensity.value = fog.density * 0.7 }
    const P = DEFENCES.kinds.petrol
    this.puffs.forEach((f, i) => {
      const [s, left] = burning[i % burning.length], k = DEFENCES.sockets[s]
      const heat = Math.min(1, (P.burn - left) / 0.5, left / 2)
      f.t += dt / f.life
      if (f.t >= 1) f.t -= 1
      const t = f.t, sz = 0.6 + heat * 0.6
      const x = k.x + Math.cos(f.a) * f.r * P.r * 0.85, z = k.z + Math.sin(f.a) * f.r * P.r * 0.85
      this.v.set(x + Math.sin(this.time * 3 + f.spin * 9) * 0.06 * t, outsideHeight(x, z) + 0.25 * sz + t * 1.3 * sz, z)
      this.flames.mesh.setMatrixAt(i, this.m4.compose(this.v, this.q, this.s.set((1.1 - t * 0.7) * sz, (1.5 + t * 0.5) * sz, 1)))
      this.flames.col.setXYZW(i, 1.0, 0.6 - t * 0.4, 0.2 - t * 0.18, Math.sin(Math.PI * Math.min(1, t * 1.15)) * heat)
      this.flames.spin.setX(i, f.spin * t)
    })
    this.flames.mesh.instanceMatrix.needsUpdate = true
    this.flames.col.needsUpdate = true
    this.flames.spin.needsUpdate = true
  }
}

function mulberry(a: number): () => number {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
