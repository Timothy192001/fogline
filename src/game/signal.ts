// The Signal Quest (plan Step 35). Rules: rules/signal.ts. What's in the world: the four wireless parts (each a
// small baked object: a valve in its padded box, a copper tuning coil, a glass accumulator cell, an aerial reel;
// the cellar's part stays out of sight down the farm's cellar, under the hatch field.ts already built), a dead
// officer lying across the wire with his map case, the field telephone on the fire trench's back wall, and a
// glint (a twinkling sprite) over each part still lying about, seen only from close by.
import * as THREE from 'three'
import { bake } from './pickups.ts'
import { groundAt } from './map.ts'
import { SIGNAL, SignalState, type PartId, type Placed } from './rules/signal.ts'
import type { Interact } from './interact.ts'
import type { Audio } from '../engine/audio.ts'

/** Step 94: the wireless crackling on the field telephone while the operator calls the guns. Tim: change these. */
const RADIO = {
  /** Seconds between bursts of static (a random spread is added), and how loud / how far it carries (m). */
  every: 2.2, spread: 1.6, volume: 0.6, ref: 4,
  /** The burst when the guns answer. */
  answerVolume: 0.9,
}

interface Spot { p: Placed; model: THREE.Object3D | null; glint: THREE.Sprite; at: THREE.Vector3 }

export class SignalScene {
  state: SignalState
  /** Only in Hold the Line. */
  active = true
  private spots: Spot[] = []
  private models = new Map<PartId, THREE.Object3D>()
  private officer: THREE.Object3D
  readonly phone: THREE.Object3D
  private glintTex: THREE.Texture
  private time = 0
  private staticT = 0
  private wasPhase = 'hunting'
  /** Holds whatever lies in the HQ dugout room (game.ts hands it to `areas`, so it's only drawn from inside). */
  readonly hqHolder = new THREE.Group()

