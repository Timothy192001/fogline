// The WW2 rifleman (GameCharacterStudio: MPFB2 + UAL, CC0) as the player's own body in the over-the-shoulder view.
// It is a skin over third.ts: third.ts still moves, turns and places everything (and keeps the old Forge body's
// skeleton running, unseen, for the gun and hands); this file loads ww2_rifleman.glb late, plays its 14 clips from
// Fogline's player state (riflemanstate.ts; fps.ts stays the only movement), runs the face (blink, shout, pain) and
// gives the muzzle point at the end of his M1 Garand. To use a newer export, copy it over public/models/ww2_rifleman.glb.
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { roomySphere } from './character.ts'
import { ONE_SHOT, RIFLEMAN_CLIPS, RiflemanStates, type RiflemanIn, type RState } from './riflemanstate.ts'

export const RIFLEMAN_URL = 'models/ww2_rifleman.glb'
const MAIN_FACES = ['Neutral', 'Determined', 'Combat_Shout', 'Pain_Strain', 'Exhausted']

export interface RiflemanFrame extends RiflemanIn {
  /** Facing (radians about y; the model faces +z) and where the feet are. */
  yaw: number
  pos: THREE.Vector3
  firing: boolean
  hurt: boolean
  /** Ground velocity, to play the walk backwards when backing away. */
  vx: number
  vz: number
  /** Shouldered (0..1, eased by the caller) and where the shot goes (world point the camera aims at). */
  aim?: number
  aimAt?: THREE.Vector3
}

/** The shouldered rifle (Tim: "when he aims it doesn't look like he's aiming"): the clips have no aim, so it is posed
 *  over them: the chest follows the aim up and down and turns side-on, the butt goes into the right shoulder with
 *  the barrel on the aim line, both arms reach it (the left hand under the fore-end), the cheek drops onto the stock,
 *  and each shot kicks the gun back into the shoulder. */
export const RIFLE_AIM = {
  /** Chest turned further side-on (rad, right shoulder back; third.ts already turns the body ~0.6 off the aim), and how much of the aim's pitch the spine takes (the rest the arms). */
  blade: 0, spinePitch: 0.75,
  /** Butt pocket from the right upper-arm joint (m): in toward the chest, forward, up. */
  pocket: [-0.1, 0.15, 0.04] as [number, number, number],
  /** Left hand along the gun from the trigger hand (m), and below the bore. */
  fore: 0.36, foreDown: 0.035,
  /** The palm under the wood: the wrist this far back from where the fingers wrap, and this far below the fore-end;
   *  the fingers curl by `curl` (rad) a joint. palmSide flips which side of the hand is the palm (1 or -1). */
  palmLen: 0.075, palmDrop: -0.015, curl: 0.75, palmSide: 1,
  /** Head: down onto the stock and over toward it (rad). */
  headDown: 0.34, headRoll: 0.22,
  /** Recoil per shot: back (m) and muzzle climb (rad), settling at `settle` per second. */
  kickBack: 0.045, kickUp: 0.07, settle: 9,
}

const _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion()
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _v4 = new THREE.Vector3()
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4()
const UP = new THREE.Vector3(0, 1, 0)

