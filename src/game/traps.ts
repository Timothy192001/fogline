// Traps (plan Step 32). Rules: rules/traps.ts. What you see and hear:
//   - the electric wire: a switch box on the fire trench's back wall; while live, blue-white arcs jump along the
//     nearest wire belt with sparks and a crackling hum (one LineSegments and one Points, both hidden when off);
//   - the petrol trench: a pipe and a sunken channel across the ruined farm's floor and a valve by its door; the
//     petrol floods along it (the channel goes wet and dark), then burns (flame quads, the same as the fires);
//   - spring mines: a box of them on the back wall; the ones you push into the mud (up to 8, one instanced mesh)
//     spring up when a zombie steps near and burst (a shell's flash, mud and sound: soundscape.strike).
import * as THREE from 'three'
import { bake } from './pickups.ts'
import { outsideHeight, groundAt } from './map.ts'
import { Quads, flameTexture } from './fires.ts'
import { TRAPS, TrapTimer, MineField, type Mine } from './rules/traps.ts'
import type { Audio } from '../engine/audio.ts'

const ARCS = 28, ARC_SEGS = 6, SPARKS = 90, FLAMES = 46

export class TrapsScene {
  readonly wire = new TrapTimer(TRAPS.wire.secs, TRAPS.wire.cool)
  readonly petrol = new TrapTimer(TRAPS.petrol.secs, TRAPS.petrol.cool)
  readonly mines = new MineField()
  /** The petrol trench's pieces (drawn only with the ruin: game.ts adds it to that area). */
  readonly ruinGroup = new THREE.Group()
  private arcs: THREE.LineSegments
  private sparks: THREE.Points
  private flames: Quads
  private channel: THREE.Mesh
  private channelMat: THREE.MeshStandardMaterial
  private lamp: THREE.Mesh
  private mineMesh: THREE.InstancedMesh
  private zapLoop: { stop(): void } | null = null
  private blazeLoop: { stop(): void } | null = null
  private time = 0
  private arcT = 0
  private flamePuffs: { x: number; t: number; life: number; dx: number; spin: number }[] = []
  private m4 = new THREE.Matrix4()
  private v = new THREE.Vector3()
  private q = new THREE.Quaternion()
  private s = new THREE.Vector3()

