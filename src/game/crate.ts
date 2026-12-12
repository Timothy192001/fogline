// The Quartermaster's Crate (plan Step 27). Rules, odds and spots: rules/crate.ts. Here: a battered supply
// crate with a stencilled lid, the guns flicking past above it while it rolls, the one it lands on hanging
// there to be taken, a red flare stuck in the mud beside it so you can find it in the dark, and the slam,
// whistle and gurgle when it sinks to turn up somewhere else.
import * as THREE from 'three'
import { buildGun, GUNS, type GunId } from './guns.ts'
import { bake } from './pickups.ts'
import { groundAt } from './map.ts'
import { CRATE, CrateState } from './rules/crate.ts'
import { afterBuy } from './rules/racks.ts'
import type { RackArmoury } from './racks.ts'
import type { Audio } from '../engine/audio.ts'
import type { Interact } from './interact.ts'

const L = 0.95, H = 0.5, D = 0.56

export class QuartermasterCrate {
  readonly state = new CrateState(Math.random)
  private root = new THREE.Group()
  private body = new THREE.Group()
  private lid = new THREE.Group()
  private guns = new Map<GunId, THREE.Object3D>()
  private glow: THREE.Sprite
  private time = 0
  /** Told when it has moved (for a HUD line). */
  onMoved?: (where: string) => void