/** Turn `b` by the world rotation `q` (keeps its children's local poses). */
function turnWorld(b: THREE.Object3D, q: THREE.Quaternion): void {
  b.getWorldQuaternion(_q3)
  _q3.premultiply(q)
  setWorldQuat(b, _q3)
}
function setWorldQuat(b: THREE.Object3D, q: THREE.Quaternion): void {
  b.parent!.getWorldQuaternion(_q2)
  b.quaternion.copy(_q2.invert().multiply(q))
  b.updateMatrixWorld(true)
}
/** Two-bone reach: `a` and `m` turn so `e` lands on `target`, the middle joint bending toward `pole`. */
function twoBone(a: THREE.Object3D, m: THREE.Object3D, e: THREE.Object3D, target: THREE.Vector3, pole: THREE.Vector3): void {
  const s = a.getWorldPosition(new THREE.Vector3()), j = m.getWorldPosition(new THREE.Vector3()), h = e.getWorldPosition(new THREE.Vector3())
  const l1 = s.distanceTo(j), l2 = j.distanceTo(h)
  const d = new THREE.Vector3().subVectors(target, s)
  const len = THREE.MathUtils.clamp(d.length(), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3)
  d.normalize()
  const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len), hh = Math.sqrt(Math.max(0, l1 * l1 - x * x))
  const pl = pole.clone().addScaledVector(d, -pole.dot(d)).normalize()
  const mid = s.clone().addScaledVector(d, x).addScaledVector(pl, hh)
  turnWorld(a, _q.setFromUnitVectors(j.sub(s).normalize(), mid.sub(s).normalize()))
  m.getWorldPosition(j); e.getWorldPosition(h)
  const end = s.addScaledVector(d, len)
  turnWorld(m, _q.setFromUnitVectors(h.sub(j).normalize(), end.sub(j).normalize()))
}

/** Texture caps on phones (px): colour stays sharper than the normal / ORM maps. */
export const RIFLEMAN_TEX = { phoneColor: 1024, phoneData: 512 }

/** Redraw every texture bigger than its cap at the cap (same pixels, same orientation), freeing the big source. */
function shrinkTextures(root: THREE.Object3D): void {
  const seen = new Set<THREE.Texture>()
  root.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    for (const mat of ([] as THREE.Material[]).concat(m.material)) {
      const sm = mat as THREE.MeshStandardMaterial
      for (const [t, cap] of [[sm.map, RIFLEMAN_TEX.phoneColor], [sm.normalMap, RIFLEMAN_TEX.phoneData], [sm.roughnessMap, RIFLEMAN_TEX.phoneData], [sm.metalnessMap, RIFLEMAN_TEX.phoneData], [sm.aoMap, RIFLEMAN_TEX.phoneData]] as [THREE.Texture | null, number][]) {
        if (!t || seen.has(t)) continue
        seen.add(t)
        const src = t.image as { width: number; height: number; close?: () => void } | undefined
        if (!src || !src.width || Math.max(src.width, src.height) <= cap) continue
        const k = cap / Math.max(src.width, src.height)
        const c = document.createElement('canvas')
        c.width = Math.round(src.width * k); c.height = Math.round(src.height * k)
        const g = c.getContext('2d')
        if (!g) continue
        g.imageSmoothingQuality = 'high'
        g.drawImage(src as CanvasImageSource, 0, 0, c.width, c.height)
        src.close?.() // an ImageBitmap: free its decoded pixels now
        t.image = c
        t.needsUpdate = true
      }
    }
  })
}

export class Rifleman {
  readonly object = new THREE.Group()
  readonly mixer: THREE.AnimationMixer
  readonly states: RiflemanStates
  private actions = new Map<RState, THREE.AnimationAction>()
  private current: THREE.AnimationAction | null = null
  private faces: THREE.Mesh[] = []
  private faceNow = new Map<string, number>()
  private faceWant = new Map<string, number>()
  private blinkIn = 3
  private blinkT = -1
  private shoutT = 0
  private painT = 0
  private runT = 0
  /** 0 full, 1 about half, 2 about a fifth of the triangles (meshes suffixed _LOD1 / _LOD2 in the glb). */
  lod = 0
  private gun: THREE.SkinnedMesh | null = null
  private muzzleVertex = -1
  /** The rifle in its socket bone's space: butt, barrel axis, the way down (wood under the bore), fore-end. */
  private rifle: { socket: THREE.Bone; butt: THREE.Vector3; axis: THREE.Vector3; down: THREE.Vector3; fore: THREE.Vector3 } | null = null
  private bones: Record<string, THREE.Bone> = {}
  private kick = 0
  private wasFiring = false

