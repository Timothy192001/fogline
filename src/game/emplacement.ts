// Mounted machine guns (checklist 4.2.3): heavy water-cooled guns on tripods, sat on the parapet at fixed
// spots along the fire step. Walk up to one and press E (phone: the MG button, controller: LB) to man it.
// The view goes behind the sights; you swing it left/right and up/down within its arc. It never needs
// reloading (a long belt), but it heats up: fire in bursts or it overheats and stops until it cools.
// The gun and tripod are built from simple shapes here: a generic period design, no real product copied.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { T } from './map.ts'
import type { GunDef } from './guns.ts'

const DEG = Math.PI / 180

/** Easy numbers to change. */
export const MG_TUNE = {
  /** Where the guns stand along the trench (x, metres). Between the riflemen (they stand every 4.4 m). */
  spots: [-8.8, 8.8],
  /** How far it swings left/right of straight ahead, and up / down (degrees). */
  traverse: 50, up: 9, down: 14,
  /** Heat per round, cooling per second once you stop, and the heat it must cool to after overheating. */
  heatPerShot: 0.0115, cool: 0.2, coolDelay: 0.3, resume: 0.35,
  /** How close (m) you must be to man it. */
  reach: 1.3,
}

/** The gun's numbers for the shooting code (combat.ts). Very accurate on its tripod; hits hard. */
export const HMG: GunDef = {
  id: 'mg', name: 'Heavy machine gun', mag: 250, spare: 0, interval: 0.1, auto: true,
  damage: { head: 999, torso: 95, limb: 70 }, hipSpread: 0.45, adsSpread: 0.45, kick: 0, adsFov: 38,
  reload: 0, sound: '', range: 240, // its sound comes from soundscape.hmg() (game.ts)
  hold: 'two', feed: 'pan', ammo: 'drum', price: 0, crate: 0, falloff: { start: 240, end: 240, min: 1 }, pen: 3, mobility: 1, noise: [150, 1],
  moveSpread: 0, fx: { volume: 1, shake: 0.05, flash: 45, smoke: 0.45, goreRange: Infinity },
}

/** Massive Swarm's heavy gun (a big-bore machine gun behind a steel shield): slower, but each round goes through
 *  a file of them and takes anything apart. */
export const HEAVY_GUN: GunDef = {
  ...HMG, name: 'Heavy gun', interval: 0.13, damage: { head: 999, torso: 400, limb: 300 }, pen: 8,
  hipSpread: 0.35, adsSpread: 0.35, adsFov: 34, noise: [200, 1], fx: { ...HMG.fx, shake: 0.09, flash: 70, smoke: 0.75 },
}

/** Where a gun stands off the fire trench (Massive Swarm's reserve lines): the line's front face (z), the ground the
 *  gunner stands on (y), and whether it's a heavy gun. */
export interface GunPlace { z: number; y: number; heavy?: boolean }

let mats: { steel: THREE.MeshStandardMaterial; jacket: THREE.MeshStandardMaterial; box: THREE.MeshStandardMaterial; wood: THREE.MeshStandardMaterial; flash: THREE.MeshBasicMaterial } | null = null
function materials() {
  if (mats) return mats
  mats = {
    steel: new THREE.MeshStandardMaterial({ color: 0x2a2c2a, metalness: 0.6, roughness: 0.48 }),
    jacket: new THREE.MeshStandardMaterial({ color: 0x333530, metalness: 0.5, roughness: 0.58 }),
    box: new THREE.MeshStandardMaterial({ color: 0x4a4934, metalness: 0.2, roughness: 0.8 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.9 }),
    flash: new THREE.MeshBasicMaterial({ color: 0xffc070, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
  }
  return mats
}

/** A cylinder along -z (from z0 to z1), optionally with lengthwise ribs. */
function tube(r: number, z0: number, z1: number, seg = 16, ribs = 0, ribDepth = 0): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, Math.abs(z1 - z0), seg, 1, false)
  if (ribs) {
    const p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i), rr = Math.hypot(x, z)
      if (rr < r * 0.5) continue
      const a = Math.atan2(z, x), k = 1 + (Math.cos(a * ribs) * ribDepth) / r
      p.setX(i, x * k); p.setZ(i, z * k)
    }
    g.computeVertexNormals()
  }
  g.rotateX(Math.PI / 2)
  g.translate(0, 0, (z0 + z1) / 2)
  return g
}