  constructor(scene: THREE.Scene, private audio: Audio) {
    const planks = [0x4c3a26, 0x56422b, 0x463422].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.9 }))
    const iron = new THREE.MeshStandardMaterial({ color: 0x2a2622, roughness: 0.7, metalness: 0.5 })
    const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, rz = 0) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
      o.position.set(x, y, z); o.rotation.z = rz
      return o
    }
    // the box: plank sides (a little uneven), iron corner straps, rope handles at the ends
    const shell = new THREE.Group()
    for (let i = 0; i < 3; i++) {
      const y = 0.03 + H / 6 + i * (H / 3)
      for (const s of [-1, 1]) shell.add(box(L, H / 3 - 0.006, 0.025, planks[(i + (s > 0 ? 1 : 0)) % 3], 0, y, s * (D / 2 - 0.0125), (Math.random() - 0.5) * 0.01))
      for (const s of [-1, 1]) shell.add(box(0.025, H / 3 - 0.006, D - 0.05, planks[i % 3], s * (L / 2 - 0.0125), y, 0))
    }
    shell.add(box(L, 0.03, D, planks[2], 0, 0.015, 0))
    shell.add(box(L - 0.06, 0.004, D - 0.06, new THREE.MeshStandardMaterial({ color: 0x15100b, roughness: 1 }), 0, H - 0.02, 0)) // dark inside
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) shell.add(box(0.04, H + 0.03, 0.04, iron, sx * (L / 2 - 0.01), H / 2 + 0.015, sz * (D / 2 - 0.01)))
    for (const sx of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.009, 5, 10, Math.PI), new THREE.MeshStandardMaterial({ color: 0x4a4132, roughness: 1 }))
      h.position.set(sx * (L / 2 + 0.03), H - 0.14, 0); h.rotation.set(0, Math.PI / 2, Math.PI)
      shell.add(h)
    }
    bake(shell, true)
    this.body.add(shell)
    // the lid: planks with the stencil painted across them, hinged at the back edge
    const lidMesh = new THREE.Mesh(new THREE.BoxGeometry(L + 0.03, 0.035, D + 0.02), new THREE.MeshStandardMaterial({ map: stencil(), roughness: 0.9 }))
    lidMesh.position.set(0, 0.0175, -(D + 0.02) / 2)
    lidMesh.castShadow = true
    this.lid.add(lidMesh)
    this.lid.position.set(0, H + 0.03, D / 2 + 0.01) // hinged along the back edge (local +z: against the wall)
    this.body.add(this.lid)
    this.root.add(this.body)
    // the guns it can give, each one mesh, shown one at a time above the open box
    for (const e of CRATE.table) {
      if (this.guns.has(e.gun)) continue
      const g = buildGun(e.gun).root
      g.rotation.y = Math.PI / 2
      const holder = new THREE.Group()
      holder.add(g)
      holder.updateMatrixWorld(true)
      const bb = new THREE.Box3().setFromObject(g)
      g.position.set(-(bb.min.x + bb.max.x) / 2, -(bb.min.y + bb.max.y) / 2, -(bb.min.z + bb.max.z) / 2)
      bake(holder, false)
      holder.visible = false
      holder.position.y = H + 0.4
      this.guns.set(e.gun, holder)
      this.root.add(holder)
    }
    // the flare: a stick in the mud at the crate's end, burning red
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6), new THREE.MeshStandardMaterial({ color: 0x6a1a12, roughness: 0.8, emissive: 0x501008 }))
    stick.position.set(L / 2 + 0.25, 0.12, 0.1); stick.rotation.z = -0.2
    this.root.add(stick)
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0xff4a2a, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }))
    this.glow.position.set(L / 2 + 0.28, 0.32, 0.1)
    this.glow.scale.setScalar(0.9)
    this.root.add(this.glow)
    this.root.name = 'quartermaster-crate'
    scene.add(this.root)
    this.place()
  }

  private place(): void {
    const s = CRATE.spots[this.state.spot]
    this.root.position.set(s.x, groundAt(s.x, s.z), s.z)
    this.root.rotation.y = s.yaw
  }

  get at(): THREE.Vector3 { return this.root.position }

  register(interact: Interact, vm: RackArmoury, spend: (cost: number, why: string) => boolean, open: (area: string) => boolean, carry: () => number = () => 2): void {
    const st = this.state
    interact.add({
      id: 'crate', at: this.root.position, radius: 1.5,
      enabled: () => (st.phase === 'idle' || st.phase === 'offer') && open(CRATE.spots[st.spot].area),
      button: 'BUY',
      label: () => st.phase === 'offer' && st.gun ? `take the ${GUNS[st.gun].name.toLowerCase()}` : "open the Quartermaster's Crate",
      cost: () => st.phase === 'idle' ? CRATE.cost : 0,
      use: () => {
        if (st.phase === 'offer') {
          const g = st.take()
          if (!g) return
          vm.takeGun(g, afterBuy(vm.owned, vm.gun.id, g, carry()))
          this.audio.play('bolt_back', { volume: 0.8, group: 'effects', rate: 0.85 })
          return `${GUNS[g].name} taken`
        }
        if (!st.open((c) => spend(c, 'crate'), vm.owned)) { this.audio.play('buzz', { volume: 0.55 }); return `Not enough Pay: ${CRATE.cost} needed` }
        this.audio.play('drag', { at: this.root.position, volume: 0.8, rate: 1.4, ref: 5 })
      },
    })
  }

  update(dt: number, open: (area: string) => boolean): void {
    this.time += dt
    const st = this.state
    const before = st.showing
    for (const e of st.update(dt, open)) {
      const at = this.root.position
      if (e === 'landed') this.audio.play('thud_wood', { at, volume: 0.7, rate: 1.3, ref: 5 })
      if (e === 'lost') this.audio.play('drag', { at, volume: 0.5, rate: 0.8, ref: 5 })
      if (e === 'slam') {
        this.audio.play('thud_wood', { at, volume: 1, rate: 0.8, ref: 8 })
        this.audio.play('whistle', { volume: 0.55, cap: 'crateMove' })
      }
      if (e === 'moved') { this.place(); this.onMoved?.(CRATE.spots[st.spot].id) }
      if (e === 'up') this.audio.play('drag', { at, volume: 0.6, rate: 0.7, ref: 5, cap: 'crateUp' })
    }
    if (st.phase === 'rolling' && st.showing !== before) this.audio.play('clip', { at: this.root.position, volume: 0.25, rate: 1.5 + Math.random() * 0.3, ref: 4 })
    if (st.phase === 'sinking' && st.t > 0.5 && st.t - dt <= 0.5) this.audio.play('gurgle', { at: this.root.position, volume: 1, rate: 0.45, ref: 8, cap: 'crateSink' })
    // the lid: open while rolling or offering, slammed shut otherwise
    const lidOpen = st.phase === 'rolling' || st.phase === 'offer'
    const target = lidOpen ? 1.95 : 0
    this.lid.rotation.x += (target - this.lid.rotation.x) * Math.min(1, dt * (lidOpen ? 6 : 14))
    // the gun above it: flicking while it rolls, then hanging there turning slowly, sinking back as time runs out
    for (const [id, g] of this.guns) g.visible = (st.phase === 'rolling' || st.phase === 'offer') && id === st.showing
    const shown = this.guns.get(st.showing)
    if (shown) {
      const rise = st.phase === 'rolling' ? Math.min(1, st.t / 0.6) : st.phase === 'offer' ? 1 - Math.max(0, (st.t - (CRATE.take - 2)) / 2) * 0.8 : 0
      shown.position.y = H + 0.05 + rise * 0.4 + Math.sin(this.time * 2) * 0.02
      shown.rotation.y = st.phase === 'offer' ? Math.sin(this.time * 0.7) * 0.5 : 0
    }
    // sinking into the mud (tipping a little), and coming up again at the new spot
    const sink = st.phase === 'sinking' ? Math.min(1, st.t / CRATE.sink) : st.phase === 'rising' ? 1 - Math.min(1, st.t / CRATE.rise) : 0
    this.body.position.y = -sink * (H + 0.15)
    this.body.rotation.z = sink * 0.18
    // the flare flickers (and goes out under the mud with it)
    const fl = 0.8 + Math.sin(this.time * 23) * 0.1 + Math.sin(this.time * 9.1) * 0.1
    this.glow.material.opacity = fl * (1 - sink)
    this.glow.scale.setScalar(1.1 + fl * 0.4)
  }
}

/** The lid's stencil: QM STORES over a broad arrow-free rule and a lot number, in flaking black on the planks. */
function stencil(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = 256; c.height = 160
  const g = c.getContext('2d')!
  g.fillStyle = '#5a452e'; g.fillRect(0, 0, 256, 160)
  for (let y = 0; y < 160; y += 53) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y, 256, 2) } // plank gaps
  g.fillStyle = '#1c1612'
  g.font = 'bold 44px sans-serif'; g.textAlign = 'center'
  g.fillText('Q.M. STORES', 128, 66)
  g.font = 'bold 24px sans-serif'
  g.fillText('LOT  No. 7  —  HANDLE WITH CARE', 128, 112)
  // flaking: knock bits out of the paint
  for (let i = 0; i < 260; i++) { g.fillStyle = '#5a452e'; g.fillRect(Math.random() * 256, Math.random() * 160, 2 + Math.random() * 4, 1 + Math.random() * 3) }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,200,180,0.6)'); r.addColorStop(1, 'rgba(255,120,80,0)')
  g.fillStyle = r; g.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(c)
}