  constructor(gltf: { scene: THREE.Group; animations: THREE.AnimationClip[] }) {
    this.object.name = 'ww2_rifleman'
    this.object.add(gltf.scene)
    gltf.scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh
      if (!m.isMesh) return
      m.castShadow = true
      m.receiveShadow = true
      if (m.isSkinnedMesh) roomySphere(m) // real frustum culling with a bind-pose sphere x2.2, like every Fogline body
      if (m.morphTargetDictionary && m.name === 'Head_Mesh') this.faces.push(m)
      if (m.name === 'Weapon_M1_Garand' && m.isSkinnedMesh) this.gun = m
      for (const mat of ([] as THREE.Material[]).concat(m.material)) {
        // hair cards: alpha to coverage (soft edges with MSAA, a plain cutout without)
        if (mat.alphaTest > 0) { mat.alphaToCoverage = true; mat.transparent = false; mat.depthWrite = true; mat.needsUpdate = true }
      }
    })
    this.mixer = new THREE.AnimationMixer(gltf.scene)
    const durations: Partial<Record<RState, number>> = {}
    for (const [k, name] of Object.entries(RIFLEMAN_CLIPS) as [RState, string][]) {
      const clip = THREE.AnimationClip.findByName(gltf.animations, name)
      if (!clip) { console.warn(`[rifleman] missing clip ${name}`); continue }
      const a = this.mixer.clipAction(clip)
      if (ONE_SHOT.has(k)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true }
      this.actions.set(k, a)
      durations[k] = clip.duration
    }
    this.states = new RiflemanStates(durations)
    gltf.scene.traverse((o) => { if ((o as THREE.Bone).isBone && !this.bones[o.name]) this.bones[o.name] = o as THREE.Bone })
    this.findMuzzle()
    this.setLOD(0)
    this.start('Idle', 0, 1)
  }

  /**
   * `phone`: shrink his textures before they reach the GPU. The glb carries twelve 2048 px maps (~268 MB of GPU memory
   * with mips, as much as the rest of Fogline together), which made iPhones kill the page when Play started. On a
   * phone he is a few hundred pixels tall: colour maps go to RIFLEMAN_TEX.phoneColor, normal / ORM maps to phoneData
   * (~33 MB in all).
   */
  static async load(url = RIFLEMAN_URL, phone = false): Promise<Rifleman> {
    const loader = new GLTFLoader()
    loader.setMeshoptDecoder(MeshoptDecoder)
    const g = await loader.loadAsync(url)
    if (phone) shrinkTextures(g.scene as THREE.Group)
    return new Rifleman({ scene: g.scene as THREE.Group, animations: g.animations })
  }

  /** The clip playing now (its glb name), for checks. */
  get clip(): string { return this.current?.getClip().name ?? '' }
  get state(): RState { return this.states.state }

  setLOD(level: number): void {
    this.lod = Math.max(0, Math.min(2, level | 0))
    this.object.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return
      const name = o.name + '|' + (o.parent?.name ?? '')
      const of = /_LOD1/.test(name) ? 1 : /_LOD2/.test(name) ? 2 : 0
      o.visible = of === this.lod
    })
  }

  private start(s: RState, fade: number, rate: number): void {
    const next = this.actions.get(s)
    if (!next) return
    const prev = this.current
    next.reset()
    next.setEffectiveWeight(1)
    next.timeScale = rate
    next.play()
    if (prev && prev !== next) { if (fade > 0) prev.crossFadeTo(next, fade, false); else prev.stop() }
    this.current = next
  }

  /** Bones the aim pose turned last frame, with their animated rotation before it. */
  private posed: [THREE.Bone, THREE.Quaternion][] = []

  update(dt: number, f: RiflemanFrame): void {
    for (const [b, q] of this.posed) b.quaternion.copy(q)
    this.posed.length = 0
    this.object.position.copy(f.pos)
    this.object.rotation.y = f.yaw
    const o = this.states.step(dt, f)
    if (o.changed) this.start(o.state, o.fade, o.rate)
    else if (this.current && !ONE_SHOT.has(o.state)) {
      // locomotion: ease the rate toward the ground speed; walking backwards plays the clip backwards
      let rate = o.rate
      if ((o.state === 'Walk' || o.state === 'CrouchWalk' || o.state === 'ProneCrawl') && f.speed > 0.25) {
        const along = (f.vx * Math.sin(f.yaw) + f.vz * Math.cos(f.yaw)) / f.speed
        if (along < -0.3) rate = -rate
      }
      this.current.timeScale += (rate - this.current.timeScale) * Math.min(1, dt * 10)
    }
    this.mixer.update(dt)
    if (f.firing && !this.wasFiring) this.kick = 1
    this.wasFiring = f.firing
    this.kick = Math.max(0, this.kick - dt * RIFLE_AIM.settle)
    if ((f.aim ?? 0) > 0.01 && f.aimAt) this.shoulder(f.aim!, f.aimAt)
    this.face(dt, f)
  }

  /** Pose the shouldered rifle over the clip, by weight `w` (see RIFLE_AIM). */
  private shoulder(w: number, aimAt: THREE.Vector3): void {
    const R = this.rifle, B = this.bones
    const names = ['Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'RightArm', 'RightForeArm', 'RightHand', 'LeftArm', 'LeftForeArm', 'LeftHand']
    const fingerBones = ['Index', 'Middle', 'Ring', 'Pinky'].flatMap((n) => [1, 2, 3].map((k) => `LeftHand${n}${k}`)).filter((n) => B[n])
    if (!R || names.some((n) => !B[n])) return
    const A = RIFLE_AIM
    this.object.updateMatrixWorld(true)
    const all = [...names, ...fingerBones]
    const anim = all.map((n) => B[n].quaternion.clone())
    // undone at the start of the next update(): the mixer only rewrites a bone whose animated value changed, so a pose
    // left in place would be turned again next frame (fingers spinning, the spine folding, the gun climbing per shot)
    this.posed = all.map((n, i) => [B[n], anim[i].clone()] as [THREE.Bone, THREE.Quaternion])
    // the chest: side-on, and up / down with the aim
    const fwd = _v.set(Math.sin(this.object.rotation.y), 0, Math.cos(this.object.rotation.y))
    const right = _v2.crossVectors(fwd, UP).normalize()
    const sh = B.RightArm.getWorldPosition(_v3)
    const dir = _v4.subVectors(aimAt, sh).normalize()
    const pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1))
    for (const n of ['Spine', 'Spine1', 'Spine2']) {
      turnWorld(B[n], _q.setFromAxisAngle(UP, -A.blade / 3))
      turnWorld(B[n], _q.setFromAxisAngle(right, (pitch * A.spinePitch) / 3))
    }
    // the gun's frame: barrel along the aim, wood under the bore; the butt in the shoulder pocket
    B.RightArm.getWorldPosition(sh)
    dir.subVectors(aimAt, sh).normalize()
    const kickUp = this.kick * A.kickUp
    if (kickUp) dir.applyAxisAngle(_v.crossVectors(dir, UP).normalize(), kickUp)
    const down = _v.copy(UP).negate().addScaledVector(dir, dir.y).normalize()
    const cw = new THREE.Vector3().crossVectors(dir, down)
    const cs = new THREE.Vector3().crossVectors(R.axis, R.down)
    _m.makeBasis(dir, down, cw)
    _m2.makeBasis(R.axis, R.down, cs).transpose()
    const gunQ = new THREE.Quaternion().setFromRotationMatrix(_m.multiply(_m2))
    // the pocket: in from the shoulder joint toward the chest, a little forward and up
    const chestRight = new THREE.Vector3().crossVectors(dir, UP).normalize()
    const pocket = sh.clone().addScaledVector(chestRight, A.pocket[0]).addScaledVector(dir, A.pocket[1] - this.kick * A.kickBack).addScaledVector(UP, A.pocket[2])
    const sockPos = pocket.clone().sub(R.butt.clone().applyQuaternion(gunQ))
    // the right hand, from the socket's place under it
    const sockW = new THREE.Matrix4().compose(sockPos, gunQ, new THREE.Vector3(1, 1, 1))
    const local = new THREE.Matrix4().compose(R.socket.position, R.socket.quaternion, R.socket.scale)
    const handW = sockW.clone().multiply(local.invert())
    const handPos = new THREE.Vector3(), handQ = new THREE.Quaternion()
    handW.decompose(handPos, handQ, new THREE.Vector3())
    twoBone(B.RightArm, B.RightForeArm, B.RightHand, handPos, chestRight.clone().multiplyScalar(0.8).addScaledVector(UP, -0.6))
    setWorldQuat(B.RightHand, handQ)
    // the left hand cupping the fore-end: palm up under the wood, fingers across it toward the right, curled round
    const fore = R.fore.clone().applyMatrix4(sockW)
    const gunDown = R.down.clone().applyQuaternion(gunQ)
    const fingers = chestRight.clone().addScaledVector(gunDown, -0.35).addScaledVector(dir, 0.25).normalize()
    const palm = gunDown.clone().negate().addScaledVector(fingers, gunDown.dot(fingers)).normalize()
    const wrist = fore.clone().addScaledVector(gunDown, A.palmDrop).addScaledVector(fingers, -A.palmLen)
    twoBone(B.LeftArm, B.LeftForeArm, B.LeftHand, wrist, chestRight.clone().multiplyScalar(-0.5).addScaledVector(UP, -1))
    const handBasis = (h: THREE.Bone, f: THREE.Vector3, ac: THREE.Vector3) => {
      const o = h.getWorldPosition(new THREE.Vector3())
      f.copy(B.LeftHandMiddle1.getWorldPosition(new THREE.Vector3())).sub(o).normalize()
      ac.copy(B.LeftHandIndex1.getWorldPosition(new THREE.Vector3())).sub(B.LeftHandPinky1.getWorldPosition(new THREE.Vector3()))
      ac.addScaledVector(f, -ac.dot(f)).normalize()
    }
    if (B.LeftHandMiddle1 && B.LeftHandIndex1 && B.LeftHandPinky1) {
      const f = new THREE.Vector3(), ac = new THREE.Vector3()
      handBasis(B.LeftHand, f, ac)
      const n = new THREE.Vector3().crossVectors(f, ac).multiplyScalar(A.palmSide)
      // want: f -> fingers, n -> palm (toward the wood)
      const n2 = palm.clone().multiplyScalar(A.palmSide), a2 = new THREE.Vector3().crossVectors(n2, fingers)
      const cur = new THREE.Matrix4().makeBasis(f, ac, n.multiplyScalar(A.palmSide)), want = new THREE.Matrix4().makeBasis(fingers, a2.multiplyScalar(A.palmSide), n2.multiplyScalar(A.palmSide))
      turnWorld(B.LeftHand, _q.setFromRotationMatrix(want.multiply(cur.transpose())))
      handBasis(B.LeftHand, f, ac)
      for (const fn of ['Index', 'Middle', 'Ring', 'Pinky']) for (let k = 1; k <= 3; k++) {
        const fb = B[`LeftHand${fn}${k}`]
        if (fb) turnWorld(fb, _q.setFromAxisAngle(ac, A.curl * A.palmSide))
      }
    }
    // the head: down onto the stock, rolled toward it, looking along the aim
    turnWorld(B.Neck, _q.setFromAxisAngle(right.crossVectors(dir, UP).normalize(), pitch * (1 - A.spinePitch) - A.headDown * 0.5))
    turnWorld(B.Head, _q.setFromAxisAngle(right, -A.headDown * 0.5))
    turnWorld(B.Head, _q.setFromAxisAngle(dir, A.headRoll))
    // blend with the clip
    if (w < 0.999) all.forEach((n, i) => { B[n].quaternion.copy(anim[i].slerp(B[n].quaternion, w)) })
    this.object.updateMatrixWorld(true)
  }

  /** Expressions: a shout while firing, a grimace when hit, worn out after a long sprint, and a blink every 3-6 s. */
  private face(dt: number, f: RiflemanFrame): void {
    if (!this.faces.length || this.lod > 0) return // the simpler heads carry no morphs
    this.shoutT = f.firing ? 0.5 : this.shoutT - dt
    this.painT = f.hurt ? 0.8 : this.painT - dt
    this.runT = f.sprinting && f.speed > 4 ? this.runT + dt : Math.max(0, this.runT - dt * 0.5)
    const main = this.painT > 0 ? 'Pain_Strain' : this.shoutT > 0 ? 'Combat_Shout' : this.runT > 5 ? 'Exhausted' : 'Determined'
    for (const n of MAIN_FACES) this.faceWant.set(n, n === main ? (n === 'Determined' ? 0.45 : 0.9) : 0)
    this.faceWant.set('Jaw_Open', this.shoutT > 0 ? 0.35 : 0)
    this.blinkIn -= dt
    if (this.blinkIn <= 0 && this.blinkT < 0) { this.blinkT = 0; this.blinkIn = 3 + Math.random() * 3 }
    let blink = 0
    if (this.blinkT >= 0) {
      this.blinkT += dt
      blink = this.blinkT < 0.08 ? this.blinkT / 0.08 : Math.max(0, 1 - (this.blinkT - 0.08) / 0.08)
      if (this.blinkT >= 0.16) this.blinkT = -1
    }
    const k = Math.min(1, dt * 8)
    for (const [n, want] of this.faceWant) {
      const v = (this.faceNow.get(n) ?? 0) + (want - (this.faceNow.get(n) ?? 0)) * k
      this.faceNow.set(n, v)
      this.morph(n, v)
    }
    this.morph('Blink_L', blink)
    this.morph('Blink_R', blink)
  }

  private morph(name: string, v: number): void {
    for (const m of this.faces) {
      const i = m.morphTargetDictionary![name]
      if (i !== undefined && m.morphTargetInfluences) m.morphTargetInfluences[i] = v
    }
  }

  /** The Garand's barrel tip: the vertex furthest from the hand socket in the bind pose. */
  private findMuzzle(): void {
    const g = this.gun
    if (!g) return
    const sk = g.skeleton
    const si = sk.bones.findIndex((b) => b.name === 'RightHand_WeaponSocket')
    if (si >= 0) {
      // the rifle in the socket's own space: muzzle (furthest out), butt (furthest from the muzzle), the barrel axis,
      // and down (the wood's mass hangs under the bore line)
      const pos = g.geometry.getAttribute('position'), pts: THREE.Vector3[] = []
      for (let i = 0; i < pos.count; i++) pts.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(g.bindMatrix).applyMatrix4(sk.boneInverses[si]))
      let mz = pts[0], bt = pts[0], best = -1
      for (const q of pts) { const d = q.lengthSq(); if (d > best) { best = d; mz = q } }
      best = -1
      for (const q of pts) { const d = q.distanceToSquared(mz); if (d > best) { best = d; bt = q } }
      const axis = mz.clone().sub(bt).normalize(), down = new THREE.Vector3()
      for (const q of pts) { const o = q.clone().sub(mz); o.addScaledVector(axis, -o.dot(axis)); down.add(o) }
      down.normalize()
      const fore = axis.clone().multiplyScalar(RIFLE_AIM.fore).addScaledVector(down, RIFLE_AIM.foreDown)
      this.rifle = { socket: sk.bones[si], butt: bt.clone(), axis, down, fore }
    }
    const socket = new THREE.Vector3()
    if (si >= 0) socket.setFromMatrixPosition(sk.boneInverses[si].clone().invert()).applyMatrix4(g.bindMatrixInverse)
    const pos = g.geometry.getAttribute('position')
    const v = new THREE.Vector3()
    let best = -1
    for (let i = 0; i < pos.count; i++) {
      const d = v.fromBufferAttribute(pos, i).distanceToSquared(socket)
      if (d > best) { best = d; this.muzzleVertex = i }
    }
  }

  /** World position of the muzzle (the animated, skinned barrel tip), or null if the gun wasn't found. */
  muzzle(out: THREE.Vector3): THREE.Vector3 | null {
    if (!this.gun || this.muzzleVertex < 0) return null
    this.gun.getVertexPosition(this.muzzleVertex, out)
    return this.gun.localToWorld(out)
  }

  /** Every mesh name in the model (checks and tests look for Head_Mesh / Weapon_M1_Garand). */
  meshNames(): string[] {
    const out: string[] = []
    this.object.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o.name) })
    return out
  }
}