  constructor(private scene: THREE.Scene, private audio: Audio) {
    const M = (c: number, r = 0.7, m = 0.4) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m })
    const add = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); to.add(o); return o
    }
    const iron = M(0x2c2c2a), wood = M(0x4a3a28, 0.9, 0), green = M(0x34402f, 0.6, 0.3), rust = M(0x5a3424, 0.8, 0.3)

    // ---- the wire's switch box, on the back wall (faces -z, into the trench)
    {
      const [sx, sz] = TRAPS.wire.switch
      const root = new THREE.Group()
      const shell = new THREE.Group()
      add(shell, new THREE.BoxGeometry(0.42, 0.55, 0.16), green, 0, 0, 0)
      add(shell, new THREE.BoxGeometry(0.3, 0.06, 0.004), M(0xd8c890, 0.8, 0), 0, 0.18, -0.082) // painted danger plate
      add(shell, new THREE.BoxGeometry(0.06, 0.24, 0.05), iron, 0.12, -0.05, -0.1) // lever slot
      add(shell, new THREE.CylinderGeometry(0.018, 0.018, 1.2, 6), iron, -0.14, 0.86, 0) // cable up the wall
      add(shell, new THREE.CylinderGeometry(0.018, 0.018, 1.0, 6), iron, 0.6, 1.47, 0.0, 0, 0, Math.PI / 2) // ... and off along the top toward the wire
      add(shell, new THREE.BoxGeometry(0.03, 0.22, 0.03), M(0x8a2a20, 0.5, 0.3), 0.12, 0.05, -0.14) // the lever (thrown: the lamp says so)
      bake(shell, true)
      root.add(shell)
      this.lamp = add(root, new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial({ color: 0x302820 }), -0.1, -0.05, -0.09)
      root.position.set(sx, -0.75, sz - 0.08)
      root.name = 'trap-switch'
      scene.add(root)
    }

    // ---- the mine box, on the back wall
    {
      const [bx, bz] = TRAPS.mines.box
      const root = new THREE.Group()
      add(root, new THREE.BoxGeometry(0.7, 0.32, 0.4), wood, 0, 0.16, 0)
      add(root, new THREE.BoxGeometry(0.72, 0.03, 0.42), M(0x3a2c1e, 0.9, 0), 0, 0.33, 0)
      add(root, new THREE.BoxGeometry(0.5, 0.1, 0.004), M(0xc8b880, 0.9, 0), 0, 0.17, -0.202) // stencil band
      for (const x of [-0.2, 0, 0.2]) add(root, mineGeometry(), M(0x3a3a34, 0.6, 0.5), x, 0.38, 0.02)
      bake(root, true)
      root.position.set(bx, groundAt(bx, bz - 0.3), bz - 0.25)
      root.name = 'trap-mines'
      scene.add(root)
    }
    this.mineMesh = new THREE.InstancedMesh(mineGeometry(), M(0x3a3a34, 0.6, 0.5), TRAPS.mines.max)
    this.mineMesh.count = 0
    this.mineMesh.frustumCulled = false
    this.mineMesh.name = 'mines'
    scene.add(this.mineMesh)

    // ---- the live wire: arcs (zig-zags between random points on the belt) and sparks
    {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARCS * ARC_SEGS * 2 * 3), 3))
      this.arcs = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xa8d0ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }))
      this.arcs.frustumCulled = false
      this.arcs.visible = false
      this.arcs.name = 'wire-arcs'
      scene.add(this.arcs)
      const sg = new THREE.BufferGeometry()
      sg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(SPARKS * 3), 3))
      this.sparks = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xbcd8ff, size: 0.06, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }))
      this.sparks.frustumCulled = false
      this.sparks.visible = false
      scene.add(this.sparks)
    }

    // ---- the petrol trench: the channel, its pipe, the valve
    {
      const p = TRAPS.petrol, len = p.x1 - p.x0, cx = (p.x0 + p.x1) / 2
      const y = outsideHeight(cx, p.z)
      this.channelMat = M(0x2a241c, 0.95, 0)
      this.channel = add(this.ruinGroup, new THREE.PlaneGeometry(len, p.half * 1.6).rotateX(-Math.PI / 2), this.channelMat, cx, y + 0.015, p.z)
      this.channel.receiveShadow = true
      const shell = new THREE.Group()
      // edging boards either side, the pipe along the back edge with a nozzle every 2 m
      for (const s of [-1, 1]) add(shell, new THREE.BoxGeometry(len, 0.08, 0.06), wood, cx, y + 0.04, p.z + s * p.half * 0.85)
      add(shell, new THREE.CylinderGeometry(0.035, 0.035, len, 8), rust, cx, y + 0.1, p.z - p.half - 0.05, 0, 0, Math.PI / 2)
      for (let x = p.x0 + 1; x < p.x1; x += 2) add(shell, new THREE.CylinderGeometry(0.02, 0.02, 0.12, 6), rust, x, y + 0.08, p.z - p.half + 0.02, Math.PI / 2, 0, 0)
      // pipe from the channel up to the valve by the door, along the east wall's inside
      const [vx, vz] = p.valve
      add(shell, new THREE.CylinderGeometry(0.035, 0.035, Math.abs(vz - (p.z - p.half)), 8), rust, vx, y + 0.1, (vz + p.z - p.half) / 2, Math.PI / 2, 0, 0)
      add(shell, new THREE.CylinderGeometry(0.035, 0.035, 0.8, 8), rust, vx, y + 0.5, vz)
      add(shell, new THREE.CylinderGeometry(0.09, 0.09, 0.14, 10), iron, vx, y + 0.95, vz) // valve body
      // a petrol drum beside it
      add(shell, new THREE.CylinderGeometry(0.29, 0.29, 0.88, 14), M(0x5a2a1e, 0.6, 0.4), vx - 0.15, y + 0.44, vz + 0.62)
      add(shell, new THREE.TorusGeometry(0.12, 0.016, 6, 14), M(0x8a2a20, 0.5, 0.4), vx - 0.11, y + 0.95, vz, 0, Math.PI / 2, 0) // the valve wheel
      bake(shell, true)
      this.ruinGroup.add(shell)
      this.ruinGroup.name = 'trap-petrol'
      scene.add(this.ruinGroup)
      this.flames = new Quads(FLAMES, flameTexture(), true)
      this.flames.mesh.visible = false
      this.flames.mesh.name = 'petrol-flames'
      scene.add(this.flames.mesh)
      const r = mulberry(17)
      for (let i = 0; i < FLAMES; i++) this.flamePuffs.push({ x: p.x0 + 0.3 + r() * (len - 0.6), t: r(), life: 0.6 + r() * 0.5, dx: (r() - 0.5) * p.half * 1.2, spin: (r() - 0.5) * 0.5 })
    }
  }

  /** Where the switch, valve and mine box are (for the use prompts). */
  get switchAt(): THREE.Vector3 { return new THREE.Vector3(TRAPS.wire.switch[0], -0.8, TRAPS.wire.switch[1] - 0.2) }
  get valveAt(): THREE.Vector3 { const [x, z] = TRAPS.petrol.valve; return new THREE.Vector3(x, outsideHeight(x, z) + 0.9, z) }
  get boxAt(): THREE.Vector3 { const [x, z] = TRAPS.mines.box; return new THREE.Vector3(x, -1.2, z - 0.3) }

  /** The switch is thrown / the valve opened (sound and the lever; game.ts has already taken the Pay). */
  started(id: 'wire' | 'petrol'): void {
    if (id === 'wire') {
      this.audio.play('thud', { at: this.switchAt, volume: 0.6, ref: 3 })
      this.zapLoop = this.audio.play('zap', { at: new THREE.Vector3(0, outsideHeight(0, TRAPS.wire.z) + 0.6, TRAPS.wire.z), volume: 0.9, ref: 14, loop: true })
    } else {
      this.audio.play('scrape', { at: this.valveAt, volume: 0.6, ref: 3 })
    }
  }

  /** A mine pushed into the mud. */
  placed(k: Mine): void {
    this.audio.play('thud', { at: new THREE.Vector3(k.x, outsideHeight(k.x, k.z), k.z), volume: 0.5, ref: 3 })
  }

  /** A mine springing up (the sound; it bursts a moment later). */
  jumped(k: Mine): void { this.audio.play('spring', { at: new THREE.Vector3(k.x, outsideHeight(k.x, k.z), k.z), volume: 0.9, ref: 8 }) }

  update(dt: number, cam: THREE.Camera): void {
    this.time += dt
    if (this.wire.update(dt) === 'off') { this.zapLoop?.stop(); this.zapLoop = null }
    const was = this.petrol.phase, wasT = this.petrol.t
    if (this.petrol.update(dt) === 'off') { this.blazeLoop?.stop(); this.blazeLoop = null }
    const burning = this.burning
    if (was === 'on' && wasT < TRAPS.petrol.flood && burning) {
      this.audio.play('whoosh', { at: this.channelCentre(), volume: 1, ref: 10 })
      this.blazeLoop = this.audio.play('blaze', { at: this.channelCentre(), volume: 0.9, ref: 10, loop: true })
    }

    // the petrol trench is small and behind the farm's walls: drawn only from nearby
    const cp = cam.position, p0 = TRAPS.petrol
    this.ruinGroup.visible = Math.hypot(cp.x - (p0.x0 + p0.x1) / 2, cp.z - p0.z) < 32

    // switch box: lever down and the lamp red while live
    const live = this.wire.phase === 'on'
    ;(this.lamp.material as THREE.MeshBasicMaterial).color.setHex(live ? 0xff5a30 : this.wire.phase === 'cool' ? 0x60401c : 0x302820)

    // arcs and sparks along the live stretch
    this.arcs.visible = this.sparks.visible = live
    if (live) {
      this.arcT -= dt
      if (this.arcT <= 0) {
        this.arcT = 0.05
        const w = TRAPS.wire, pos = this.arcs.geometry.getAttribute('position') as THREE.BufferAttribute
        let i = 0
        for (let a = 0; a < ARCS; a++) {
          const x0 = w.x0 + Math.random() * (w.x1 - w.x0), len = 0.4 + Math.random() * 1.6
          const z0 = w.z + (Math.random() - 0.5) * w.belt * 1.4
          const g = outsideHeight(x0, z0)
          let px = x0, py = g + 0.2 + Math.random() * 0.7, pz = z0
          for (let s = 0; s < ARC_SEGS; s++) {
            const nx = px + len / ARC_SEGS, ny = g + 0.15 + Math.random() * 0.85, nz = z0 + (Math.random() - 0.5) * 0.5
            pos.setXYZ(i++, px, py, pz); pos.setXYZ(i++, nx, ny, nz)
            px = nx; py = ny; pz = nz
          }
        }
        pos.needsUpdate = true
        ;(this.arcs.material as THREE.LineBasicMaterial).opacity = 0.55 + Math.random() * 0.45
        const sp = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute
        for (let k = 0; k < SPARKS; k++) {
          const x = w.x0 + Math.random() * (w.x1 - w.x0), z = w.z + (Math.random() - 0.5) * w.belt * 1.6
          sp.setXYZ(k, x, outsideHeight(x, z) + 0.1 + Math.random() * 1.0, z)
        }
        sp.needsUpdate = true
      }
    }

    // petrol: wet and dark while it floods, then the flames
    const p = TRAPS.petrol
    const flooding = this.petrol.phase === 'on'
    const wet = flooding ? Math.min(1, this.petrol.t / p.flood) : this.petrol.phase === 'cool' ? Math.max(0, 1 - this.petrol.t / 8) : 0
    this.channelMat.color.setHex(0x2a241c).lerp(new THREE.Color(0x0e0c0a), wet)
    this.channelMat.roughness = 0.95 - wet * 0.8
    this.flames.mesh.visible = burning
    if (burning) {
      const fog = this.scene.fog as THREE.FogExp2
      this.flames.mat.uniforms.fogColor.value.copy(fog.color)
      this.flames.mat.uniforms.fogDensity.value = fog.density * 0.7
      const left = p.secs - this.petrol.t
      const k = Math.min(1, (this.petrol.t - p.flood) / 0.6, left / 2) // flares up, dies down at the end
      const y = outsideHeight((p.x0 + p.x1) / 2, p.z)
      let i = 0
      for (const f of this.flamePuffs) {
        f.t += dt / f.life
        if (f.t >= 1) f.t -= 1
        const t = f.t, sz = 0.55 + k * 0.5
        this.v.set(f.x + Math.sin(this.time * 3 + f.spin * 9) * 0.06 * t, y + 0.25 * sz + t * 1.4 * sz, p.z + f.dx * (1 - t * 0.5))
        this.m4.compose(this.v, this.q, this.s.set((1.1 - t * 0.7) * sz, (1.5 + t * 0.5) * sz, 1))
        this.flames.mesh.setMatrixAt(i, this.m4)
        this.flames.col.setXYZW(i, 1.0, 0.6 - t * 0.4, 0.2 - t * 0.18, Math.sin(Math.PI * Math.min(1, t * 1.15)) * k)
        this.flames.spin.setX(i, f.spin * t)
        i++
      }
      this.flames.mesh.instanceMatrix.needsUpdate = true
      this.flames.col.needsUpdate = true
      this.flames.spin.needsUpdate = true
    }

    // mines in the ground (and jumping)
    let n = 0
    for (const k of this.mines.mines) {
      if (k.phase === 'gone' || n >= TRAPS.mines.max) continue
      const g = outsideHeight(k.x, k.z)
      const up = k.phase === 'jump' ? Math.sin((k.t / TRAPS.mines.jump) * Math.PI * 0.5) * 1.0 : -0.06
      this.v.set(k.x, g + up, k.z)
      this.q.setFromEuler(new THREE.Euler(k.phase === 'jump' ? k.t * 9 : 0, 0, 0))
      this.m4.compose(this.v, this.q, this.s.set(1, 1, 1))
      this.mineMesh.setMatrixAt(n++, this.m4)
    }
    this.q.identity()
    this.mineMesh.count = n
    this.mineMesh.visible = n > 0
    this.mineMesh.instanceMatrix.needsUpdate = true
  }

  /** The petrol is alight. */
  get burning(): boolean { return this.petrol.phase === 'on' && this.petrol.t >= TRAPS.petrol.flood }

  private channelCentre(): THREE.Vector3 { const p = TRAPS.petrol, x = (p.x0 + p.x1) / 2; return new THREE.Vector3(x, outsideHeight(x, p.z) + 0.5, p.z) }

  /** A new game. */
  reset(): void {
    this.wire.reset(); this.petrol.reset(); this.mines.reset()
    this.zapLoop?.stop(); this.blazeLoop?.stop(); this.zapLoop = this.blazeLoop = null
  }
}

/** A spring mine: a squat canister with three prongs on top. */
function mineGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [new THREE.CylinderGeometry(0.06, 0.065, 0.12, 10).translate(0, 0.06, 0)]
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; parts.push(new THREE.CylinderGeometry(0.005, 0.005, 0.06, 4).translate(Math.cos(a) * 0.02, 0.15, Math.sin(a) * 0.02)) }
  for (const p of parts) for (const k of Object.keys(p.attributes)) if (k !== 'position' && k !== 'normal') p.deleteAttribute(k)
  const out = mergeSimple(parts.map((p) => (p.index ? p.toNonIndexed() : p)))
  return out
}

function mergeSimple(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const n = parts.reduce((s, p) => s + p.attributes.position.count, 0)
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3)
  let o = 0
  for (const p of parts) { pos.set(p.attributes.position.array as Float32Array, o * 3); nor.set(p.attributes.normal.array as Float32Array, o * 3); o += p.attributes.position.count }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  return g
}

function mulberry(a: number): () => number {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
