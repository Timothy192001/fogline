// The field generator (plan Step 28). Rules: rules/power.ts. A petrol generator on a timber skid in the support
// line: engine block with a finned head, a fuel tank, an exhaust pipe up the wall and a flywheel that spins once
// it runs. Hold use to crank it; it coughs, catches, and the electric lamps strung along the trenches come on
// one after another outward from it. Lamps are cheap: two instanced meshes (tin shades, bulbs that are dark
// or glowing) and one line for the cable; real light comes only from the nearest lamps (fires.ts's lantern
// lights, which the lamps join once lit).
import * as THREE from 'three'
import { bake } from './pickups.ts'
import { NET } from './rules/trenchnet.ts'
import { POWER, PowerState, lampSpots } from './rules/power.ts'
import type { MapBuild } from './map.ts'
import type { Audio } from '../engine/audio.ts'
import type { Interact } from './interact.ts'

export class Generator {
  readonly power = new PowerState()
  private root = new THREE.Group()
  private body: THREE.Object3D
  private flywheel: THREE.Mesh
  private bulbs: THREE.InstancedMesh
  private lamps: [number, number, number][]
  private litLamp: boolean[]
  private loop: { stop(): void } | null = null
  private coughed = 0
  private time = 0
  /** Called with each lamp's position as it comes on (fires.ts lights the nearest). */
  onLamp?: (p: THREE.Vector3) => void