  constructor(private scene: THREE.Scene, private audio: Audio, rnd: () => number = Math.random) {
    const M = (c: number, r = 0.7, m = 0.2) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m })
    const add = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => {
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); to.add(o); return o
    }
    const wood = M(0x5a4430, 0.85, 0), dark = M(0x1e1c1a, 0.6, 0.4), brass = M(0x9a7a3a, 0.35, 0.85), copper = M(0xa0582c, 0.35, 0.85), glass = M(0x8aa0a0, 0.15, 0.1), felt = M(0x4a3a32, 1, 0), khaki = M(0x4e4a34, 0.95, 0), leather = M(0x3e2a1a, 0.7, 0.1)

    // ---- the parts
    {
      // valve: a glass bulb on a black base, in a felt-lined open box
      const g = new THREE.Group()
      add(g, new THREE.BoxGeometry(0.22, 0.07, 0.16), wood, 0, 0.035, 0)
      add(g, new THREE.BoxGeometry(0.2, 0.01, 0.14), felt, 0, 0.072, 0)
      add(g, new THREE.CylinderGeometry(0.025, 0.025, 0.03, 10), dark, 0.02, 0.09, 0, 0, 0, Math.PI / 2)
      add(g, new THREE.SphereGeometry(0.035, 12, 8).scale(1.7, 1, 1), glass, -0.04, 0.095, 0)
      add(g, new THREE.BoxGeometry(0.22, 0.12, 0.01), wood, 0, 0.1, -0.085, -0.5, 0, 0) // the lid, flipped open
      this.models.set('valve', g)
    }
    {
      // tuning coil: copper wound on a dark former, brass end caps and a slider bar
      const g = new THREE.Group()
      add(g, new THREE.CylinderGeometry(0.06, 0.06, 0.2, 14), copper, 0, 0.065, 0, 0, 0, Math.PI / 2)
      for (const s of [-1, 1]) add(g, new THREE.CylinderGeometry(0.07, 0.07, 0.015, 14), dark, s * 0.105, 0.065, 0, 0, 0, Math.PI / 2)
      add(g, new THREE.BoxGeometry(0.22, 0.012, 0.012), brass, 0, 0.14, 0)
      add(g, new THREE.BoxGeometry(0.03, 0.03, 0.03), dark, 0.03, 0.13, 0)
      this.models.set('coil', g)
    }
    {
      // accumulator cell: a glass box with lead plates and two brass terminals, in a carrying frame
      const g = new THREE.Group()
      add(g, new THREE.BoxGeometry(0.14, 0.2, 0.1), glass, 0, 0.1, 0)
      for (const x of [-0.04, 0, 0.04]) add(g, new THREE.BoxGeometry(0.008, 0.16, 0.08), M(0x5a5a58, 0.6, 0.6), x, 0.09, 0)
      add(g, new THREE.BoxGeometry(0.15, 0.02, 0.11), dark, 0, 0.205, 0)
      for (const x of [-0.04, 0.04]) add(g, new THREE.CylinderGeometry(0.01, 0.01, 0.03, 8), brass, x, 0.23, 0)
      add(g, new THREE.TorusGeometry(0.05, 0.006, 5, 12, Math.PI), leather, 0, 0.215, 0)
      this.models.set('cell', g)
    }
    {
      // aerial reel: a wooden drum of copper wire with a crank
      const g = new THREE.Group()
      add(g, new THREE.CylinderGeometry(0.05, 0.05, 0.12, 12), copper, 0, 0.09, 0, 0, 0, Math.PI / 2)
      for (const s of [-1, 1]) add(g, new THREE.CylinderGeometry(0.09, 0.09, 0.012, 14), wood, s * 0.066, 0.09, 0, 0, 0, Math.PI / 2)
      add(g, new THREE.BoxGeometry(0.15, 0.02, 0.03), wood, 0, 0.01, 0)
      add(g, new THREE.BoxGeometry(0.01, 0.06, 0.01), dark, 0.08, 0.12, 0.03)
      this.models.set('reel', g)
    }
    for (const g of this.models.values()) { bake(g, true); g.visible = false; scene.add(g) }

    // ---- the dead officer: face down across the wire, greatcoat, Sam Browne belt, peaked cap fallen beside him
    {
      const g = new THREE.Group()
      const body = new THREE.Group()
      add(body, new THREE.BoxGeometry(0.42, 0.22, 0.62), khaki, 0, 0.12, 0) // back and shoulders under the greatcoat
      add(body, new THREE.BoxGeometry(0.46, 0.2, 0.42), khaki, 0, 0.1, 0.46) // coat skirts over the hips
      for (const s of [-1, 1]) {
        add(body, new THREE.CylinderGeometry(0.07, 0.06, 0.72, 8), khaki, s * 0.12, 0.08, 0.98, Math.PI / 2, 0, s * 0.08) // legs
        add(body, new THREE.BoxGeometry(0.1, 0.1, 0.22), leather, s * 0.14, 0.07, 1.4) // boots
        add(body, new THREE.CylinderGeometry(0.05, 0.045, 0.6, 7), khaki, s * 0.34, 0.08, -0.18, Math.PI / 2, s * 0.5, 0) // arms flung out
      }
      add(body, new THREE.SphereGeometry(0.1, 10, 8), M(0x3a2e24, 0.9, 0), 0, 0.12, -0.42) // the back of the head
      add(body, new THREE.BoxGeometry(0.05, 0.02, 0.66), leather, 0.06, 0.235, 0.08, 0, 0, -0.1) // cross strap
      add(body, new THREE.BoxGeometry(0.46, 0.04, 0.05), leather, 0, 0.215, 0.3) // belt
      add(body, new THREE.BoxGeometry(0.2, 0.06, 0.14), leather, 0.32, 0.05, 0.36) // the map case, open
      add(body, new THREE.CylinderGeometry(0.13, 0.12, 0.06, 12), khaki, -0.45, 0.04, -0.62) // the cap
      add(body, new THREE.BoxGeometry(0.2, 0.01, 0.08), leather, -0.45, 0.02, -0.52)
      body.rotation.set(0.05, 0.6, 0.04)
      g.add(body)
      bake(g, true)
      g.visible = false
      this.officer = g
      scene.add(g)
    }

    // ---- the field telephone: a leather-cased box on a shelf, its handset on the hook, the line running up the wall
    {
      const [px, pz] = SIGNAL.phone
      const g = new THREE.Group()
      add(g, new THREE.BoxGeometry(0.5, 0.04, 0.26), wood, 0, 0, 0) // shelf
      for (const s of [-1, 1]) add(g, new THREE.BoxGeometry(0.03, 0.18, 0.2), wood, s * 0.2, -0.1, 0.02, 0.6, 0, 0) // brackets
      add(g, new THREE.BoxGeometry(0.3, 0.2, 0.2), leather, -0.02, 0.12, 0)
      add(g, new THREE.BoxGeometry(0.26, 0.02, 0.16), dark, -0.02, 0.23, 0)
      add(g, new THREE.CylinderGeometry(0.012, 0.012, 0.22, 6), dark, -0.02, 0.26, -0.02, 0, 0, Math.PI / 2) // the handset
      for (const s of [-1, 1]) add(g, new THREE.CylinderGeometry(0.028, 0.022, 0.04, 8), dark, -0.02 + s * 0.11, 0.26, -0.02, 0, 0, Math.PI / 2)
      add(g, new THREE.CylinderGeometry(0.02, 0.02, 0.05, 8), brass, 0.16, 0.12, -0.05, 0, 0, Math.PI / 2) // the crank
      add(g, new THREE.CylinderGeometry(0.006, 0.006, 1.4, 4), dark, 0.18, 0.75, 0.08) // the line up the wall
      bake(g, true)
      g.position.set(px, -0.55, pz - 0.14)
      g.rotation.y = Math.PI
      g.name = 'field-telephone'
      scene.add(g)
      this.phone = g
    }

    // ---- glints
    this.hqHolder.name = 'signal-hq'
    scene.add(this.hqHolder)
    this.glintTex = glintTexture()
    this.state = new SignalState(rnd)
    this.place()
  }

  /** A new game: new placement (rules/signal.ts placeParts). */
  reset(rnd: () => number = Math.random): void {
    this.state = new SignalState(rnd)
    this.place()
  }

  private place(): void {
    for (const s of this.spots) { s.glint.removeFromParent(); s.glint.material.dispose() }
    this.spots = []
    this.officer.visible = false
    for (const g of this.models.values()) g.visible = false
    for (const p of this.state.parts) {
      const y = groundAt(p.x, p.z)
      const at = new THREE.Vector3(p.x, y, p.z)
      let model: THREE.Object3D | null = null
      if (p.place !== 'cellar') {
        model = this.models.get(p.part)!
        model.position.copy(at)
        model.rotation.set(0, (p.x * 7.3) % Math.PI, 0)
        model.visible = true
        ;(p.place === 'hq' ? this.hqHolder : this.scene).add(model)
      }
      if (p.place === 'officer') {
        this.officer.position.set(p.x, y - 0.04, p.z)
        this.officer.visible = true
        model!.position.set(p.x + 0.55, groundAt(p.x + 0.55, p.z + 0.25), p.z + 0.25) // spilled from his map case
        at.copy(model!.position)
      }
      const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glintTex, color: 0xfff0c8, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))
      glint.scale.setScalar(0.35)
      glint.position.copy(at).y += p.place === 'cellar' ? 0.25 : 0.2
      glint.visible = false
      glint.name = 'signal-glint'
      ;(p.place === 'hq' ? this.hqHolder : this.scene).add(glint)
      this.spots.push({ p, model, glint, at })
    }
  }

  /** Where a part lies (for the use prompt). */
  partAt(part: PartId): THREE.Vector3 { return this.spots.find((s) => s.p.part === part)!.at }

  /** ?debug: put the next part still lying about 0.9 m in front of (x, z, yaw). */
  debugBring(x: number, z: number, yaw: number): PartId | null {
    const s = this.spots.find((q) => !q.p.taken)
    if (!s) return null
    const nx = x - Math.sin(yaw) * 0.9, nz = z - Math.cos(yaw) * 0.9
    s.at.set(nx, groundAt(nx, nz), nz)
    s.model = s.model ?? this.models.get(s.p.part)!
    s.model.position.copy(s.at)
    s.model.visible = true
    this.scene.add(s.model, s.glint)
    s.glint.position.copy(s.at).y += 0.2
    s.p.place = s.p.place === 'cellar' ? 'support' : s.p.place // no longer down the cellar (no search needed)
    return s.p.part
  }

  register(interact: Interact, took: (part: PartId) => void, phone: () => string | void, phoneLabel: () => string): void {
    for (const part of Object.keys(SIGNAL.parts) as PartId[]) {
      interact.add({
        id: `signal-${part}`, at: new THREE.Vector3(), radius: SIGNAL.reach, button: 'TAKE',
        enabled: () => { const s = this.spots.find((q) => q.p.part === part); return this.active && !!s && !s.p.taken },
        inReach: (p) => {
          const s = this.spots.find((q) => q.p.part === part)!
          const u = interact.list.find((q) => q.id === `signal-${part}`)!
          u.at.copy(s.at)
          u.hold = s.p.place === 'cellar' ? SIGNAL.searchCellar : 0
          return Math.abs(p.y - s.at.y) < 1.4 && Math.hypot(p.x - s.at.x, p.z - s.at.z) < SIGNAL.reach
        },
        label: () => { const s = this.spots.find((q) => q.p.part === part)!; return s.p.place === 'cellar' ? 'search the cellar' : `take the ${SIGNAL.parts[part].name}` },
        use: () => {
          const s = this.spots.find((q) => q.p.part === part)!
          if (!this.state.take(part)) return ''
          if (s.model) s.model.visible = false
          s.glint.visible = false
          this.audio.play('paper', { at: s.at, volume: 0.6, ref: 3 })
          took(part)
          return ''
        },
      })
    }
    const [px, pz] = SIGNAL.phone
    interact.add({ id: 'signal-phone', at: new THREE.Vector3(px, -0.6, pz - 0.3), radius: 1.4, button: 'PHONE', hold: 0.6, label: phoneLabel, enabled: () => this.active && this.state.phase === 'hunting', use: phone })
  }

  update(dt: number, player: THREE.Vector3, cam: THREE.Camera): void {
    this.time += dt
    // Step 94: static on the wireless while the operator calls, and a last burst when the guns answer
    const ph = this.state.phase
    if (this.active && ph === 'calling' && (this.staticT -= dt) <= 0) {
      this.staticT = RADIO.every + Math.random() * RADIO.spread
      this.audio.play('static', { at: this.phone.position, volume: RADIO.volume, ref: RADIO.ref })
    }
    if (this.active && ph === 'answered' && this.wasPhase === 'calling') this.audio.play('static', { at: this.phone.position, volume: RADIO.answerVolume, ref: RADIO.ref, rate: 0.9 })
    if (ph !== 'calling') this.staticT = 0
    this.wasPhase = ph
    for (const s of this.spots) {
      if (s.p.taken) { s.glint.visible = false; continue }
      const d = Math.hypot(player.x - s.at.x, player.z - s.at.z)
      const near = d < SIGNAL.glint && Math.abs(player.y - s.at.y) < 3
      s.glint.visible = near
      if (near) {
        // a twinkle: now and then it catches the light
        const k = Math.max(0, Math.sin(this.time * 2.3 + s.at.x)) ** 6
        s.glint.material.opacity = 0.25 + 0.75 * k
        s.glint.material.rotation = this.time * 0.6
        s.glint.scale.setScalar(0.18 + 0.3 * k)
      }
    }
    // the officer is out in the fog: drawn only from within 45 m
    const p = this.spots.find((s) => s.p.place === 'officer')
    if (p) this.officer.visible = cam.position.distanceTo(this.officer.position) < 45
    if (p && p.model && !p.p.taken) p.model.visible = this.officer.visible
  }
}

/** A four-pointed glint. */
function glintTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 14)
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r; g.fillRect(0, 0, 64, 64)
  g.fillStyle = 'rgba(255,255,255,0.9)'
  for (const [w, h] of [[2, 30], [30, 2]]) { g.beginPath(); g.ellipse(32, 32, w, h, 0, 0, Math.PI * 2); g.fill() }
  return new THREE.CanvasTexture(c)
}
