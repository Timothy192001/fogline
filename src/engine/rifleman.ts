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
    this.findMuzzle()
    this.setLOD(0)
    this.start('Idle', 0, 1)
  }

  static async load(url = RIFLEMAN_URL): Promise<Rifleman> {
    const loader = new GLTFLoader()
    loader.setMeshoptDecoder(MeshoptDecoder)
    const g = await loader.loadAsync(url)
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

  update(dt: number, f: RiflemanFrame): void {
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
    this.face(dt, f)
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
