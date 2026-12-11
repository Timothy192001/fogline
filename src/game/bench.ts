// The Armourer's Bench (plan Step 30). Rules and each gun's upgrade: rules/armourer.ts. A heavy workbench
// against the HQ dugout's west wall: a vice, files and a hammer laid out, a treadle grinding wheel at its end,
// and a hooded lamp that comes on with the power. Hand over the gun in your hands; it lies on the bench while
// the wheel spins and sparks fly; then take it back (darkened, its sights glowing) before it's gone.
import * as THREE from 'three'
import { bake } from './pickups.ts'
import { buildGun, GUNS, type GunId } from './guns.ts'
import { DUGOUT, dugoutFloor } from './rules/dugout.ts'
import { ARMOURER, BenchState, upgrade } from './rules/armourer.ts'
import { afterBuy } from './rules/racks.ts'
import type { MapBuild } from './map.ts'
import type { Audio } from '../engine/audio.ts'
import type { Interact } from './interact.ts'

/** What the bench needs of the gun viewmodel. */
export interface BenchArmoury {
  readonly owned: readonly GunId[]
  readonly gun: { id: GunId }
  isUpgraded(id: GunId): boolean
  handOver(id: GunId): void
  receive(id: GunId, def: ReturnType<typeof upgrade>, order: GunId[]): void
}

const N_SPARK = 40

export class ArmourersBench {
  readonly state = new BenchState()
  private root = new THREE.Group()
  private wheel: THREE.Mesh
  private lamp: THREE.MeshBasicMaterial
  private onBench = new Map<GunId, THREE.Object3D>()
  private sparks: THREE.Points
  private sp: { p: THREE.Vector3; v: THREE.Vector3; t: number }[] = []
  private nextScrape = 0
  private lit = false