function box(w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry {
  return new THREE.BoxGeometry(w, h, d).translate(x, y, z)
}

/** A strut from a to b (tripod legs), as geometry already in place. */
function strut(a: THREE.Vector3, b: THREE.Vector3, r: number): THREE.BufferGeometry {
  const len = a.distanceTo(b)
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())
  const mid = a.clone().add(b).multiplyScalar(0.5)
  return new THREE.CylinderGeometry(r, r * 0.8, len, 8).applyMatrix4(new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1)))
}

export class MountedGun {
  readonly root = new THREE.Group()
  /** Turns left/right; inside it `elev` tips up/down. */
  private swing = new THREE.Group()
  private elev = new THREE.Group()
  private flash: THREE.Mesh
  private flashT = 0
  readonly pivot: THREE.Vector3
  /** Where the gunner stands (on the fire step behind it). */
  readonly seat: THREE.Vector3
  /** Swing (rad, + = left) and elevation (rad, + = up) relative to straight out over no-man's-land. */
  yaw = 0
  pitch = 0
  heat = 0
  overheated = false
  private sinceShot = 9
  private fireT = 0
  /** Shake of the view while firing (decays). */
  shake = 0

  /** Its numbers for the shooting code: HMG, or HEAVY_GUN. */
  readonly def: GunDef
  readonly heavy: boolean

