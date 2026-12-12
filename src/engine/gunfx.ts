// What a shot looks like out in the world, for the third-person soldier's gun: the muzzle flash (a star
// toward the camera and a flame along the barrel, a new shape each shot) and the empty cases thrown out
// of the action, which spin, bounce on the duckboards and mud, and lie where they land for a while.
// (Smoke and the flash's light are combat.ts's.) Characters chat file.
import * as THREE from 'three'
import { flashK } from './accessui.ts'
import { caseGeometry, gunMats, shellGeometry, type GunId } from '../game/guns.ts'
import { flameTexture, flashTexture, KICK, type CaseKind } from '../game/viewmodel.ts'

export const FX = {
  /** How long the flash shows (s) and how long cases lie before they go (s). */
  flashTime: 0.05,
  caseLife: 30,
  /** Most cases in the world at once (the oldest is reused). */
  maxCases: 48,
  /** Bounce: how much speed a case keeps off the ground, up and along. */
  bounce: 0.32,
  slide: 0.45,
  /** Called when a case strikes the ground (Sound chat hook: soundscape.ts plays the clink). */
  land: null as null | ((at: THREE.Vector3, kind: CaseKind, speed: number) => void),
}

interface Brass { o: THREE.Object3D; kind: CaseKind; v: THREE.Vector3; w: THREE.Vector3; age: number; rest: boolean; r: number }

/** Two crossed planes from the origin out along -z (a flame seen from any side). */
function flameGeometry(): THREE.BufferGeometry {
  const a = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0).rotateX(-Math.PI / 2)
  const b = a.clone().rotateZ(Math.PI / 2)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a.getAttribute('position').array, ...b.getAttribute('position').array], 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute([...a.getAttribute('uv').array, ...b.getAttribute('uv').array], 2))
  g.setIndex([...a.getIndex()!.array, ...Array.from(b.getIndex()!.array, (i) => i + 4)])
  return g
}

export class GunFx {
  private star: THREE.Mesh
  private flame: THREE.Mesh
  private flashT = 1
  private brass: Brass[] = []
  private geo = { rifle: caseGeometry(true), pistol: caseGeometry(false), shell: shellGeometry() }
  private v = new THREE.Vector3()

  constructor(private scene: THREE.Scene) {
    const add = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }
    this.star = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: flashTexture(), ...add }))
    this.flame = new THREE.Mesh(flameGeometry(), new THREE.MeshBasicMaterial({ map: flameTexture(), ...add }))
    for (const m of [this.star, this.flame]) { m.visible = false; m.frustumCulled = false; m.renderOrder = 5; scene.add(m) }
  }

  /** Put out the world flash (switching to first person, where the view model draws its own). Cases stay. */
  quench(): void {
    this.flashT = 1
    this.star.visible = this.flame.visible = false
  }

  /** A shot: the flash at `muzzle` (world), the barrel pointing along `dir`. */
  fire(id: GunId, muzzle: THREE.Vector3, dir: THREE.Vector3): void {
    const K = KICK[id]
    this.flashT = 0
    this.star.position.copy(muzzle).addScaledVector(dir, 0.02)
    this.star.scale.setScalar(K.flash * (0.75 + Math.random() * 0.5))
    this.flame.position.copy(muzzle)
    this.flame.quaternion.setFromUnitVectors(this.v.set(0, 0, -1), dir)
    this.flame.rotateZ(Math.random() * Math.PI)
    const l = K.flame * (0.75 + Math.random() * 0.5)
    this.flame.scale.set(l * 0.45, l * 0.45, l)
    this.star.userData.spin = Math.random() * Math.PI * 2
  }

  /** An empty case thrown from `at` (world) with velocity `vel`. */
  eject(kind: CaseKind, at: THREE.Vector3, vel: THREE.Vector3): void {
    let b: Brass
    if (this.brass.length >= FX.maxCases) {
      b = this.brass.shift()!
      if (b.kind !== kind) { this.scene.remove(b.o); b = this.make(kind) }
    } else b = this.make(kind)
    b.o.visible = true
    b.o.position.copy(at)
    b.o.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6)
    b.v.copy(vel)
    b.w.set((Math.random() - 0.5) * 40, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 40)
    b.age = 0
    b.rest = false
    this.brass.push(b)
  }

  private make(kind: CaseKind): Brass {
    const M = gunMats()
    let o: THREE.Object3D
    if (kind === 'shell') o = new THREE.Group().add(new THREE.Mesh(this.geo.shell.hull, M.hull), new THREE.Mesh(this.geo.shell.head, M.brass))
    else o = new THREE.Mesh(this.geo[kind], M.brass)
    o.traverse((m) => { m.castShadow = false })
    this.scene.add(o)
    return { o, kind, v: new THREE.Vector3(), w: new THREE.Vector3(), age: 0, rest: false, r: kind === 'shell' ? 0.011 : 0.006 }
  }

  /** Each frame: fade the flash (turned to face `cam`), fly and settle the cases on `floor(x, z, y)`. */
  update(dt: number, cam: THREE.Camera, floor: (x: number, z: number, y: number) => number): void {
    this.flashT += dt
    const on = this.flashT < FX.flashTime
    this.star.visible = this.flame.visible = on
    if (on) {
      const k = (1 - this.flashT / FX.flashTime) * flashK('muzzle') // Step 92: Reduce flashing
      ;(this.star.material as THREE.MeshBasicMaterial).opacity = k
      ;(this.flame.material as THREE.MeshBasicMaterial).opacity = k
      this.star.quaternion.copy(cam.quaternion)
      this.star.rotateZ(this.star.userData.spin ?? 0)
    }
    for (let i = this.brass.length - 1; i >= 0; i--) {
      const b = this.brass[i]
      b.age += dt
      if (b.age > FX.caseLife) { b.o.visible = false; this.scene.remove(b.o); this.brass.splice(i, 1); continue }
      if (b.rest) continue
      b.v.y -= 9.8 * dt
      const p = b.o.position
      p.addScaledVector(b.v, dt)
      b.o.rotation.x += b.w.x * dt; b.o.rotation.y += b.w.y * dt; b.o.rotation.z += b.w.z * dt
      const g = floor(p.x, p.z, p.y + 0.3)
      if (p.y < g + b.r && b.v.y < 0) {
        p.y = g + b.r
        if (b.v.y < -0.6) FX.land?.(p, b.kind, -b.v.y)
        b.v.y = -b.v.y * FX.bounce
        b.v.x *= FX.slide; b.v.z *= FX.slide
        b.w.multiplyScalar(0.5)
        if (Math.abs(b.v.y) < 0.35) {
          // come to rest lying on its side, pointing any way
          b.rest = true
          b.o.rotation.set(Math.PI / 2, Math.random() * Math.PI * 2, 0, 'YXZ')
        }
      }
    }
  }
}