  constructor(scene: THREE.Scene, map: MapBuild, private audio: Audio) {
    const [gx, gz] = NET.slots.generator
    this.root.position.set(gx, NET.floor, gz)
    const M = (c: number, r = 0.7, m = 0.4) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m })
    const wood = M(0x4a3a28, 0.9, 0), iron = M(0x2c2c2a), green = M(0x2f3a2c, 0.6, 0.35), brass = M(0x7a6030, 0.4, 0.8)
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, to: THREE.Object3D = shell) => {
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); to.add(o); return o
    }
    const shell = new THREE.Group()
    // the skid: two runners and cross boards
    for (const z of [-0.2, 0.2]) add(new THREE.BoxGeometry(1.25, 0.1, 0.09), wood, 0, 0.05, z)
    for (const x of [-0.5, -0.1, 0.3]) add(new THREE.BoxGeometry(0.12, 0.03, 0.56), wood, x, 0.115, 0)
    // engine: crankcase, cylinder with fins, the head, the magneto
    add(new THREE.BoxGeometry(0.42, 0.3, 0.34), green, -0.15, 0.28, 0)
    add(new THREE.CylinderGeometry(0.11, 0.11, 0.3, 12), iron, -0.15, 0.57, 0)
    for (let i = 0; i < 6; i++) add(new THREE.CylinderGeometry(0.16, 0.16, 0.012, 14), iron, -0.15, 0.46 + i * 0.04, 0)
    add(new THREE.BoxGeometry(0.2, 0.07, 0.2), iron, -0.15, 0.75, 0)
    add(new THREE.BoxGeometry(0.1, 0.1, 0.12), M(0x1a1a1a), 0.1, 0.32, -0.16)
    // the dynamo beside it, with a brass name plate
    add(new THREE.CylinderGeometry(0.13, 0.13, 0.36, 14), green, 0.32, 0.3, 0, 0, 0, Math.PI / 2)
    add(new THREE.BoxGeometry(0.12, 0.05, 0.004), brass, 0.32, 0.3, 0.132)
    // fuel tank up on a frame, with a pipe down to the engine
    add(new THREE.CylinderGeometry(0.11, 0.11, 0.5, 12), M(0x5a2c22, 0.6, 0.3), 0.05, 0.86, 0.05, 0, 0, Math.PI / 2)
    for (const x of [-0.15, 0.25]) add(new THREE.BoxGeometry(0.03, 0.75, 0.03), iron, x, 0.48, 0.17)
    add(new THREE.CylinderGeometry(0.008, 0.008, 0.3, 5), brass, -0.08, 0.7, 0.05, 0, 0, 0.6)
    // exhaust: out of the head and up the trench wall to above the parapet
    add(new THREE.CylinderGeometry(0.025, 0.025, 0.25, 8), iron, -0.15, 0.85, -0.12, 0.9, 0, 0)
    add(new THREE.CylinderGeometry(0.025, 0.025, 1.4, 8), iron, -0.15, 1.6, -0.22)
    bake(shell, true)
    this.body = shell
    this.root.add(shell)
    // the flywheel spins on its own
    this.flywheel = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.05, 16).rotateX(Math.PI / 2), M(0x252524))
    this.flywheel.position.set(-0.15, 0.3, 0.22)
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.055), M(0x3a3a38))
    this.flywheel.add(spoke)
    this.root.add(this.flywheel)
    this.root.name = 'generator'
    scene.add(this.root)
    // in the way: you walk round it
    map.walk.boxes.push({ minX: gx - 0.65, maxX: gx + 0.65, minZ: gz - 0.3, maxZ: gz + 0.3, top: NET.floor + 0.95 })

    // the lamps: a tin shade and a bulb each, strung on a sagging cable
    this.lamps = lampSpots()
    this.litLamp = this.lamps.map(() => false)
    const shade = new THREE.InstancedMesh(new THREE.ConeGeometry(0.11, 0.09, 10, 1, true), new THREE.MeshStandardMaterial({ color: 0x2e302a, roughness: 0.6, metalness: 0.5, side: THREE.DoubleSide }), this.lamps.length)
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), this.lamps.length)
    const m = new THREE.Matrix4()
    const cable: number[] = []
    this.lamps.forEach(([x, y, z], i) => {
      m.makeTranslation(x, y + 0.05, z - (z < 2 ? 0.08 : -0.08)); shade.setMatrixAt(i, m)
      m.makeTranslation(x, y, z - (z < 2 ? 0.08 : -0.08)); this.bulbs.setMatrixAt(i, m)
      this.bulbs.setColorAt(i, new THREE.Color(0x1a1812))
      const nx = this.lamps[i + 1]
      if (nx && Math.abs(nx[2] - z) < 1) {
        // the cable between this lamp and the next, sagging in four pieces
        for (let k = 0; k < 4; k++) {
          const a = k / 4, b = (k + 1) / 4
          const sag = (u: number) => Math.sin(u * Math.PI) * 0.18
          cable.push(x + (nx[0] - x) * a, y + 0.1 - sag(a), z, x + (nx[0] - x) * b, y + 0.1 - sag(b), z)
        }
      }
    })
    shade.name = 'lamp-shades'; this.bulbs.name = 'lamp-bulbs'
    const cg = new THREE.BufferGeometry()
    cg.setAttribute('position', new THREE.Float32BufferAttribute(cable, 3))
    const wire = new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0x111111 }))
    wire.name = 'lamp-cable'
    scene.add(shade, this.bulbs, wire)
  }

  get at(): THREE.Vector3 { return this.root.position }

  register(interact: Interact): void {
    interact.add({
      id: 'generator', at: this.root.position.clone().setY(NET.floor + 0.6), radius: 1.5, button: 'START', hold: POWER.hold,
      enabled: () => !this.power.on,
      label: () => 'crank the generator',
      use: () => {
        this.power.start()
        this.coughed = 0
        return 'The generator coughs into life'
      },
    })
  }

  update(dt: number): void {
    this.time += dt
    const p = this.power
    p.update(dt)
    if (!p.on) return
    const at = this.root.position
    // two coughs, then it catches and runs
    if (this.coughed === 0) { this.audio.play('engine_cough', { at, volume: 0.9, ref: 6 }); this.coughed = 1 }
    if (this.coughed === 1 && p.t > POWER.catchT * 0.55) { this.audio.play('engine_cough', { at, volume: 1, ref: 6, rate: 1.1 }); this.coughed = 2 }
    if (this.coughed === 2 && p.t > POWER.catchT) { this.loop = this.audio.play('engine', { at, volume: 0.8, ref: 6, loop: true }); this.coughed = 3 }
    const running = p.t > POWER.catchT
    this.flywheel.rotation.z -= dt * (running ? 24 : 6 * Math.min(1, p.t))
    this.body.position.y = running ? Math.sin(this.time * 81) * 0.0025 : 0 // shaking on its skid
    // lamps come on outward from the generator, each with a flicker
    const [gx, gz] = NET.slots.generator
    let changed = false
    this.lamps.forEach(([x, y, z], i) => {
      if (this.litLamp[i] || !p.lampOn(gx, gz, x, z)) return
      this.litLamp[i] = true
      this.bulbs.setColorAt(i, new THREE.Color(0xffd890))
      this.onLamp?.(new THREE.Vector3(x, y - 0.05, z - (z < 2 ? 0.15 : -0.15)))
      changed = true
    })
    if (changed && this.bulbs.instanceColor) this.bulbs.instanceColor.needsUpdate = true
  }

  /** The engine's loop goes when the game ends. */
  stop(): void { this.loop?.stop(); this.loop = null }
}