  constructor(scene: THREE.Scene, map: MapBuild, private audio: Audio) {
    const x = DUGOUT.room.x0 + 0.36, z = ARMOURER.at.z + 0.05
    const y = dugoutFloor(x, z) ?? DUGOUT.stair.bottom
    this.root.position.set(x, y, z)
    const M = (c: number, r = 0.85, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m })
    const wood = M(0x4e3a26), top = M(0x3a2c1e), iron = M(0x2c2a28, 0.6, 0.5), steel = M(0x6a6c6e, 0.4, 0.7)
    const shell = new THREE.Group()
    const add = (g: THREE.BufferGeometry, m: THREE.Material, px: number, py: number, pz: number, rx = 0, ry = 0, rz = 0) => {
      const o = new THREE.Mesh(g, m); o.position.set(px, py, pz); o.rotation.set(rx, ry, rz); shell.add(o); return o
    }
    // the bench: a thick top on four legs, a shelf below with a box of offcuts
    add(new THREE.BoxGeometry(0.62, 0.07, 1.3), top, 0, 0.86, 0)
    for (const [lx, lz] of [[-0.25, -0.58], [0.25, -0.58], [-0.25, 0.58], [0.25, 0.58]]) add(new THREE.BoxGeometry(0.08, 0.83, 0.08), wood, lx, 0.415, lz)
    add(new THREE.BoxGeometry(0.56, 0.03, 1.2), wood, 0, 0.22, 0)
    add(new THREE.BoxGeometry(0.3, 0.16, 0.4), M(0x5a4430), 0, 0.31, 0.3)
    // the vice at the near corner, tools laid out, a tin of oil
    add(new THREE.BoxGeometry(0.12, 0.1, 0.16), iron, 0.25, 0.95, -0.5)
    add(new THREE.BoxGeometry(0.12, 0.08, 0.03), iron, 0.25, 0.95, -0.4)
    add(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 5), steel, 0.33, 0.95, -0.45, 0, 0, Math.PI / 2)
    for (let i = 0; i < 3; i++) add(new THREE.BoxGeometry(0.02, 0.008, 0.2), steel, -0.15 + i * 0.04, 0.9, -0.35, 0, 0.1 * i, 0)
    add(new THREE.BoxGeometry(0.035, 0.035, 0.1), iron, -0.18, 0.91, 0.38)
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.25, 6), wood, -0.18, 0.91, 0.5, Math.PI / 2)
    add(new THREE.CylinderGeometry(0.04, 0.04, 0.09, 10), M(0x3a4a3a, 0.5, 0.5), 0.2, 0.94, 0.45)
    // the grinding wheel's stand at the far end
    add(new THREE.BoxGeometry(0.06, 0.3, 0.06), iron, 0.05, 1.04, 0.56)
    // the lamp: a hooded shade on an arm from the wall
    add(new THREE.ConeGeometry(0.1, 0.1, 12, 1, true), iron, 0.12, 1.7, 0)
    add(new THREE.BoxGeometry(0.4, 0.02, 0.02), iron, -0.05, 1.76, 0)
    bake(shell, true)
    this.root.add(shell)
    this.wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.04, 16).rotateX(Math.PI / 2), M(0x8a8478, 0.95))
    this.wheel.position.set(0.05, 1.2, 0.56)
    this.wheel.rotation.y = Math.PI / 2
    this.root.add(this.wheel)
    this.lamp = new THREE.MeshBasicMaterial({ color: 0x1a1812 })
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), this.lamp)
    bulb.position.set(0.12, 1.66, 0)
    this.root.add(bulb)
    // sparks off the wheel
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N_SPARK * 3), 3))
    this.sparks = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffb050, size: 0.025, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false }))
    this.sparks.visible = false
    this.sparks.frustumCulled = false
    this.root.add(this.sparks)
    for (let i = 0; i < N_SPARK; i++) this.sp.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), t: 99 })
    this.root.name = 'armourers-bench'
    scene.add(this.root)
    map.walk.boxes.push({ minX: x - 0.32, maxX: x + 0.32, minZ: z - 0.66, maxZ: z + 0.66, top: y + 0.9 })
  }

  private benchGun(id: GunId): THREE.Object3D {
    let o = this.onBench.get(id)
    if (!o) {
      const g = buildGun(id).root
      g.rotation.set(0, 0, Math.PI / 2) // lying on its side along the bench
      const h = new THREE.Group()
      h.add(g)
      bake(h, false)
      h.position.set(0.02, 0.92, 0)
      this.root.add(h)
      this.onBench.set(id, h)
      o = h
    }
    return o
  }

  register(interact: Interact, vm: BenchArmoury, spend: (cost: number, why: string) => boolean, powered: () => boolean, open: (area: string) => boolean, carry: () => number): void {
    const st = this.state
    interact.add({
      id: 'bench', at: this.root.position.clone().setY(this.root.position.y + 0.9), radius: 1.5, button: 'UPGRADE',
      enabled: () => open('hq') && st.phase !== 'working',
      label: () => {
        if (st.phase === 'ready' && st.gun) return `take the ${ARMOURER.lines[st.gun].name}`
        if (!powered()) return "Armourer's Bench: no power"
        const g = vm.gun.id
        return vm.isUpgraded(g) ? `your ${ARMOURER.lines[g].name} is as good as it gets` : `upgrade the ${GUNS[g].name.toLowerCase()}`
      },
      cost: () => st.phase === 'idle' && powered() && !vm.isUpgraded(vm.gun.id) ? ARMOURER.cost : 0,
      use: () => {
        if (st.phase === 'ready') {
          const g = st.take()
          if (!g) return
          vm.receive(g, upgrade(GUNS[g]), afterBuy(vm.owned, vm.gun.id, g, carry()))
          this.audio.play('bolt_back', { volume: 0.9, group: 'effects', rate: 0.75 })
          return `${ARMOURER.lines[g].name}: twice the bite`
        }
        const g = vm.gun.id
        const r = st.put(g, vm.isUpgraded(g), (c) => spend(c, 'armourer'), powered(), vm.owned.length)
        if (r === 'nopower') return 'No power: start the generator'
        if (r === 'done') return 'Already upgraded'
        if (r === 'alone') return "The armourer won't leave you unarmed: carry another gun first"
        if (r === 'poor') { this.audio.play('buzz', { volume: 0.55 }); return `Not enough Pay: ${ARMOURER.cost} needed` }
        if (r !== 'working') return
        vm.handOver(g)
        this.audio.play('clip', { at: this.root.position, volume: 0.8, rate: 0.8 })
        return `The armourer sets to work on your ${GUNS[g].name.toLowerCase()}`
      },
    })
  }

  /** `onExpired(id)`: the upgraded gun was never taken back. */
  update(dt: number, powered: boolean, onExpired: (id: GunId) => void): void {
    if (powered !== this.lit) { this.lit = powered; this.lamp.color.set(powered ? 0xffd890 : 0x1a1812) }
    const st = this.state
    const ev = st.update(dt)
    if (ev === 'ready') this.audio.play('thud_wood', { at: this.root.position, volume: 0.8, rate: 1.2, ref: 5 })
    if (ev === 'expired') onExpired(this.lastGun!)
    if (st.gun) this.lastGun = st.gun
    for (const [id, o] of this.onBench) o.visible = st.gun === id
    if (st.gun && !this.onBench.has(st.gun)) this.benchGun(st.gun).visible = true
    // working: the wheel spins and throws sparks, the file scrapes
    const working = st.phase === 'working'
    this.wheel.rotation.z -= dt * (working ? 30 : 0)
    if (working) {
      this.nextScrape -= dt
      if (this.nextScrape <= 0) { this.audio.play('grind', { at: this.root.position, volume: 0.6, rate: 0.9 + Math.random() * 0.2, ref: 5 }); this.nextScrape = 0.45 + Math.random() * 0.3 }
    }
    let any = false
    const pos = this.sparks.geometry.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < N_SPARK; i++) {
      const s = this.sp[i]
      if (working && s.t > 0.5 && Math.random() < dt * 30) {
        s.t = 0
        s.p.set(0.05, 1.12, 0.47)
        s.v.set(0.6 + Math.random() * 1.2, 0.4 + Math.random() * 1.2, -0.6 - Math.random() * 1.4)
      }
      s.t += dt
      if (s.t < 0.5) { s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt); any = true } else s.p.set(0, -50, 0)
      pos.setXYZ(i, s.p.x, s.p.y, s.p.z)
    }
    pos.needsUpdate = true
    this.sparks.visible = any
  }
  private lastGun: GunId | null = null
  /** The bench's group (drawn only with the dugout room: areas.ts). */
  get group(): THREE.Object3D { return this.root }
}
