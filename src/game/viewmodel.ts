// What you see of yourself: two arms in wool sleeves holding the gun. Drawn in its own little scene
// on top of the world (so the gun never pokes through walls), lit to match the world.
//
// Also owns the gun "state machine": ammo, firing rate, working the bolt, reloading, swapping, and
// all the hand-made animations (no animation files: positions are eased along small timelines).
import * as THREE from 'three'
import { swingCurve, BAYONET_GUNS, type MeleeId } from './rules/melee.ts'
import { buildBayonet, buildClub, buildSpade } from './meleemodels.ts'
import { buildModPart } from './mods.ts'
import { MODS, MOD_ORDER, applyMods, type ModId } from './rules/mods.ts'
import { fitBelt, buildGun, caseGeometry, gunMats, GUNS, shellGeometry, type GunDef, type GunId, type GunModel } from './guns.ts'
import type { Character } from '../engine/character.ts'
import { Body } from '../engine/body.ts'
import { poseHands, reach, turnHand, type HandShape } from '../engine/hands.ts'
import type { TrenchArsenal } from './trenchArsenal/index.ts'

const ease = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x))
/** 0..1 over [a, b] of t, eased. */
const seg = (t: number, a: number, b: number) => ease((t - a) / (b - a))

type State = 'ready' | 'cycle' | 'reload' | 'lower' | 'raise' | 'clear'

interface Held {
  def: GunDef
  /** The gun as issued (the Armourer's Bench, Step 30, swaps `def` for an upgraded copy). */
  base: GunDef
  model: GunModel
  ammo: number
  spare: number
  /** Step 44: the gun before its mods (the base, or the bench's upgrade), the mods fitted, and their parts on the model. */
  plain: GunDef
  mods: ModId[]
  modParts: Partial<Record<ModId, THREE.Object3D>>
}

/** A dropped gun's state (Step 45). */
export interface GunSnap { ammo: number; spare: number; plain: GunDef; mods: ModId[] }

interface Case { m: THREE.Object3D; v: THREE.Vector3; w: THREE.Vector3; t: number }
/** What an ejected case is: a rifle / machine-gun case, a revolver case, a shotgun hull. */
export type CaseKind = 'rifle' | 'pistol' | 'shell'

/** Events the game reacts to (sounds, real bullets). */
export interface GunEvents {
  shot(def: GunDef, muzzleCam: THREE.Vector3): void
  sound(name: string, volume?: number): void
}