  constructor(scene: THREE.Scene, x: number, at?: GunPlace) {
    const m = materials()
    const front = at ? at.z : T.front, stand = at ? at.y : T.step
    this.heavy = !!at?.heavy
    this.def = this.heavy ? HEAVY_GUN : HMG
    this.pivot = new THREE.Vector3(x, stand + (T.parapet - T.step) + 0.17, front - 0.2)
    this.seat = new THREE.Vector3(x, stand, front + 0.36)
    this.root.position.copy(this.pivot)
    scene.add(this.root)
    this.root.add(this.swing)
    this.swing.add(this.elev)

    // ---- the gun (barrel along -z, the pivot under the front of the body)
    const parts: [THREE.BufferGeometry, THREE.Material][] = [
      [tube(0.058, -0.06, -0.64, 24, 12, 0.004), m.jacket], // ribbed water jacket round the barrel
      [tube(0.064, -0.05, -0.1, 20), m.steel], // jacket end caps
      [tube(0.064, -0.6, -0.66, 20), m.steel],
      [tube(0.024, -0.66, -0.8, 12), m.steel], // muzzle booster
      [tube(0.034, -0.74, -0.8, 12), m.steel],
      [box(0.11, 0.13, 0.34, 0, 0, 0.12), m.steel], // body
      [box(0.115, 0.02, 0.3, 0, 0.072, 0.12), m.steel], // top cover
      [box(0.012, 0.05, 0.012, 0, 0.1, 0.2), m.steel], // rear sight
      [box(0.03, 0.006, 0.012, 0, 0.125, 0.2), m.steel],
      [box(0.008, 0.045, 0.008, 0, 0.08, -0.6), m.steel], // front sight post
      [box(0.012, 0.09, 0.012, -0.055, -0.005, 0.32), m.wood], // spade grips
      [box(0.012, 0.09, 0.012, 0.055, -0.005, 0.32), m.wood],
      [box(0.13, 0.014, 0.016, 0, 0.04, 0.32), m.steel],
      [box(0.13, 0.014, 0.016, 0, -0.05, 0.32), m.steel],
      [box(0.012, 0.012, 0.05, -0.055, 0.04, 0.3), m.steel],
      [box(0.012, 0.012, 0.05, 0.055, 0.04, 0.3), m.steel],
      [tube(0.012, -0.12, -0.2, 8), m.steel], // steam pipe stub under the jacket
      [tube(0.03, 0.0, 0.2, 14), m.steel], // spring housing on the left side of the body
      [box(0.02, 0.025, 0.07, 0.07, 0.01, 0.05), m.steel], // cocking handle on the right
      [box(0.09, 0.05, 0.02, 0, 0.0, 0.295), m.steel], // back plate
    ]
    // the spring housing sits on the left flank (tube() builds along the middle)
    parts[parts.length - 3][0].translate(-0.07, -0.02, 0)
    // one mesh per material (3 draws for the whole gun, not 20)
    for (const mat of [m.steel, m.jacket, m.wood]) {
      const gs = parts.filter(([, pm]) => pm === mat).map(([g]) => g)
      if (!gs.length) continue
      const mesh = new THREE.Mesh(mergeGeometries(gs), mat)
      mesh.castShadow = true
      this.elev.add(mesh)
    }
    // ammunition box hanging on the right with a cloth belt running into the gun
    // (box + belt as one mesh)
    const beltG = new THREE.BoxGeometry(0.09, 0.006, 0.045).rotateZ(-0.5).translate(0.1, -0.04, 0.1)
    this.swing.add(new THREE.Mesh(mergeGeometries([box(0.08, 0.13, 0.22, 0.15, -0.13, 0.1), beltG]), m.box))
    // muzzle flash: two crossed quads, hidden between shots
    const fg = new THREE.PlaneGeometry(0.22, 0.5).rotateX(Math.PI / 2)
    this.flash = new THREE.Mesh(mergeGeometries([fg, fg.clone().rotateZ(Math.PI / 2)]), m.flash)
    this.flash.position.set(0, 0, -1.04)
    this.flash.visible = false
    this.elev.add(this.flash)

    // ---- tripod: head under the body, two legs back to the sandbags, one forward
    this.swing.add(new THREE.Mesh(tube(0.035, 0.02, -0.06, 12).translate(0, -0.085, 0), m.steel))
    const top = new THREE.Vector3(0, -0.09, 0)
    const legs = [new THREE.Vector3(0, -0.2, -0.5), new THREE.Vector3(-0.32, -0.2, 0.22), new THREE.Vector3(0.32, -0.2, 0.22)].map((foot) => strut(top, foot, 0.016))
    const legMesh = new THREE.Mesh(mergeGeometries(legs), m.steel)
    legMesh.castShadow = true
    this.root.add(legMesh)
    // a spare ammunition crate on the fire step beside the gunner
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.22, 0.26), m.wood)
    crate.position.set(x + 0.62, stand + 0.11, front + 0.2)
    crate.rotation.y = 0.2
    crate.receiveShadow = true
    crate.position.sub(this.pivot) // under the gun (root sits at the pivot), so it hides with it (Step 80)
    this.root.add(crate)
    if (this.heavy) {
      // a bigger gun: the whole thing a third larger, a fat barrel and a steel shield in front of the gunner
      this.swing.scale.setScalar(1.3)
      this.elev.add(new THREE.Mesh(tube(0.045, -0.64, -1.05, 14), m.steel))
      // the shield: a low plate under the barrel and a wing either side, a gap in the middle to aim through
      const shield = new THREE.Mesh(mergeGeometries([box(0.7, 0.2, 0.02, 0, -0.1, -0.2), box(0.09, 0.2, 0.02, -0.305, 0.1, -0.2), box(0.09, 0.2, 0.02, 0.305, 0.1, -0.2)]), m.jacket)
      shield.castShadow = true
      this.swing.add(shield)
    }
    this.aimAt(0, 0)
  }

  /** Point the gun (clamped to its arc). */
  aimAt(yaw: number, pitch: number): void {
    this.yaw = THREE.MathUtils.clamp(yaw, -MG_TUNE.traverse * DEG, MG_TUNE.traverse * DEG)
    this.pitch = THREE.MathUtils.clamp(pitch, -MG_TUNE.down * DEG, MG_TUNE.up * DEG)
    this.swing.rotation.y = this.yaw
    this.elev.rotation.x = this.pitch
  }

  /** World position of the muzzle. */
  muzzle(out: THREE.Vector3): THREE.Vector3 {
    this.elev.updateWorldMatrix(true, false)
    return this.elev.localToWorld(out.set(0, 0, -0.82))
  }

  /** World position on top of the water jacket (steam rises from here when the gun is hot). */
  jacket(out: THREE.Vector3): THREE.Vector3 {
    this.elev.updateWorldMatrix(true, false)
    return this.elev.localToWorld(out.set(0, 0.06, -0.3 - Math.random() * 0.3))
  }

  /** Put the camera behind the sights. `zoom` 0..1 (aiming tightens the view). */
  placeCamera(cam: THREE.PerspectiveCamera, fov: number): void {
    const s = this.shake * this.shake
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'))
    cam.position.set(0, 0.235, 0.8).applyQuaternion(q).add(this.pivot)
    cam.position.x += (Math.random() - 0.5) * 0.012 * s
    cam.position.y += (Math.random() - 0.5) * 0.012 * s
    cam.rotation.order = 'YXZ'
    cam.rotation.set(this.pitch - 0.05 + (Math.random() - 0.5) * 0.004 * s, this.yaw + (Math.random() - 0.5) * 0.004 * s, 0)
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov += (fov - cam.fov) * 0.25; cam.updateProjectionMatrix() }
  }

  /**
   * Hold the trigger: returns how many rounds to fire this frame (0 when it's too hot).
   * Call every frame while manned, with the trigger state.
   */
  update(dt: number, trigger: boolean): number {
    this.fireT -= dt
    this.sinceShot += dt
    this.shake = Math.max(0, this.shake - dt * 3)
    this.flashT -= dt
    this.flash.visible = this.flashT > 0
    let rounds = 0
    if (trigger && !this.overheated) {
      while (this.fireT <= 0) {
        this.fireT += this.def.interval
        rounds++
        this.heat += MG_TUNE.heatPerShot
        if (this.heat >= 1) { this.heat = 1; this.overheated = true; break }
      }
      if (rounds) {
        this.sinceShot = 0
        this.shake = Math.min(1, this.shake + 0.35)
        this.flashT = 0.035
        this.flash.rotation.z = Math.random() * Math.PI
        this.flash.scale.setScalar(0.8 + Math.random() * 0.5)
      }
    } else {
      this.fireT = Math.max(this.fireT, 0)
    }
    if (this.sinceShot > MG_TUNE.coolDelay) this.heat = Math.max(0, this.heat - MG_TUNE.cool * dt)
    if (this.overheated && this.heat <= MG_TUNE.resume) this.overheated = false
    return rounds
  }

  /** Small jump of the barrel per round (the view climbs a little while you hold the trigger). */
  recoil(): void {
    this.aimAt(this.yaw + (Math.random() - 0.5) * 0.004, this.pitch + 0.0025 + Math.random() * 0.002)
  }
}

export class Emplacements {
  readonly guns: MountedGun[]
  /** The gun the player is on, if any. */
  manned: MountedGun | null = null

  constructor(scene: THREE.Scene) {
    this.guns = MG_TUNE.spots.map((x) => new MountedGun(scene, x))
  }

  /** The gun within reach of a standing position on the fire step, if any. */
  near(pos: THREE.Vector3): MountedGun | null {
    for (const g of this.guns) {
      if (!g.root.visible) continue // Step 80: the third gun, until it's placed
      if (Math.abs(pos.x - g.seat.x) < MG_TUNE.reach && Math.abs(pos.z - g.seat.z) < 0.7 && Math.abs(pos.y - g.seat.y) < 0.5) return g
    }
    return null
  }

  /** Let every unmanned gun cool down. */
  update(dt: number): void {
    for (const g of this.guns) if (g !== this.manned) g.update(dt, false)
  }
}