// ------------------------------------------------------------------ arms
function skinMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x86654f, roughness: 0.75 })
}
function sleeveMat(): THREE.MeshStandardMaterial {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  g.fillStyle = '#5c5638'
  g.fillRect(0, 0, 64, 64)
  for (let i = 0; i < 900; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.5 ? '20,18,10' : '120,112,80'},${Math.random() * 0.18})`
    g.fillRect(Math.random() * 64, Math.random() * 64, 1, 1 + Math.random() * 2)
  }
  // mud on the cuffs
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  return new THREE.MeshStandardMaterial({ map: t, roughness: 1 })
}

/** A hand: palm, four fingers curled round a bar running along z, and a thumb. side: 1 right, -1 left. */
function makeHand(side: number, skin: THREE.Material): THREE.Group {
  const h = new THREE.Group()
  const palm = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), skin)
  palm.scale.set(0.015, 0.03, 0.042)
  palm.position.set(side * 0.022, -0.006, 0.006)
  h.add(palm)
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.0072, 8, 14, Math.PI * 1.15), skin)
    // the torus lies in the x/y plane: it wraps round the z axis (the gun's grip)
    f.rotation.z = side > 0 ? -Math.PI * 0.5 : Math.PI * 0.35
    f.position.set(0, 0, -0.03 + i * 0.0195)
    f.scale.setScalar(1 - Math.abs(i - 1.2) * 0.04)
    h.add(f)
  }
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.032, 4, 8), skin)
  thumb.rotation.x = Math.PI / 2 - 0.4
  thumb.position.set(-side * 0.012, 0.02, -0.02)
  h.add(thumb)
  return h
}

class Arm {
  readonly hand: THREE.Group
  private fore: THREE.Mesh
  private upper: THREE.Mesh
  private elbow = new THREE.Vector3()
  private tmp = new THREE.Vector3()
  private q = new THREE.Quaternion()
  private up = new THREE.Vector3(0, 1, 0)
  constructor(scene: THREE.Scene, readonly side: number, skin: THREE.Material, wool: THREE.Material) {
    this.hand = makeHand(side, skin)
    // sleeves: unit-length tubes stretched between joints each frame (y axis = along the arm)
    const fg = new THREE.CylinderGeometry(0.031, 0.04, 1, 12, 1, false)
    fg.translate(0, 0.5, 0)
    const ug = new THREE.CylinderGeometry(0.042, 0.05, 1, 12, 1, false)
    ug.translate(0, 0.5, 0)
    this.fore = new THREE.Mesh(fg, wool)
    this.upper = new THREE.Mesh(ug, wool)
    scene.add(this.fore, this.upper)
    for (const m of [this.fore, this.upper]) m.frustumCulled = false
  }
  /** Hide the stand-in hand and sleeves (the real arms are on). */
  hide(): void {
    for (const o of this.hand.children) o.visible = false
    this.fore.visible = this.upper.visible = false
  }
  /** Lay the sleeves from the wrist (just behind the hand) to a shoulder off-screen. */
  pose(wrist: THREE.Vector3, shoulder: THREE.Vector3): void {
    // elbow: below and outside the middle of wrist..shoulder
    this.elbow.copy(wrist).lerp(shoulder, 0.5)
    this.elbow.x += this.side * 0.09
    this.elbow.y -= 0.12
    this.place(this.fore, wrist, this.elbow)
    this.place(this.upper, this.elbow, shoulder)
  }
  private place(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void {
    this.tmp.subVectors(b, a)
    const len = this.tmp.length()
    m.position.copy(a)
    m.quaternion.copy(this.q.setFromUnitVectors(this.up, this.tmp.normalize()))
    m.scale.set(1, len, 1)
  }
}

// ------------------------------------------------------------------ the real arms
/**
 * Your own soldier's arms in first person: the player's character (third.ts hands it over) stood just
 * behind the camera with its head folded away, its arms reaching to the hand places on the gun, the
 * hands turned and the fingers closed round the grips (hands.ts). Same hands, sleeves and skin
 * (nails, knuckles, veins) as the body you see over the shoulder, instead of the ball-and-ring stand-ins.
 */
const FPARMS = {
  /** Where the middle of the shoulders sits in view space (camera at 0, looking down -z), hip and aimed. */
  hip: new THREE.Vector3(0.045, -0.25, -0.04),
  /** One-handed guns: the arm comes up from low down, so its cut-off top stays out of sight. */
  hipOne: new THREE.Vector3(0.08, -0.58, 0.1),
  // aiming, the head is down on the stock and the shoulders come forward, so the support hand reaches the fore-end
  ads: new THREE.Vector3(0, -0.24, -0.04),
  /** How far in front of the palm the grip's centre sits (palm thickness + grip radius). */
  palmIn: 0.024,
  /** The view model's lights were set for the old dark stand-ins; this brings the body's own colours down to sit with the gun. */
  tone: 0.72,
  /**
   * The view model's guns sit further out than a real man's arms reach (it's framed for the screen),
   * so the arms are drawn a little bigger; first-person games all do this.
   */
  scale: 1.1,
}
const ARM_BONE = /^(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky)_/
const FORE_BONE = /^(lowerarm|hand|thumb|index|middle|ring|pinky)_/
/**
 * Keep only the arms of a skinned mesh (its geometry is copied first: it's shared). Skin: the forearm and
 * hand only (the upper arm's skin is under the sleeve, and showed through where the cut left gaps);
 * clothes: any triangle partly on an arm bone, so the sleeve stays whole up to the shoulder.
 */
function armsOnly(m: THREE.SkinnedMesh, side: 'l' | 'r'): THREE.BufferGeometry | null {
  const g = m.geometry.clone()
  const si = g.getAttribute('skinIndex'), sw = g.getAttribute('skinWeight')
  if (!si || !sw) return null
  const skin = /skin/.test((m.material as THREE.Material).name)
  const re = skin ? FORE_BONE : ARM_BONE, need = skin ? 0.5 : 0.25
  const arm = m.skeleton.bones.map((b) => re.test(b.name) && b.name.endsWith('_' + side))
  const n = si.count, w = new Float32Array(n)
  for (let v = 0; v < n; v++) {
    let a = 0
    for (let k = 0; k < 4; k++) if (arm[si.getComponent(v, k)]) a += sw.getComponent(v, k)
    w[v] = a
  }
  // Pull the oversized captain's cuff back from the palm, in bind space.
  if (/fabric/.test((m.material as THREE.Material).name)) {
    const bind = (name: string) => {
      const i = m.skeleton.bones.findIndex(b => b.name === name + '_' + side)
      return new THREE.Vector3().setFromMatrixPosition(m.skeleton.boneInverses[i].clone().invert())
    }
    const elbow = bind('lowerarm'), axis = bind('hand').sub(elbow)
    const p = g.getAttribute('position'), v = new THREE.Vector3()
    for (let i = 0; i < n; i++) {
      if (w[i] < 0.5) continue
      v.fromBufferAttribute(p, i).sub(elbow)
      const t = v.dot(axis) / axis.lengthSq()
      if (t < 0.6) continue
      v.addScaledVector(axis, -t).multiplyScalar(1 - 0.36 * (t - 0.6))
      v.addScaledVector(axis, t - 0.34 * (t - 0.6)).add(elbow)
      p.setXYZ(i, v.x, v.y, v.z)
    }
  }
  const src = g.index ? Array.from(g.index.array) : Array.from({ length: n }, (_, i) => i)
  const keep: number[] = []
  for (let t = 0; t < src.length; t += 3) {
    if (w[src[t]] > need && w[src[t + 1]] > need && w[src[t + 2]] > need) keep.push(src[t], src[t + 1], src[t + 2])
  }
  if (!keep.length) return null
  g.setIndex(keep)
  g.clearGroups()
  return g
}

class FpArms {
  readonly b: Body
  private v = new THREE.Vector3()
  private w = new THREE.Vector3()
  private n = new THREE.Vector3()
  private t = new THREE.Vector3()
  private mid0 = new THREE.Vector3()
  private len = { l: 0, r: 0 }
  private right: THREE.SkinnedMesh[] = []
  constructor(scene: THREE.Scene, readonly c: Character) {
    this.b = new Body(c)
    c.root.rotation.y = Math.PI // the body faces +z; the view looks down -z
    c.root.scale.setScalar(FPARMS.scale)
    // only the arms: triangles mostly weighted to the arm, hand and finger bones are kept (the neck,
    // shoulders and chest would crowd the camera and show their insides where it cuts them)
    // each mesh is split in two, left arm and right arm, so the right can be put away while aiming
    const meshes: THREE.SkinnedMesh[] = []
    c.root.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh) })
    const grain = new Uint8Array(256 * 256)
    let seed = 49
    for (let i = 0; i < grain.length; i++) {
      seed = Math.imul(seed, 1664525) + 1013904223 | 0
      grain[i] = 110 + (seed >>> 25) + ((i & 1) * 15)
    }
    const hide = new THREE.DataTexture(grain, 256, 256, THREE.RedFormat)
    hide.wrapS = hide.wrapT = THREE.RepeatWrapping
    hide.repeat.set(4, 4)
    hide.generateMipmaps = true
    hide.minFilter = THREE.LinearMipMapLinearFilter
    hide.magFilter = THREE.LinearFilter
    hide.needsUpdate = true
    for (const m of meshes) {
      const material = m.material as THREE.MeshStandardMaterial
      if (/fire_hand/.test(material.name)) {
        // Keep the articulated knuckles, replace skin and nails with worn leather.
        m.material = new THREE.MeshStandardMaterial({name: material.name, color: 0x493a2b,
          roughness: 0.59, bumpMap: hide, bumpScale: 0.0025})
      } else if (/fabric/.test(material.name)) {
        const sleeve = material.clone()
        m.material = sleeve
        sleeve.color.setHex(0x928967)
        sleeve.bumpMap = hide
        sleeve.bumpScale = 0.002
      }
      const gl = armsOnly(m, 'l'), gr = armsOnly(m, 'r')
      if (gr) { const r = m.clone(); r.geometry = gr; m.parent!.add(r); this.right.push(r) }
      if (gl) m.geometry = gl
      else m.visible = false
    }
    c.root.traverse((o) => {
      o.frustumCulled = false; o.castShadow = false; o.receiveShadow = false
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined
      if (m && m.color) { m.color.multiplyScalar(FPARMS.tone); m.envMapIntensity *= FPARMS.tone }
    })
    scene.add(c.root)
    c.root.updateMatrixWorld(true)
    const bone = (n: string) => c.bones.get(n)!.getWorldPosition(new THREE.Vector3())
    this.mid0.copy(bone('upperarm_l')).add(bone('upperarm_r')).multiplyScalar(0.5).sub(c.root.position)
    for (const s of ['l', 'r'] as const) this.len[s] = bone(`upperarm_${s}`).distanceTo(bone(`lowerarm_${s}`)) + bone(`lowerarm_${s}`).distanceTo(bone(`hand_${s}`))
  }

  /**
   * Pose for this frame. hr/hl: where the hands go (view space, the grip centres); gun: the held gun's
   * root (for which way the grips run); onR/onL: whether each hand is on its grip (else it's working a
   * bolt, holding a clip..., and keeps the arm's own turn); showL false lets the left arm drop away.
   */
  pose(dt: number, adsK: number, hr: THREE.Vector3, hl: THREE.Vector3, gun: THREE.Object3D, onR: boolean, onL: boolean, showL: boolean, pistol: boolean, shapes: [HandShape, HandShape]): void {
    const b = this.b, c = this.c
    b.update(dt) // puts back last frame's bends
    // looking down the sights the firing hand is a hand's breadth from your eye: a sleeve over half the
    // screen. The right arm is put away then (you'd see the gun and the support hand)
    for (const m of this.right) m.visible = adsK < 0.45
    // the shoulders where a man holding this gun would have them, moved in if the right hand can't reach
    const want = this.v.copy(pistol ? FPARMS.hipOne : FPARMS.hip).lerp(FPARMS.ads, adsK)
    c.root.position.copy(want).sub(this.mid0)
    c.root.updateMatrixWorld(true)
    const sh = c.bones.get('upperarm_r')!.getWorldPosition(this.w)
    const far = sh.distanceTo(hr) - this.len.r * 0.93
    if (far > 0) { c.root.position.addScaledVector(this.t.copy(hr).sub(sh).normalize(), far); c.root.updateMatrixWorld(true) }
    // which way the gun's grips run (view space)
    gun.updateMatrixWorld(true)
    const X = this.n.set(1, 0, 0).transformDirection(gun.matrixWorld).clone()
    const Y = this.n.set(0, 1, 0).transformDirection(gun.matrixWorld).clone()
    const Fw = this.n.set(0, 0, -1).transformDirection(gun.matrixWorld).clone()
    const fingR = Y.clone().multiplyScalar(-0.85).addScaledVector(Fw, pistol ? 0.25 : 0.45), palmR = X.clone().negate()
    // (turnHand's palm side is index-minus-pinky x fingers, which on a left hand is the back of the hand,
    // so the left 'palm' given is -Y to have the real palm facing up under the wood)
    const fingL = X.clone().addScaledVector(Fw, 0.55).addScaledVector(Y, 0.05), palmL = Y.clone().negate()
    // the right elbow comes up and out to the side when aiming (a shooter's 'wing'), so the forearm runs
    // away to the right instead of up through the view
    this.hand('r', hr, new THREE.Vector3(0.7, -1, 0.3).lerp(new THREE.Vector3(1, -0.1, 0.5), adsK), onR ? fingR : null, palmR)
    if (showL) {
      // a fore-end past the left arm's reach: the hand slides back along the gun (under the magazine)
      const ls = c.bones.get('upperarm_l')!.getWorldPosition(this.w)
      const back = this.n.copy(Fw).negate()
      for (let i = 0; i < 20 && hl.distanceTo(ls) > this.len.l * 0.96 && hl.distanceTo(hr) > 0.16; i++) hl.addScaledVector(back, 0.02)
      this.hand('l', hl, new THREE.Vector3(-0.7, -1, 0.2), onL ? fingL : null, palmL)
    }
    else reach(b, 'l', this.t.set(-0.32, -0.95, 0.15), new THREE.Vector3(-0.7, -1, 0.2))
    poseHands(b, dt, 0, shapes[0], shapes[1])
  }

  /** Reach, turn the hand, then shift the wrist so the grip sits in the palm, not at the wrist. */
  private hand(s: 'l' | 'r', grip: THREE.Vector3, pole: THREE.Vector3, fingers: THREE.Vector3 | null, palm: THREE.Vector3): void {
    const b = this.b
    const target = this.t.copy(grip)
    for (let i = 0; i < 3; i++) {
      reach(b, s, target, pole)
      if (fingers) turnHand(b, s, fingers, palm)
      if (i === 2) break
      // the grip belongs in front of the palm's middle (between the wrist and the knuckles)
      const wrist = b.bone(`hand_${s}`)!.getWorldPosition(this.v)
      const knuckle = b.bone(`middle_01_${s}`)!.getWorldPosition(this.w)
      const i1 = b.bone(`index_01_${s}`)!.getWorldPosition(new THREE.Vector3()), p1 = b.bone(`pinky_01_${s}`)!.getWorldPosition(new THREE.Vector3())
      const fd = knuckle.clone().sub(wrist).normalize()
      const pn = this.n.crossVectors(i1.sub(p1), fd).normalize().multiplyScalar(s === 'l' ? -1 : 1) // the real palm side
      const pc = wrist.add(knuckle).multiplyScalar(0.5).addScaledVector(pn, FPARMS.palmIn)
      target.add(this.w.copy(grip).sub(pc))
    }
  }
}

// ------------------------------------------------------------------ flash texture
export function flashTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  r.addColorStop(0, 'rgba(255,250,220,1)')
  r.addColorStop(0.2, 'rgba(255,200,110,0.9)')
  r.addColorStop(0.5, 'rgba(255,120,30,0.35)')
  r.addColorStop(1, 'rgba(255,80,0,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 128, 128)
  // spikes
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + Math.random() * 0.4
    g.strokeStyle = 'rgba(255,210,140,0.5)'
    g.lineWidth = 3 + Math.random() * 4
    g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(a) * (40 + Math.random() * 22), 64 + Math.sin(a) * (40 + Math.random() * 22)); g.stroke()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/** The .50's incandescent gas and cooler rolling edge. Generated once on issue.
 * A local seed keeps loading independent of the simulation's random sequence. */
function beltPlume(smoke: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 192
  const g = c.getContext('2d')!
  let seed = 419
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
  g.translate(96, 96)
  g.globalCompositeOperation = smoke ? 'source-over' : 'lighter'
  function puff(x: number, y: number, radius: number, rgb: string, alpha: number) {
    const glow = g.createRadialGradient(x, y, 0, x, y, radius)
    glow.addColorStop(0, `rgba(${rgb},${alpha})`)
    glow.addColorStop(1, `rgba(${rgb},0)`)
    g.fillStyle = glow
    g.fillRect(x-radius,y-radius,2*radius,2*radius)
  }
  if (smoke) {
    for (let i=0; i<85; i++) {
      const t = rand(), angle = t*6.7
      const x = Math.sin(angle)*(13+25*t) + (rand()-.5)*35
      const y = 48 - 102*t + (rand()-.5)*20
      puff(x,y,9+rand()*23,'255,255,255',.12+rand()*.27)
    }
  } else {
    puff(0,0,94,'255,96,18',.28)
    for (let i=0; i<11; i++) {
      const len = 22 + rand()*52, twist = rand()-.5
      g.rotate(.31+rand()*.65)
      for (let j=1; j<=10; j++) {
        const t = j/10
        puff(t*len, twist*t*t*32+(rand()-.5)*8, (1-t)*15+rand()*7,
          t < .5 ? '255,211,105' : '255,104,16', .52-.3*t)
      }
    }
    puff(0,0,31,'255,246,195',1)
  }
  const texture = new THREE.CanvasTexture(c)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/** The flame seen from the side: a jagged tongue, hot at the muzzle end (u 0) and ragged at the tip. */
export function flameTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = 64; c.height = 128
  const g = c.getContext('2d')!
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 9; i++) {
    const len = 60 + Math.random() * 64, w = 6 + Math.random() * 12, x = 32 + (Math.random() - 0.5) * 10
    const gr = g.createLinearGradient(0, 0, 0, len)
    gr.addColorStop(0, 'rgba(255,245,200,0.75)')
    gr.addColorStop(0.35, 'rgba(255,170,70,0.45)')
    gr.addColorStop(1, 'rgba(255,90,10,0)')
    g.fillStyle = gr
    g.beginPath(); g.moveTo(x - w, 0); g.quadraticCurveTo(x - w * 0.6, len * 0.5, x + (Math.random() - 0.5) * 12, len); g.quadraticCurveTo(x + w * 0.6, len * 0.5, x + w, 0); g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.flipY = false // the canvas top (hot end) at the muzzle
  return t
}

/** How each gun kicks: spring impulses for the push back (m/s) and the muzzle rise (rad/s), and the flash. */
export const KICK: Record<GunId, { back: number; rise: number; roll: number; flash: number; flame: number }> = {
  rifle: { back: 1.0, rise: 1.5, roll: 0.05, flash: 0.3, flame: 0.32 },
  pistol: { back: 0.55, rise: 4.5, roll: 0.08, flash: 0.16, flame: 0.14 },
  mg: { back: 0.35, rise: 0.45, roll: 0.025, flash: 0.26, flame: 0.26 },
  shotgun: { back: 1.45, rise: 2.3, roll: 0.07, flash: 0.36, flame: 0.4 },
  scoped: { back: 1.05, rise: 1.6, roll: 0.05, flash: 0.3, flame: 0.32 },
  flamer: { back: 0.02, rise: 0.03, roll: 0.01, flash: 0, flame: 0 },
  coil: { back: 0.05, rise: 0.06, roll: 0.03, flash: 0, flame: 0 },
  semi: { back: 0.5, rise: 3.6, roll: 0.07, flash: 0.14, flame: 0.12 },
  smg: { back: 0.3, rise: 0.38, roll: 0.03, flash: 0.2, flame: 0.18 },
}
/** Where each gun sits at the hip (camera space) and how far out it is held on the sights (z). */
export const HOLD: Record<GunId, { hip: [number, number, number]; sightZ: number; cant?: [number, number] }> = {
  // the rifle low on the right like a man carrying it ready, not along your eye line (cant: [turn in, roll])
  rifle: { hip: [0.13, -0.15, -0.3], sightZ: -0.25, cant: [0.04, -0.12] },
  pistol: { hip: [0.09, -0.068, -0.3], sightZ: -0.26 },
  shotgun: { hip: [0.09, -0.1, -0.24], sightZ: -0.2 },
  mg: { hip: [0.12, -0.15, -0.14], sightZ: -0.06 },
  semi: { hip: [0.1, -0.1, -0.32], sightZ: -0.27 },
  smg: { hip: [0.13, -0.125, -0.2], sightZ: -0.2 },
  scoped: { hip: [0.13, -0.15, -0.3], sightZ: -0.25, cant: [0.04, -0.12] },
  flamer: { hip: [0.11, -0.13, -0.18], sightZ: -0.14 },
  coil: { hip: [0.13, -0.16, -0.26], sightZ: -0.2 },
}
/** Recoil spring: stiffness (1/s^2) and damping ratio (below 1 overshoots a little as it settles). */
export const SPRING = { k: 230, zeta: 0.58 }

// ------------------------------------------------------------------ the view model
export class ViewModel {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(54, 1, 0.01, 10)
  private sun = new THREE.DirectionalLight(0xc2b4a0, 1.6)
  private hemi = new THREE.HemisphereLight(0x9aa3aa, 0x4a3f33, 1.4)
  private flashLight = new THREE.PointLight(0xffb060, 0, 2.5, 1.5)
  private rig = new THREE.Group() // the moving gun holder (sway, bob, recoil, ads)
  private guns = new Map<GunId, Held>()
  // ?guns in the address: every gun from the start (for testing; normally the LMG and shotgun are picked up)
  private order: GunId[] = new URLSearchParams(location.search).has('guns') ? (Object.keys(GUNS) as GunId[]) : ['rifle', 'pistol']
  held!: Held
  private wantGun: GunId | null = null
  private armR: Arm
  private armL: Arm
  private arms: FpArms | null = null
  /** False while over the shoulder (third.ts): the first-person arms aren't drawn, so aren't posed. */
  drawArms = true
  private flash: THREE.Mesh
  private cases: Case[] = []
  private caseGeo = { rifle: caseGeometry(true), pistol: caseGeometry(false), shell: shellGeometry() }
  private flame: THREE.Mesh
  state: State = 'ready'
  private t = 0 // time in the current state
  private cooldown = 0
  private reloadPlan = { clips: 0, toAdd: 0, wasEmpty: false }
  private adsK = 0
  private sprintK = 0
  // recoil springs: push back (m) and muzzle rise (rad), with their speeds; roll and yaw jolts fade
  private kz = 0
  private kzv = 0
  private kp = 0
  private kpv = 0
  private kr = 0
  private ky = 0
  // turning parts ease to where the last shot left them
  private cylTo = 0
  private belt = false
  private inspectT = 0
  inspect(): void {
    if (!this.busy && !this.aiming && !this.sprinting) this.inspectT = 1.4
  }
  private panTo = 0
  /** Counts the third-person body watches: shots fired, cases thrown (and the last one's kind). */
  shots = 0
  ejects = 0
  ejectKind: CaseKind = 'rifle'
  /** The case sound as it's thrown (first person); off in third person, where the case clinks when it lands. */
  ejectSound = true
  /** This frame's hand places in the held gun's space, and whether the left hand is on the gun. */
  readonly gunHandR = new THREE.Vector3()
  readonly gunHandL = new THREE.Vector3()
  gunHandLOn = true
  /** Time into the current state (s). */
  get phase(): number { return this.t }
  private sway = new THREE.Vector2()
  private flashT = 1
  private flashRoll = 0
  private beltFlash?: THREE.Texture
  private stockFlash?: THREE.Texture | null
  private vapor?: THREE.Sprite
  private time = 0
  /** Set by the game each frame. */
  aiming = false
  sprinting = false
  moving = 0
  /** Out of breath 0..1 (stamina.ts): the gun heaves with each breath. */
  winded = 0
  /** Melee (Step 11): time into the jab, and its length. */
  private bashT = -1
  private bashLen = 0.5
  /** What the swing is (Step 42): the gun's butt, the bayonet's stab, or the club / spade in the free hand; and where in it the blow lands (0..1). */
  private bashTool: MeleeId = 'butt'
  private bashLand = 0.25
  /** The melee weapon carried (the game sets it): the bayonet shows on the rifles that take it. */
  meleeTool: MeleeId = 'butt'
  private bayonets: THREE.Object3D[] = []
  private tools: Partial<Record<MeleeId, THREE.Group>> = {}
  /** Start the melee swing (first person). */
  bash(len: number, tool: MeleeId = 'butt', land = 0.25): void { this.bashT = 0; this.bashLen = len; this.bashTool = tool; this.bashLand = land }
  stride = 0
  private v = new THREE.Vector3()
  private v2 = new THREE.Vector3()
  /** The shared realistic gun look (trenchArsenal/), null while it loads or if it failed: the stock look. */
  private arsenal: TrenchArsenal | null = null

  /** Use the player's own character for the arms (third.ts passes a copy once loaded). */
  useArms(c: Character): void {
    if (this.arms) return
    this.arms = new FpArms(this.scene, c)
    this.armR.hide()
    this.armL.hide()
  }

  constructor(private ev: GunEvents) {
    this.scene.add(this.sun, this.sun.target, this.hemi, this.flashLight, this.rig)
    this.camera.add(this.flashLight)
    const skin = skinMat(), wool = sleeveMat()
    this.armR = new Arm(this.scene, 1, skin, wool)
    this.armL = new Arm(this.scene, -1, skin, wool)
    for (const id of Object.keys(GUNS) as GunId[]) {
      const def = GUNS[id]
      const model = buildGun(id)
      model.root.visible = false
      this.rig.add(model.root)
      const modParts: Partial<Record<ModId, THREE.Object3D>> = {}
      for (const m of MOD_ORDER) {
        if (!MODS[m].fits.includes(id)) continue
        const part = buildModPart(m, id, model)
        if (!part) continue
        model.root.add(part)
        modParts[m] = part
        part.traverse((o) => { if (o.userData.bayonet) this.bayonets.push(o) })
      }
      this.guns.set(id, { def, base: def, model, ammo: def.mag, spare: def.spare, plain: def, mods: [], modParts })
      if (BAYONET_GUNS.includes(id)) {
        // Step 42: the bayonet fixed under the muzzle, shown when carried
        const b = buildBayonet()
        b.position.copy(model.muzzle).add(new THREE.Vector3(0, -0.004, 0.05))
        b.visible = false
        model.root.add(b)
        this.bayonets.push(b)
      }
    }
    for (const [k, f] of [['club', buildClub], ['spade', buildSpade]] as const) {
      const t = f()
      t.visible = false
      this.scene.add(t)
      this.tools[k] = t
    }
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: flashTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))
    this.flash.visible = false
    this.flash.frustumCulled = false
    // the side-on flame: two crossed planes along the barrel
    const fg = new THREE.PlaneGeometry(1, 1)
    fg.translate(0, 0.5, 0); fg.rotateX(-Math.PI / 2) // from the muzzle out along -z
    const fg2 = fg.clone().rotateZ(Math.PI / 2)
    const merged = new THREE.BufferGeometry()
    merged.setAttribute('position', new THREE.Float32BufferAttribute([...fg.getAttribute('position').array, ...fg2.getAttribute('position').array], 3))
    merged.setAttribute('uv', new THREE.Float32BufferAttribute([...fg.getAttribute('uv').array, ...fg2.getAttribute('uv').array], 2))
    merged.setIndex([...fg.getIndex()!.array, ...Array.from(fg2.getIndex()!.array, (i) => i + 4)])
    this.flame = new THREE.Mesh(merged, new THREE.MeshBasicMaterial({ map: flameTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))
    this.flame.visible = false
    this.flame.frustumCulled = false
    this.equip('rifle')
    gunMats()
    import('./trenchArsenal/index.ts')
      .then((m) => { this.arsenal = m.createTrenchArsenal({ scene: this.scene, camera: this.camera, flash: this.flash, flame: this.flame }) })
      .catch((e) => console.warn('Shared gun look unavailable; keeping the stock trench guns', e))
  }

  /** A mode's own numbers for gun `id` (Massive Swarm's belt-fed heavy gun), or null for the gun as standard;
   *  issued full, mods kept. */
  issue(id: GunId, def: GunDef | null): void {
    const h = this.guns.get(id)!
    const d = def ?? GUNS[id]
    if (h.base === d) return
    if (id === 'mg' && def && !this.belt) {
      this.belt = true
      fitBelt(h.model)
      this.stockFlash = (this.flash.material as THREE.MeshBasicMaterial).map
      this.beltFlash = beltPlume(false)
      this.vapor = new THREE.Sprite(new THREE.SpriteMaterial({
        map: beltPlume(true), transparent: true, depthWrite: false, toneMapped: false,
      }))
      this.vapor.visible = false
      h.model.root.add(this.vapor)
      // The view camera is rendered separately and is not a scene child. Keep
      // the pulse in the scene's light list even between rounds for shader reuse.
      this.scene.add(this.flashLight)
      this.flashLight.color.setHex(0xffa255)
      const rim = new THREE.DirectionalLight(0xc6ddff, 2.1)
      rim.position.set(-2, 3, -1)
      this.scene.add(rim)
    }
    h.base = h.plain = d
    h.def = applyMods(d, h.mods)
    h.ammo = h.def.mag
    h.spare = h.def.spare
  }

  /** Give the player the machine gun (later waves). */
  unlock(id: GunId): void {
    if (!this.order.includes(id)) this.order.push(id)
  }

  /** Field Tonics (Step 29): reload time, sway and kick scales (1 = as the gun is). */
  reloadMul = 1
  /** Rapid Fire drop (Step 31): bolt and pump work themselves. */
  rapid = false
  swayMul = 1
  kickMul = 1
  private drinkT = -1
  private drinkLen = 1.4
  private bottle = makeBottle()
  /** Drink a Field Tonic: the bottle in the colour of its label. */
  drink(color: string, secs: number): void {
    if (!this.bottle.parent) this.scene.add(this.bottle) // the view model camera sits at the origin: its space is this scene's
    ;((this.bottle.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial).color.set(color)
    this.drinkLen = secs
    this.drinkT = 0
  }

  /** Carry no more than `n` guns (Pack Mule lost): the extra ones are dropped; if it was in your hands, up comes the first. */
  dropTo(n: number): void {
    if (this.order.length <= n) return
    for (const g of this.order.slice(n)) { this.onDrop?.(g, this.snapshot(g)); this.forget(g) }
    this.order.length = n
    if (!this.order.includes(this.held.def.id)) { this.wantGun = this.order[0]; this.state = 'lower'; this.t = 0 }
  }

  // ---------------------------------------------------------------- the Armourer's Bench (Step 30)
  isUpgraded(id: GunId): boolean { return !!this.guns.get(id)!.def.upgraded }
  /** The gun goes onto the bench: out of your hands, up comes the next. */
  handOver(id: GunId): void {
    const i = this.order.indexOf(id)
    if (i < 0 || this.order.length < 2) return
    this.order.splice(i, 1)
    this.wantGun = this.order[0]; this.state = 'lower'; this.t = 0
  }
  /** Back from the bench as `def` (upgraded), fully loaded, dark-finished, its sights glowing; carried per `order`. */
  receive(id: GunId, def: GunDef, order: GunId[]): void {
    const h = this.guns.get(id)!
    h.plain = def
    h.def = applyMods(def, h.mods)
    this.finish(h, true)
    this.takeGun(id, order)
  }
  /** A gun that has left your hands for good loses its upgrade. */
  private forget(id: GunId): void {
    const h = this.guns.get(id)!
    if (!h.def.upgraded && !h.mods.length) return
    const was = h.def.upgraded
    h.def = h.plain = h.base
    h.mods = []
    this.showMods(h)
    h.ammo = Math.min(h.ammo, h.def.mag)
    if (was) this.finish(h, false)
  }

  // ---------------------------------------------------------------- dropped guns (Step 45)
  /** A gun leaving your hands for good (swapped at a rack or the crate, Pack Mule lost): game.ts lays it on the ground. */
  onDrop: ((id: GunId, snap: GunSnap) => void) | null = null
  /** Everything about a carried gun that a drop keeps: rounds, its upgrade and its mods. */
  snapshot(id: GunId): GunSnap {
    const h = this.guns.get(id)!
    return { ammo: h.ammo, spare: h.spare, plain: h.plain, mods: [...h.mods] }
  }
  /** Pick a dropped gun back up as it was; carried per `order` (one in your hands may be dropped in its place). */
  pickUp(id: GunId, snap: GunSnap, order: GunId[]): void {
    const h = this.guns.get(id)!
    this.takeGun(id, order, false)
    h.plain = snap.plain
    h.mods = [...snap.mods]
    h.def = applyMods(h.plain, h.mods)
    this.showMods(h)
    this.finish(h, !!h.plain.upgraded)
    h.ammo = Math.min(snap.ammo, h.def.mag)
    h.spare = snap.spare
  }
  /** Inventory (Step 58): put `n` loose rounds into a carried gun's spare. */
  addSpare(id: GunId, n: number): void { const h = this.guns.get(id); if (h && n > 0) h.spare += Math.floor(n) }
  /** Inventory (Step 58): drop one carried gun on the ground (never the last one); up comes the next if it was in hand. */
  dropGun(id: GunId): boolean {
    const i = this.order.indexOf(id)
    if (i < 0 || this.order.length < 2) return false
    this.onDrop?.(id, this.snapshot(id))
    this.forget(id)
    this.order.splice(i, 1)
    if (this.held.def.id === id) { this.wantGun = this.order[0]; this.state = 'lower'; this.t = 0 }
    return true
  }
  /** Rounds in the magazine and spare for a carried gun (the weapon wheel). */
  ammoOf(id: GunId): [number, number] { const h = this.guns.get(id)!; return [h.ammo, h.spare] }
  /** Last Stand (Step 66): carry exactly these guns with these mods, loaded (a saved campaign's kit on Continue). */
  restoreKit(list: { id: GunId; mods: ModId[] }[]): void {
    const ok = list.filter((g) => this.guns.has(g.id))
    if (!ok.length) return
    for (const { id, mods } of ok) {
      const h = this.guns.get(id)!
      h.plain = h.base
      h.mods = MOD_ORDER.filter((m) => mods.includes(m) && MODS[m].fits.includes(id))
      h.def = applyMods(h.plain, h.mods)
      this.showMods(h)
      this.refill(id)
    }
    this.order.length = 0
    this.order.push(...ok.map((g) => g.id))
    this.wantGun = this.order[0]; this.state = 'lower'; this.t = 0
  }
  /** The mods on a carried gun. */
  modsOf(id: GunId): ModId[] { return [...(this.guns.get(id)?.mods ?? [])] }

  /** Its name as carried (the bench's upgrade renames it). */
  nameOf(id: GunId): string { return this.guns.get(id)!.def.name }

  // ---------------------------------------------------------------- weapon mods (Step 44)
  /** Fit `mod` to the gun in your hands, or to carried gun `id` (the shelf / Workshop has checked it fits and taken the cost). */
  fitMod(mod: ModId, id?: GunId): void {
    const h = id ? this.guns.get(id) : this.held
    if (!h) return
    if (h.mods.includes(mod)) return
    h.mods.push(mod)
    h.def = applyMods(h.plain, h.mods)
    this.showMods(h)
  }
  /** Each fitted mod's part shown; the larger magazine makes the magazine (drum, cell) bigger. */
  private showMods(h: Held): void {
    for (const [m, p] of Object.entries(h.modParts)) p!.visible = h.mods.includes(m as ModId)
    const big = h.mods.includes('mag')
    const P = h.model.parts
    if (P.mag) { if (h.def.id === 'coil') P.mag.scale.set(1, 1, big ? 1.35 : 1); else P.mag.scale.set(1, big ? 1.45 : 1, 1) }
    if (P.pan) P.pan.scale.set(1, big ? 1.6 : 1, 1)
  }
  /** The upgraded look: every part darkened (blued and etched), and a faint glow at the front sight. */
  private finish(h: Held, on: boolean): void {
    h.model.root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh || o.userData.glow || !(m.material as THREE.MeshStandardMaterial).isMeshStandardMaterial) return
      if (on && !o.userData.plain) {
        o.userData.plain = m.material
        const c = (m.material as THREE.MeshStandardMaterial).clone()
        c.color.multiplyScalar(0.42)
        c.emissive = new THREE.Color(0x0a1c1e); c.emissiveIntensity = 1
        m.material = c
      } else if (!on && o.userData.plain) { m.material = o.userData.plain; delete o.userData.plain }
    })
    let glow = h.model.root.children.find((c) => c.userData.glow)
    if (on && !glow) {
      glow = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 6, 4), new THREE.MeshBasicMaterial({ color: 0x9fffe8 }))
      glow.userData.glow = true
      glow.position.copy(h.model.muzzle).add(new THREE.Vector3(0, 0.022, 0.03))
      h.model.root.add(glow)
    }
    if (glow) glow.visible = on
  }

  /** The guns carried, in swap order. */
  get owned(): readonly GunId[] { return this.order }
  /** Is this gun's ammunition full (magazine and at least its starting spare)? */
  full(id: GunId): boolean { const h = this.guns.get(id)!; return h.ammo >= h.def.mag && h.spare >= h.def.spare }
  /** A full load: magazine and spare. */
  refill(id: GunId): void { const h = this.guns.get(id)!; h.ammo = h.def.mag; h.spare = Math.max(h.spare, h.def.spare) }
  /**
   * Take a gun off a rack (Step 26): carried in place of `order` (rules/racks.ts afterBuy decides), fully
   * loaded, and brought up at once. The gun it replaces is put down (lowered first, as in a swap).
   */
  takeGun(id: GunId, order: GunId[], fill = true): void {
    for (const g of this.order) if (!order.includes(g)) { this.onDrop?.(g, this.snapshot(g)); this.forget(g) }
    this.order.length = 0
    this.order.push(...order)
    if (fill) this.refill(id)
    this.wantGun = id
    this.state = 'lower'
    this.t = 0
  }

  private equip(id: GunId): void {
    // put every moving part back (a swap can interrupt a reload half-way)
    for (const h of this.guns.values()) {
      h.model.root.visible = false
      const P = h.model.parts
      if (P.handle) P.handle.rotation.z = 0
      if (P.bolt) P.bolt.position.z = -0.02
      if (P.clip) P.clip.visible = false
      if (P.top) P.top.rotation.x = 0
      if (P.pan) { P.pan.position.set(0, 0.04, 0); P.pan.visible = true }
      if (P.pump) P.pump.position.z = 0
      if (P.shell) P.shell.visible = false
      if (P.hammer) P.hammer.rotation.x = 0
      if (P.slide) P.slide.position.z = h.model.parts.slide.userData.z ??= P.slide.position.z
      if (P.mag) { P.mag.position.copy(P.mag.userData.home); P.mag.visible = true }
    }
    this.pendingReload = false
    this.held = this.guns.get(id)!
    this.held.model.root.visible = true
    this.held.model.root.add(this.armR.hand, this.armL.hand)
    this.held.model.root.add(this.flash, this.flame)
    if (this.beltFlash) {
      const mat = this.flash.material as THREE.MeshBasicMaterial
      mat.map = id === 'mg' ? this.beltFlash : this.stockFlash ?? null
      mat.toneMapped = id !== 'mg'
    }
    this.flash.position.copy(this.held.model.muzzle)
    this.flame.position.copy(this.held.model.muzzle)
  }

  get gun(): GunDef { return this.held.def }
  get ammo(): number { return this.held.ammo }
  get spare(): number { return this.held.spare }
  get busy(): boolean { return this.state !== 'ready' || this.drinkT >= 0 }
  /** 0 (hip) .. 1 (looking down the sights). */
  get ads(): number { return this.adsK }

  setEnv(env: THREE.Texture | null, sunDir: THREE.Vector3, sunColor: THREE.Color, sunI: number, hemiSky: THREE.Color, hemiGround: THREE.Color, hemiI: number, envI = 1): void {
    this.scene.environment = env
    this.scene.environmentIntensity = envI // the world's (a quarter at night): skin glowed white under the full one
    this.sun.color.copy(sunColor); this.sun.intensity = sunI * 0.9
    this.hemi.color.copy(hemiSky); this.hemi.groundColor.copy(hemiGround); this.hemi.intensity = hemiI
    this.sunWorld.copy(sunDir)
  }
  private sunWorld = new THREE.Vector3(0, 1, 0)

  // ---------------------------------------------------------------- controls
  /** Step 73: guns that are jammed (the trigger only clicks until a reload press clears it), and how long clearing takes. */
  readonly jams = new Set<GunId>()
  clearTime = 0.8
  get jammed(): boolean { return this.jams.has(this.held.def.id) }
  jam(): void { this.jams.add(this.held.def.id) }

  trigger(pressed: boolean, held: boolean): void {
    if (pressed || held) this.inspectT = 0
    const d = this.held.def
    // a shotgun being loaded a shell at a time can fire as soon as there's one in it
    if (this.state === 'reload' && d.id === 'shotgun' && pressed && this.held.ammo > 0) { this.endShellLoad(); this.state = 'ready'; this.cooldown = 0 }
    if (this.state !== 'ready' || this.cooldown > 0 || this.drinkT >= 0) return
    if (!(pressed || (held && d.auto))) return
    if (this.jammed) { if (pressed) this.ev.sound('dry'); return }
    if (this.held.ammo <= 0) {
      if (pressed) { this.ev.sound('dry'); this.reload() }
      return
    }
    this.fire()
  }

  private pendingReload = false
  reload(): void {
    const h = this.held
    if (this.jammed) { if (this.state === 'ready') { this.state = 'clear'; this.t = 0 }; return } // Step 73: clear the jam first
    if (h.ammo >= h.def.mag || h.spare <= 0) return
    // pressed while working the bolt: do it straight after
    if (this.state === 'cycle') { this.pendingReload = true; return }
    if (this.state !== 'ready') return
    this.pendingReload = false
    const toAdd = Math.min(h.def.mag - h.ammo, h.spare)
    this.reloadPlan = { clips: Math.ceil(toAdd / 5), toAdd, wasEmpty: h.ammo === 0 }
    this.shellsPlanned = toAdd
    this.state = 'reload'
    this.t = 0
  }
  private shellsPlanned = 0
  /** Stop loading shells (finished, or a shot taken part-way): put the slide and the loose shell away. */
  private endShellLoad(): void {
    const P = this.held.model.parts
    if (P.shell) P.shell.visible = false
    if (P.pump) P.pump.position.z = 0
  }

  /** Lower what's held and raise `id` (going down: the revolver). */
  switchTo(id: GunId): void {
    if (this.held.def.id === id || !this.order.includes(id)) return
    this.wantGun = id
    this.state = 'lower'
    this.t = 0
  }

  swap(): void {
    if (this.state === 'lower' || this.state === 'raise') return
    const i = this.order.indexOf(this.held.def.id)
    this.wantGun = this.order[(i + 1) % this.order.length]
    this.state = 'lower'
    this.t = 0
  }

  /** Between waves: spare ammo topped back up to at least the starting amount. */
  resupply(): void {
    for (const h of this.guns.values()) if (h.def.ammo !== 'fuel') h.spare = Math.max(h.spare, h.def.spare) // no fuel from the stores (Step 41)
  }

  addAmmo(id: GunId, n: number): void {
    const h = this.guns.get(id)
    if (h) h.spare += n
  }

  private fire(): void {
    const h = this.held
    const id = h.def.id
    const P = h.model.parts
    h.ammo--
    this.shots++
    this.cooldown = h.def.interval
    // recoil: a shove into the shoulder and the muzzle climbing, sprung so it settles back (with a small
    // overshoot) instead of sliding back at a constant rate; a little random roll and sideways jump
    const K = KICK[id]
    const v = (0.85 + Math.random() * 0.3) * this.kickMul
    const heavy = this.belt && id === 'mg'
    const brace = heavy ? 1 - .46 * this.adsK : 1
    this.kzv += K.back * v * (heavy ? 1.7 : 1)
    this.kpv += K.rise * v * (heavy ? 1.35 * brace : 1)
    const roll = K.roll * (heavy ? .67 * brace : 1)
    this.kr += (Math.random() - .5) * roll * 2
    this.ky += (Math.random() - .5) * roll
    // flash: a star facing you and a flame along the barrel, a different shape every shot
    this.flashT = 0
    this.flash.visible = K.flash > 0
    this.flashRoll = Math.random() * 6.28
    const diameter = heavy ? .46 - .18*this.adsK : K.flash
    this.flash.scale.setScalar(diameter * (h.def.flashMul ?? 1) * (0.8 + Math.random() * 0.5)) // the muzzle cap (Step 44) hides most of it
    this.flame.visible = K.flame > 0
    this.flame.rotation.z = Math.random() * 6.28
    const fl = K.flame * (h.def.flashMul ?? 1) * (0.75 + Math.random() * 0.5)
    this.flame.scale.set(fl * 0.45, fl * 0.45, heavy ? fl*1.65 : fl)
    this.flashLight.intensity = (heavy ? 2.4 : 6) * (h.def.flashMul ?? 1)
    // muzzle position in camera space for smoke / tracer
    this.flash.getWorldPosition(this.v)
    this.ev.shot(h.def, this.v.clone())
    this.arsenal?.shot({ def: h.def, model: h.model, heavy, ads: this.adsK, kick: this.kickMul })
    // the action: the rifle's bolt and the shotgun's pump are worked by hand after every shot
    // (Rapid Fire, Step 31: the action works itself, and quick: no hand on the bolt between shots)
    const bolt = h.def.feed === 'clip', pump = h.def.feed === 'tube'
    if (this.rapid && (bolt || pump)) { this.cooldown = Math.min(h.def.interval, 0.2); this.ejectCase(id === 'shotgun' ? 'shell' : 'rifle') }
    else if (bolt || pump) { this.state = 'cycle'; this.t = 0 }
    if (id === 'mg') { this.ejectCase('rifle'); this.panTo += (Math.PI * 2) / h.def.mag; this.ev.sound('pan_click', 0.25) }
    if (id === 'pistol') { this.cylTo += Math.PI / 3; if (P.hammer) P.hammer.rotation.x = 0.5 }
    // self-loaders (Step 38): the slide or bolt runs back and throws the case
    if (h.def.feed === 'box') { this.slideK = 1; this.ejectCase('pistol', undefined, new THREE.Vector3(1.1 + Math.random() * 0.4, 1.0 + Math.random() * 0.4, 0.15)); if (P.hammer) P.hammer.rotation.x = 0.5 }
  }
  /** Box-magazine guns: the slide's place, 1 = all the way back; it stays back on an empty pistol. */
  private slideK = 0

  /** The club or spade along its swing, u 0..1 (Step 42): up from below, raised, the blow at bashLand, through and away.
   *  Poses in camera space: [x, y, z, tilt back (rx), tilt left (rz)]. */
  private poseTool(t: THREE.Group, kind: MeleeId, u: number): void {
    const L = this.bashLand
    // the hand stays low (in camera space, x right, y up, z back); the tool's head does the travelling
    const keys: [number, number[]][] = kind === 'club'
      ? [[0, [0.32, -0.5, -0.4, 0, -0.3]], [L * 0.8, [0.26, -0.12, -0.42, 0.25, -0.6]], [L, [0.02, -0.2, -0.5, -0.3, 1.35]], [Math.min(0.9, L + 0.18), [-0.2, -0.32, -0.45, -0.5, 1.8]], [1, [-0.3, -0.7, -0.4, -0.6, 2]]]
      : [[0, [0.2, -0.55, -0.4, 0, -0.1]], [L * 0.8, [0.14, -0.1, -0.42, 0.35, -0.15]], [L, [0.06, -0.2, -0.52, -0.9, 0.05]], [Math.min(0.9, L + 0.2), [0.05, -0.32, -0.48, -1.2, 0.1]], [1, [0.08, -0.75, -0.4, -1.3, 0.1]]]
    let i = 0
    while (i < keys.length - 2 && u > keys[i + 1][0]) i++
    const [u0, a] = keys[i], [u1, b] = keys[i + 1]
    let f = THREE.MathUtils.clamp((u - u0) / Math.max(1e-4, u1 - u0), 0, 1)
    f = f * f * (3 - 2 * f)
    const v = a.map((x, j) => x + (b[j] - x) * f)
    t.position.set(v[0], v[1], v[2])
    t.rotation.set(v[3], 0, v[4], 'ZXY')
  }

  private ejectCase(kind: CaseKind, from?: THREE.Vector3, dir?: THREE.Vector3): void {
    // the shared arsenal throws it into the world, where it lands on the floor; else the stock case
    if (!this.arsenal?.eject(kind, this.held.model, from ?? this.held.model.ejector, dir)) this.stockCase(kind, from, dir)
    this.ejects++
    this.ejectKind = kind
    if (this.ejectSound) this.ev.sound(kind === 'shell' ? 'shotshell' : 'shell', 0.5)
  }
  private stockCase(kind: CaseKind, from?: THREE.Vector3, dir?: THREE.Vector3): void {
    let m: THREE.Object3D
    if (kind === 'shell') {
      const g = this.caseGeo.shell
      m = new THREE.Group().add(new THREE.Mesh(g.hull, gunMats().hull), new THREE.Mesh(g.head, gunMats().brass))
    } else m = new THREE.Mesh(this.caseGeo[kind], gunMats().brass)
    m.traverse((o) => { o.frustumCulled = false })
    const p = from ?? this.held.model.ejector
    this.held.model.root.localToWorld(m.position.copy(p))
    this.scene.add(m)
    const v = dir ? dir.clone() : new THREE.Vector3(0.9 + Math.random() * 0.4, 1.1 + Math.random() * 0.4, 0.2)
    this.cases.push({ m, v, w: new THREE.Vector3(Math.random() * 20, Math.random() * 20, Math.random() * 20), t: 0 })
  }

  // ---------------------------------------------------------------- per frame
  update(dt: number, lookYaw: number, lookPitch: number, cam: THREE.Camera): void {
    this.time += dt
    // Quick Hands (Step 29): the reload's whole timeline runs faster
    const rdt = this.state === 'reload' ? dt / this.reloadMul : dt
    this.t += rdt
    this.lastDt = dt
    this.cooldown = Math.max(0, this.cooldown - dt)
    const h = this.held
    const id = h.def.id
    const model = h.model
    const P = model.parts

    // sun direction in camera space (the view model camera never moves)
    this.v.copy(this.sunWorld).transformDirection(cam.matrixWorldInverse)
    this.sun.position.copy(this.v).multiplyScalar(5)

    // aiming / sprinting blends
    const canAds = this.aiming && this.state !== 'reload' && this.state !== 'lower' && this.state !== 'raise' && !this.sprinting
    this.adsK += ((canAds ? 1 : 0) - this.adsK) * (1 - Math.exp(-dt * (h.def.hold === 'one' ? 14 : 12)))
    this.sprintK += ((this.sprinting && this.state !== 'reload' ? 1 : 0) - this.sprintK) * Math.min(1, dt * 8)
    // sway lags behind the look direction
    this.sway.x += (THREE.MathUtils.clamp(-lookYaw * 1.5, -0.06, 0.06) * this.swayMul - this.sway.x) * Math.min(1, dt * 10)
    this.sway.y += (THREE.MathUtils.clamp(-lookPitch * 1.5, -0.05, 0.05) * this.swayMul - this.sway.y) * Math.min(1, dt * 10)
    // Exact damped spring response keeps the same kick and return on slow frames.
    const heavy = this.belt && id === 'mg'
    const k = heavy ? 370 : SPRING.k
    const damping = Math.sqrt(k) * (heavy ? .68 : SPRING.zeta)
    const w = Math.sqrt(k - damping * damping)
    const decay = Math.exp(-damping * dt)
    const co = decay * Math.cos(w * dt), si = decay * Math.sin(w * dt) / w
    const back = this.kz, rise = this.kp
    this.kz = (co + damping * si) * back + si * this.kzv
    this.kp = (co + damping * si) * rise + si * this.kpv
    this.kzv = (co - damping * si) * this.kzv - k * si * back
    this.kpv = (co - damping * si) * this.kpv - k * si * rise
    const fade = Math.exp(-dt * 9)
    this.kr *= fade; this.ky *= fade
    // the revolver's cylinder turns a sixth and the hammer falls; the pan turns a step
    if (P.cyl) P.cyl.rotation.z += (this.cylTo - P.cyl.rotation.z) * Math.min(1, dt * 30)
    if (P.hammer && (id === 'pistol' || id === 'semi')) P.hammer.rotation.x *= Math.exp(-dt * 12)
    if (P.slide && model.slideBack) {
      const lock = h.def.hold === 'one' && h.ammo === 0 && this.state !== 'reload'
      this.slideK = lock ? Math.max(this.slideK, 1) : this.slideK * Math.exp(-dt * 30)
    }
    if (P.pan && !this.belt) P.pan.rotation.y += (this.panTo - P.pan.rotation.y) * Math.min(1, dt * 25)

    // ---- base placement: hip <-> sights
    const hip = this.v.fromArray(HOLD[id].hip)
    const sights = this.v2.set(0, -model.sightY, HOLD[id].sightZ)
    if (this.belt && id === 'mg') {
      hip.set(0.096, -0.067, -0.528)
      sights.z = -0.235
    }
    const a = this.adsK
    const pos = hip.lerp(sights, a)
    // at the hip the gun is canted over a little and turned in, so you see its right side and the bolt
    const cant = HOLD[id].cant ?? [0, 0]
    const rot = new THREE.Euler(0, (1 - a) * (0.06 + cant[0]), cant[1] * (1 - a), 'YXZ')
    if (this.belt && id === 'mg') {
      rot.y += 0.412 * (1 - a)
      rot.x += 0.026 * (1 - a)
      rot.z -= 0.074 * (1 - a)
    }
    if (this.busy || this.aiming || this.sprinting || this.bashT >= 0) this.inspectT = 0
    if (this.inspectT > 0) {
      this.inspectT = Math.max(0, this.inspectT - dt)
      const lift = Math.sin(Math.PI * this.inspectT / 1.4) ** 2
      rot.z -= lift * 0.68
      rot.y += lift * 0.42
      pos.y += lift * 0.044
      pos.z -= lift * 0.05
    }
    // breathing + walking bob (much less when aiming)
    const bobK = (1 - a * 0.85) * this.moving
    pos.x += Math.sin(this.stride * Math.PI) * 0.012 * bobK + this.sway.x * (1 - a * 0.7)
    pos.y += -Math.abs(Math.cos(this.stride * Math.PI)) * 0.01 * bobK + Math.sin(this.time * 1.6) * 0.002 * (1 - a * 0.6) + this.sway.y * (1 - a * 0.7)
    rot.z += Math.sin(this.stride * Math.PI) * 0.02 * bobK
    // melee jab (Step 11): pulled back, driven forward and up, then home
    for (const b of this.bayonets) b.visible = this.meleeTool === 'bayonet'
    let tool: THREE.Group | undefined
    if (this.bashT >= 0) {
      this.bashT += dt
      const u = Math.min(1, this.bashT / this.bashLen)
      const k = swingCurve(u)
      if (this.bashT >= this.bashLen) this.bashT = -1
      tool = this.tools[this.bashTool]
      if (tool) {
        // club / spade (Step 42): the gun drops away low left in the left hand, the right swings the tool
        const e = Math.min(1, u / 0.12, (1 - u) / 0.2)
        pos.y -= 0.36 * e; pos.x -= 0.16 * e; rot.x -= 0.5 * e; rot.z += 0.4 * e
        this.poseTool(tool, this.bashTool, u)
      } else if (this.bashTool === 'bayonet' && (BAYONET_GUNS.includes(id) || h.def.lug)) {
        // a straight thrust: further forward, the muzzle level
        pos.z -= 0.3 * k; pos.y += 0.015 * k; pos.x -= 0.03 * k
        rot.x += 0.06 * k; rot.z += 0.08 * k
      } else {
        pos.z -= 0.16 * k; pos.y += 0.04 * k; pos.x -= 0.05 * k
        rot.x += 0.35 * k; rot.z += 0.3 * k
      }
    }
    for (const t of Object.values(this.tools)) t.visible = t === tool
    // out of breath: the gun heaves (Step 10)
    pos.x += Math.sin(this.time * 2.3) * 0.006 * this.winded
    pos.y += Math.sin(this.time * 4.6) * 0.007 * this.winded
    // sprint: gun down and across
    pos.x -= this.sprintK * 0.05; pos.y -= this.sprintK * 0.055
    rot.y += this.sprintK * 0.6; rot.x -= this.sprintK * 0.35; rot.z += this.sprintK * 0.3
    // recoil: kick back and muzzle up (the shared arsenal's weighted shoulder recoil once it's loaded)
    if (!this.arsenal?.recoil(dt, pos, rot, id, heavy)) {
      pos.z += this.kz * (1 - a * 0.4)
      pos.y += this.kp * 0.06 // the rise lifts the hands a little too
      rot.x += this.kp
      rot.z += this.kr
      rot.y += this.ky
      if (heavy) {
        // Offset the receiver along the stock instead of vibrating the whole sight picture.
        pos.x += this.kz * .23 * (1 - a)
        rot.z -= this.kz * .31 * (1 - a)
      } else if (h.def.auto) { const j = Math.min(1, this.kz * 30); pos.x += (Math.random() - 0.5) * 0.004 * j; pos.y += (Math.random() - 0.5) * 0.004 * j }
    }

    // ---- default hand places (in gun space)
    const handR = this.v2.copy(model.gripR)
    const handL = new THREE.Vector3().copy(model.gripL)
    let showL = true

    // ---- state timelines
    if (this.state === 'cycle' && id === 'shotgun') {
      // rack the pump: the left hand pulls the slide back (the hull flies out), then forward again
      const T = 0.5, s = this.t - 0.1
      const u = Math.max(0, s / T)
      const back = seg(u, 0.05, 0.42) - seg(u, 0.55, 0.9)
      P.pump.position.z = back * 0.085
      P.hammer.rotation.x = -seg(u, 0.1, 0.4) * 0.5 + seg(u, 0.6, 0.75) * 0.5
      handL.z += back * 0.085
      rot.z -= Math.sin(Math.PI * Math.min(1, u)) * 0.07
      pos.z += back * 0.012
      this.cue(s, 0.05 * T, 'pump_back')
      if (s - dt < 0.42 * T && s >= 0.42 * T) this.ejectCase('shell')
      this.cue(s, 0.55 * T, 'pump_fwd')
      if (u >= 1) {
        this.state = 'ready'; P.pump.position.z = 0; P.hammer.rotation.x = 0
        if (this.pendingReload || h.ammo === 0) this.reload()
      }
    } else if (this.state === 'cycle') {
      // work the bolt: hand to knob, lift, pull back (case flies), push, lower, hand back
      const T = 0.78, s = this.t - 0.16
      if (s > 0) {
        const u = s / T
        const lift = seg(u, 0.16, 0.28) - seg(u, 0.62, 0.72)
        const back = seg(u, 0.3, 0.44) - seg(u, 0.48, 0.6)
        P.handle.rotation.z = lift * 1.1
        P.bolt.position.z = -0.02 + back * 0.085
        const reach = seg(u, 0, 0.16) - seg(u, 0.74, 1)
        if (reach > 0) {
          const knob = this.knobLocal()
          handR.lerp(knob.add(new THREE.Vector3(0.012, -0.01, 0.0)), reach)
        }
        rot.z -= Math.sin(Math.PI * Math.min(1, u)) * 0.14
        pos.y -= Math.sin(Math.PI * Math.min(1, u)) * 0.01 * (1 - a * 0.5)
        this.cue(s, 0.16 * T, 'bolt_up')
        this.cue(s, 0.3 * T, 'bolt_back')
        if (s - dt < 0.4 * T && s >= 0.4 * T) this.ejectCase('rifle')
        this.cue(s, 0.48 * T, 'bolt_fwd')
        this.cue(s, 0.64 * T, 'bolt_down')
        if (u >= 1) {
          this.state = 'ready'; P.handle.rotation.z = 0; P.bolt.position.z = -0.02
          if (this.pendingReload || h.ammo === 0) this.reload()
        }
      }
    } else if (this.state === 'reload') {
      const k = this.reloadTimeline(rdt, handR, handL, pos, rot)
      showL = k
    } else if (this.state === 'clear') {
      // Step 73: clearing a jam: the gun rolled over, a hard yank at the action, a shake, and back
      const T = this.clearTime * this.reloadMul, u = Math.min(1, this.t / T)
      const roll = Math.sin(Math.PI * u)
      rot.z -= roll * 0.55; pos.x -= roll * 0.03; pos.y -= roll * 0.03
      const yank = seg(u, 0.35, 0.45) - seg(u, 0.55, 0.7)
      pos.z += yank * 0.03
      if (u > 0.6 && u < 0.8) rot.x += Math.sin(this.t * 60) * 0.02
      this.cue(this.t, 0.3 * T, 'bolt_up')
      this.cue(this.t, 0.4 * T, 'bolt_back')
      this.cue(this.t, 0.6 * T, 'bolt_fwd')
      if (u >= 1) { this.jams.delete(id); this.state = 'ready' }
    } else if (this.state === 'lower' || this.state === 'raise') {
      const d = 0.28 * (h.def.swap ?? 1) // a sling (Step 44) brings it up faster
      const u = Math.min(1, this.t / d)
      const down = this.state === 'lower' ? seg(u, 0, 1) : 1 - seg(u, 0, 1)
      pos.y -= down * 0.3
      rot.x -= down * 0.6
      if (u >= 1) {
        if (this.state === 'lower') {
          this.equip(this.wantGun ?? 'rifle')
          this.state = 'raise'
          this.t = 0
          this.ev.sound('bolt_down', 0.4)
        } else this.state = 'ready'
      }
    }

    // ---- a Field Tonic (Step 29): the gun drops out of the way while the bottle comes up, tips, and is tossed
    if (this.drinkT >= 0) {
      this.drinkT += dt
      const u = this.drinkT / this.drinkLen
      const down = seg(u, 0, 0.15) - seg(u, 0.82, 1)
      pos.y -= down * 0.34
      rot.x -= down * 0.7
      const b = this.bottle
      b.visible = u < 0.9
      // up from below to the mouth, tip back, then flung down and away to the right
      const up = seg(u, 0.05, 0.3), tip = seg(u, 0.3, 0.62), toss = seg(u, 0.66, 0.9)
      b.position.set(0.07 + toss * 0.4, -0.5 + up * 0.38 - toss * 0.55, -0.55 + up * 0.12)
      b.rotation.set(-0.2 + tip * 1.9 + toss * 1.2, 0, 0.15 - toss * 1.5)
      if (u >= 1) { this.drinkT = -1; b.visible = false }
    }

    // ---- apply
    if (P.slide && model.slideBack) P.slide.position.z = P.slide.userData.z + this.slideK * model.slideBack
    this.rig.position.copy(pos)
    this.rig.rotation.copy(rot)
    model.root.position.set(0, 0, 0)
    this.armR.hand.position.copy(handR)
    this.armL.hand.position.copy(handL)
    this.armL.hand.visible = showL
    if (tool) {
      // the right hand holds the tool's grip
      this.rig.updateMatrixWorld(true)
      tool.updateMatrixWorld(true)
      this.armR.hand.position.copy(model.root.worldToLocal(tool.localToWorld(new THREE.Vector3(0, 0, 0))))
      handR.copy(this.armR.hand.position)
    }
    this.gunHandR.copy(handR)
    this.gunHandL.copy(handL)
    this.gunHandLOn = showL
    // trigger() precedes update(). Preserve the leading pulse even on a slow
    // frame so the .50 doesn't lose its entire flash below 20 fps.
    this.flashT += heavy && this.flashT === 0 ? Math.min(.004, dt) : dt
    this.flash.visible = this.flashT < 0.05
    ;(this.flash.material as THREE.MeshBasicMaterial).opacity = 1 - this.flashT / 0.05
    this.flame.visible = this.flashT < 0.04
    ;(this.flame.material as THREE.MeshBasicMaterial).opacity = 1 - this.flashT / 0.04
    const pulse = Math.max(0, 1-this.flashT/.07)
    this.flashLight.intensity = (heavy ? 2.25*pulse*pulse : this.belt ? 0 : 6*pulse) * (h.def.flashMul ?? 1)
    this.flash.lookAt(this.camera.position)
    if (heavy && this.vapor) {
      this.flash.rotateZ(this.flashRoll)
      if (pulse > 0) {
        this.flash.getWorldPosition(this.flashLight.position)
        this.flashLight.position.y += .065
      }
      // A little hot gas curls off the crown before the world-space smoke
      // takes over. One reused sprite regardless of the length of a burst.
      const s = this.vapor
      const t = Math.min(1, this.flashT / .32)
      s.visible = t < 1
      if (s.visible) {
        s.position.copy(model.muzzle)
        s.position.y += .025 + t*.18
        s.position.x -= t*.09
        s.position.z -= .035 + t*.14
        s.scale.set(.14+.23*t, .18+.27*t, 1)
        s.material.rotation = .24 + t*.87 + .28*Math.sin(this.flashRoll)
        s.material.color.setRGB(.56+.44*pulse, .62-.14*pulse, .67-.46*pulse)
        s.material.opacity = (.46+.26*pulse)*(1-t)*(1-.57*this.adsK)
      }
    }
    // sleeves: from each wrist to a shoulder behind and below the camera
    this.scene.updateMatrixWorld()
    if (this.arms && this.drawArms) {
      const onR = handR.distanceTo(model.gripR) < 0.01, onL = showL && handL.distanceTo(model.gripL) < 0.1
      // the support hand closes round the wood
      this.arms.pose(dt, this.adsK, this.armR.hand.getWorldPosition(new THREE.Vector3()), this.armL.hand.getWorldPosition(new THREE.Vector3()), model.root,
        onR, onL, showL, h.def.hold === 'one', [!showL ? 'loose' : onL ? 'grip' : 'loose', onR ? 'trigger' : 'loose'])
    }
    if (this.arms) this.arms.c.root.visible = !P.support
    if (P.support) {
      P.support.visible = showL
      P.support.position.copy(handL).sub(model.gripL)
      P.triggerHand.position.copy(handR).sub(model.gripR)
      const release = Math.min(1, P.support.position.length() * 9)
      for(const f of P.support.children) if(f instanceof THREE.Mesh && f.morphTargetInfluences) f.morphTargetInfluences[0] = release
      const index = P.triggerHand.getObjectByName("index") as THREE.Mesh
      index.morphTargetInfluences![0] = Math.max(0,1-this.flashT*11)
    }
    const wr = this.armR.hand.localToWorld(new THREE.Vector3(0, -0.012, 0.05))
    const wl = this.armL.hand.localToWorld(new THREE.Vector3(0, -0.012, 0.05))
    const shR = new THREE.Vector3(0.24, -0.32, 0.2 - this.adsK * 0.05)
    const shL = new THREE.Vector3(-0.2, -0.42, 0.2)
    if (!this.arms) {
      this.armR.pose(wr, shR)
      if (showL) this.armL.pose(wl, shL)
      else this.armL.pose(new THREE.Vector3(-0.3, -0.7, 0), shL)
    }

    // ---- flying cases
    for (let i = this.cases.length - 1; i >= 0; i--) {
      const c = this.cases[i]
      c.t += dt
      c.v.y -= 9.8 * dt
      c.m.position.addScaledVector(c.v, dt)
      c.m.rotation.x += c.w.x * dt; c.m.rotation.y += c.w.y * dt; c.m.rotation.z += c.w.z * dt
      if (c.t > 0.8) { this.scene.remove(c.m); this.cases.splice(i, 1) }
    }
    this.arsenal?.update(dt, cam, { model, id, heavy, firstPerson: this.drawArms && !this.scoped })
  }

  private cue(s: number, at: number, name: string): void {
    // s is this frame's time; the previous frame was a bit earlier
    if (s >= at && s - this.lastDt < at) this.ev.sound(name)
  }
  private lastDt = 0.016

  /** The rifle bolt knob's position in gun space. */
  private knobLocal(): THREE.Vector3 {
    const knob = this.held.model.parts.handle.children[1]
    const w = knob.getWorldPosition(new THREE.Vector3())
    return this.held.model.root.worldToLocal(w)
  }

  /** Reload animations. Returns whether the left hand is on show. */
  private reloadTimeline(_dt: number, handR: THREE.Vector3, handL: THREE.Vector3, pos: THREE.Vector3, rot: THREE.Euler): boolean {
    const h = this.held
    const P = h.model.parts
    const id = h.def.id
    const t = this.t
    if (h.def.feed === 'clip') {
      // open bolt (0.5) -> clips (0.75 each) -> close bolt (0.5)
      const open = 0.55, per = 0.8, close = 0.5
      const nC = this.reloadPlan.clips
      const total = open + nC * per + close
      const tiltK = seg(t, 0, 0.3) - seg(t, total - 0.3, total)
      rot.z += tiltK * 0.45
      rot.x += tiltK * 0.12
      pos.y -= tiltK * 0.02
      pos.x -= tiltK * 0.03
      pos.z -= tiltK * 0.1
      // bolt
      const lift = seg(t, 0.12, 0.28) - seg(t, total - close + 0.25, total - close + 0.38)
      const back = seg(t, 0.28, 0.48) - seg(t, total - close + 0.05, total - close + 0.22)
      P.handle.rotation.z = lift * 1.1
      P.bolt.position.z = -0.02 + back * 0.085
      const reach = seg(t, 0, 0.12) - seg(t, total - 0.12, total)
      if (reach > 0) handR.lerp(this.knobLocal().add(new THREE.Vector3(0.012, -0.01, 0)), reach)
      this.cue(t, 0.12, 'bolt_up')
      this.cue(t, 0.28, 'bolt_back')
      this.cue(t, total - close + 0.05, 'bolt_fwd')
      this.cue(t, total - close + 0.25, 'bolt_down')
      // clips: left hand brings a clip above the receiver and thumbs the rounds down
      const clip = P.clip
      const ct = t - open
      if (ct >= 0 && ct < nC * per) {
        const k = Math.floor(ct / per)
        const u = (ct - k * per) / per
        clip.visible = u > 0.05 && u < 0.85
        const above = new THREE.Vector3(0, 0.15, -0.04)
        const seat = new THREE.Vector3(0, 0.03, -0.04)
        const push = seg(u, 0.35, 0.7)
        const inK = seg(u, 0.05, 0.35)
        clip.position.copy(above).lerp(seat, push)
        clip.position.y += (1 - inK) * 0.12
        clip.position.x -= (1 - inK) * 0.12
        handL.copy(clip.position).add(new THREE.Vector3(-0.01, 0.06, 0))
        if (u > 0.85) handL.lerp(h.model.gripL, seg(u, 0.85, 1))
        this.cue(ct - k * per, 0.4 * per, 'clip')
        // rounds go in when the clip is pushed
        if (u >= 0.7 && (ct - this.lastDt - k * per) / per < 0.7) {
          const n = Math.min(5, this.reloadPlan.toAdd)
          this.reloadPlan.toAdd -= n
          h.ammo += n
          h.spare -= n
        }
      } else clip.visible = false
      if (t >= total) { this.state = 'ready'; P.handle.rotation.z = 0; P.bolt.position.z = -0.02; clip.visible = false }
      return true
    }
    if (id === 'shotgun') {
      // tip the gun over to show the loading port, then push shells in one at a time (a shot can
      // interrupt as soon as there's one in); if it was empty, rack the pump at the end to chamber one
      const tip = 0.25, per = h.def.reload
      const left = this.reloadPlan.toAdd
      const shellsT = t - tip
      const rack = this.reloadPlan.wasEmpty ? 0.5 : 0
      const total = tip + this.shellsPlanned * per + rack + 0.25
      const tiltK = seg(t, 0, tip) - seg(t, total - 0.25, total)
      rot.z += tiltK * 0.7
      rot.x += tiltK * 0.18
      pos.x -= tiltK * 0.03
      pos.y += tiltK * 0.015
      const shell = P.shell
      if (shellsT >= 0 && shellsT < this.shellsPlanned * per) {
        const k = Math.floor(shellsT / per)
        const u = (shellsT - k * per) / per
        // the hand dips away to the bandolier, comes back with a shell and thumbs it into the port
        const away = new THREE.Vector3(-0.14, -0.2, 0.08)
        const port = new THREE.Vector3(0, -0.05, -0.0)
        const into = new THREE.Vector3(0, -0.036, -0.05)
        const fetch = seg(u, 0, 0.3) - seg(u, 0.3, 0.6)
        const push = seg(u, 0.6, 0.85)
        const at = port.clone().lerp(away, fetch).lerp(into, push)
        shell.visible = u > 0.3 && u < 0.85
        shell.position.copy(at)
        shell.rotation.set(-Math.PI / 2, 0, 0)
        handL.copy(at).add(new THREE.Vector3(-0.012, -0.022, 0.035))
        if (u >= 0.82 && (shellsT - this.lastDt - k * per) / per < 0.82 && left > 0) {
          this.reloadPlan.toAdd--
          h.ammo++
          h.spare--
          this.ev.sound('shell_in', 0.7)
        }
      } else {
        shell.visible = false
        if (shellsT >= this.shellsPlanned * per && rack > 0) {
          // chamber a round: rack the pump
          const u = (shellsT - this.shellsPlanned * per) / rack
          const back = seg(u, 0.0, 0.45) - seg(u, 0.55, 1)
          P.pump.position.z = back * 0.085
          handL.z += back * 0.085
          this.cue(shellsT - this.shellsPlanned * per, 0.02, 'pump_back')
          this.cue(shellsT - this.shellsPlanned * per, 0.55 * rack, 'pump_fwd')
        }
      }
      if (t >= total) { this.state = 'ready'; this.endShellLoad() }
      return true
    }
    if (id === 'pistol') {
      // break open, spent cases fly out, load, snap shut
      const total = h.def.reload
      const tilt = seg(t, 0, 0.25) - seg(t, total - 0.25, total)
      rot.x += tilt * 0.45
      rot.z += tilt * 0.5
      pos.x -= tilt * 0.05
      pos.y += tilt * 0.03
      const open = seg(t, 0.25, 0.45) - seg(t, total - 0.4, total - 0.28)
      P.top.rotation.x = -open * 0.85
      this.cue(t, 0.25, 'revolver_open')
      if (t >= 0.5 && t - this.lastDt < 0.5) {
        const spent = h.def.mag - h.ammo
        for (let i = 0; i < Math.min(6, spent); i++) this.ejectCase('pistol', new THREE.Vector3((Math.random() - 0.5) * 0.02, 0.06, 0.04), new THREE.Vector3((Math.random() - 0.5) * 0.4, 0.6 + Math.random() * 0.4, 0.5))
      }
      // left hand comes up with fresh rounds
      const lk = seg(t, 0.7, 1.0) - seg(t, total - 0.6, total - 0.35)
      handL.lerp(new THREE.Vector3(-0.01, 0.08, 0.06), lk)
      this.cue(t, 1.2, 'clip')
      if (t >= 1.5 && t - this.lastDt < 1.5) {
        const n = this.reloadPlan.toAdd
        h.ammo += n
        h.spare -= n
      }
      this.cue(t, total - 0.3, 'revolver_close')
      if (t >= total) { this.state = 'ready'; P.top.rotation.x = 0 }
      return lk > 0.02
    }
    if ((h.def.feed === 'box' || h.def.feed === 'fuel') && P.mag && h.model.magOut) {
      // a box magazine (Step 38): tip the gun, the empty slides out and drops, the left hand fetches a full one
      // and pushes it home; if it ran dry, the slide (or the cocking knob) is pulled back and let go
      const total = h.def.reload
      const one = h.def.hold === 'one'
      const tilt = seg(t, 0, 0.2) - seg(t, total - 0.25, total)
      rot.z += tilt * (one ? 0.35 : 0.3)
      rot.x += tilt * 0.12
      pos.x -= tilt * 0.03
      const home = P.mag.userData.home as THREE.Vector3
      const outT = seg(t, 0.15, 0.4), inT = seg(t, total * 0.45, total * 0.72)
      const away = (1 - inT) * (t < total * 0.45 ? outT : 1)
      P.mag.position.copy(home).addScaledVector(h.model.magOut, away * 0.12)
      P.mag.visible = !(t > 0.4 && t < total * 0.45)
      this.cue(t, 0.15, 'mag_out')
      // the left hand: off to the pouch, back with the magazine, then (two-handed guns) back to the grip
      const fetch = seg(t, 0.3, total * 0.45) - seg(t, total * 0.72, total * 0.85)
      const magAt = P.mag.position.clone().addScaledVector(h.model.magOut, one ? 0.1 : 0.14)
      const pouch = new THREE.Vector3(-0.12, -0.2, 0.1)
      handL.lerp(t < total * 0.45 ? pouch : magAt, fetch)
      this.cue(t, total * 0.7, 'mag_in')
      if (t >= total * 0.72 && t - this.lastDt < total * 0.72) {
        const n = this.reloadPlan.toAdd
        h.ammo += n
        h.spare -= n
      }
      if (this.reloadPlan.wasEmpty) {
        const r0 = total * 0.82
        // a pistol's slide stays locked back until it's let go; a knob is pulled back from forward
        if (t < r0 + 0.12) this.slideK = one && t < r0 ? 1 : Math.max(this.slideK, seg(t, r0, r0 + 0.08))
        this.cue(t, r0, 'slide_back')
        this.cue(t, r0 + 0.12, 'slide_fwd')
      }
      if (t >= total) { this.state = 'ready'; P.mag.position.copy(home); P.mag.visible = true }
      return one ? fetch > 0.02 : true
    }
    // machine gun: lift the pan off, new one on
    const total = h.def.reload
    const tilt = seg(t, 0, 0.3) - seg(t, total - 0.3, total)
    rot.z += tilt * 0.35
    rot.x += tilt * 0.15
    const off = seg(t, 0.4, 0.9) - seg(t, total - 1.2, total - 0.6)
    P.pan.position.set(-off * 0.25, 0.04 + off * (this.belt ? -0.24 : 0.2), 0)
    P.pan.visible = !(t > 0.9 && t < total - 1.2)
    handL.copy(h.model.gripL).lerp(P.pan.position.clone().add(new THREE.Vector3(-0.1, this.belt ? -0.1 : 0.02, 0)), Math.max(seg(t, 0.3, 0.5) - seg(t, total - 0.5, total - 0.2), 0))
    this.cue(t, 0.5, 'bolt_back')
    this.cue(t, total - 0.8, 'clip')
    if (t >= total - 0.8 && t - this.lastDt < total - 0.8) {
      const n = this.reloadPlan.toAdd
      h.ammo += n
      h.spare -= n
    }
    this.cue(t, total - 0.3, 'bolt_fwd')
    if (t >= total) { this.state = 'ready'; P.pan.position.set(0, 0.04, 0); P.pan.visible = true }
    return true
  }

  /** Looking through a scope (Step 39): the scope view is drawn instead of the gun. */
  scoped = false
  render(renderer: THREE.WebGLRenderer, aspect: number): void {
    if (this.scoped) return
    if (this.camera.aspect !== aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix() }
    renderer.autoClear = false
    renderer.clearDepth()
    renderer.render(this.scene, this.camera)
    renderer.autoClear = true
  }
}


/** A stoppered tonic bottle for the drink (body coloured by the tonic, a paper label, a cork). */
function makeBottle(): THREE.Group {
  const g = new THREE.Group()
  const glass = new THREE.MeshStandardMaterial({ color: 0x3e7a52, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 })
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, 0.12, 12), glass)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.024, 0.05, 10), glass)
  neck.position.y = 0.085
  const label = new THREE.Mesh(new THREE.CylinderGeometry(0.0305, 0.0305, 0.05, 12, 1, true), new THREE.MeshStandardMaterial({ color: 0xd8ceb0, roughness: 0.9 }))
  label.position.y = -0.01
  const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.011, 0.02, 8), new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 1 }))
  cork.position.y = 0.118
  g.add(body, neck, label, cork)
  g.visible = false
  return g
}
