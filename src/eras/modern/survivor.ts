// Holdfast: the survivor you play, in third person (genre plan C1). Same controls as Fogline: FpsPlayer moves,
// this body follows it and the camera sits over the shoulder. Placeholder body: a Fogline recipe until the modern
// Forge recipes arrive (Step C14).
import * as THREE from 'three'
import { modelUrl } from './recruits.ts'
import { loadCharacter, type Character } from '../../engine/character.ts'
import { Body } from '../../engine/body.ts'
import { playStride, strideFor, breathe, footToGround } from '../../engine/gait.ts'
import { poseHands } from '../../engine/hands.ts'
import type { FpsPlayer } from '../../engine/fps.ts'
import type { Tracker } from '../../genre/track.ts'
import type { Box } from '../../engine/collide.ts'
import { clearShare } from './plan.ts'

/** Free a body's geometries, materials and textures (the Tracker would do it on leaving; this is for a swap). */
export function disposeTree(o: THREE.Object3D): void {
  o.traverse((n) => {
    const m = n as THREE.Mesh
    m.geometry?.dispose()
    const sk = n as THREE.SkinnedMesh
    if (sk.isSkinnedMesh && sk.skeleton) sk.skeleton.dispose() // its bone texture lives on the GPU
    for (const mat of ([] as THREE.Material[]).concat((m.material as THREE.Material | THREE.Material[] | undefined) ?? [])) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose()
      mat.dispose()
    }
  })
}

/** Tim: the over-the-shoulder camera (m), its field of view, and which body you wear. */
export const SURVIVOR = { camBack: 2.8, camRight: 0.55, camUp: 1.62, fov: 62, model: 'eras/modern/models/mod_rb_surv_man' /* Realism stage 14: Rocketbox (MIT) */, portraitBack: 3.6, portraitRight: 0.18 }

/** Ridgeway's ground is flat (roads 1 cm up). */
const FLAT = (): number => 0.012

export class Survivor {
  c: Character | null = null
  body: Body | null = null
  heading = 0

  model = ''
  /** Face this way (aiming, shooting) instead of where you walk; null: face where you walk. */
  face: number | null = null
  /** Seconds a one-off clip (a swing) still owns the body. */
  private busy = 0

  /** Play a one-off clip (a melee swing) for `secs`. */
  act(clip: string, secs: number, speed = 1): void { if (!this.body) return; this.body.playOnce(clip, 0.08, speed); this.busy = secs }

  /** The right hand's place in the world (the muzzle flash starts here). */
  hand(out: THREE.Vector3): THREE.Vector3 {
    const b = this.c?.bones.get('hand_r')
    return b ? b.getWorldPosition(out) : out.copy(this.c?.root.position ?? out).setY(1.3)
  }

  async load(t: Tracker, scene: THREE.Object3D, model = SURVIVOR.model): Promise<void> {
    const c = await loadCharacter(modelUrl(model), { lod: false })
    t.track(c.root)
    if (this.c) { const old = this.c.root; old.removeFromParent(); disposeTree(old) } // play as someone else: the old body goes
    scene.add(c.root)
    this.model = model
    this.c = c
    this.body = new Body(c)
    this.body.play('Idle_Loop', 0)
  }

  update(dt: number, p: FpsPlayer): void {
    if (!this.c || !this.body) return
    this.c.root.position.copy(p.pos)
    const moving = p.speed > 0.3
    const want = this.face ?? (moving ? Math.atan2(p.move.vx, p.move.vz) : this.heading)
    let d = want - this.heading
    d = Math.atan2(Math.sin(d), Math.cos(d))
    this.heading += d * Math.min(1, dt * (this.face !== null ? 16 : 9))
    this.c.root.rotation.y = this.heading
    this.busy = Math.max(0, this.busy - dt)
    const s = strideFor(p.speed, p.sprinting)
    if (this.busy > 0) { /* the swing plays out */ }
    else if (s) playStride(this.body, s.clip, 0.2, s.ts)
    else this.body.play('Idle_Loop', 0.25)
    this.body.update(dt)
    breathe(this.body, dt)
    footToGround(this.body, FLAT) // Realism stage 15 (A2): toes roll instead of going through the floor
    // Realism stage 15 (A1 hands): fists in a swing, the right hand round a grip and the left ready when aiming,
    // half-closed running, a loose natural curl otherwise (the clips clench both hands all the time)
    const right = this.busy > 0 ? 'fist' : this.face !== null ? 'trigger' : s && p.speed > 2.4 ? 'loose' : 'relaxed'
    const left = this.busy > 0 ? 'fist' : this.face !== null ? 'loose' : s && p.speed > 2.4 ? 'loose' : 'relaxed'
    poseHands(this.body, dt, 0, left, right)
  }

  /** Place the camera behind the shoulder; `blockers` (walls) pull it in so it never ends up inside one. */
  camera(cam: THREE.PerspectiveCamera, p: FpsPlayer, blockers: readonly Box[] = []): void {
    const yaw = p.yaw, pitch = THREE.MathUtils.clamp(p.pitch, -0.9, 0.7)
    const back = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw))
    const pivot = new THREE.Vector3(p.pos.x, p.pos.y + (p.crouching ? SURVIVOR.camUp - 0.45 : SURVIVOR.camUp), p.pos.z)
    const portrait = cam.aspect < 1 // a phone held upright sees little to the sides: pull back, nearer the middle
    const want = new THREE.Vector3().copy(pivot).addScaledVector(back, portrait ? SURVIVOR.portraitBack : SURVIVOR.camBack).addScaledVector(right, portrait ? SURVIVOR.portraitRight : SURVIVOR.camRight)
    const k = clearShare(pivot, want, blockers)
    cam.position.copy(pivot).lerp(want, k)
    if (cam.position.y < 0.3) cam.position.y = 0.3
    cam.rotation.order = 'YXZ'
    cam.rotation.set(pitch, yaw, 0)
    if (Math.abs(cam.fov - SURVIVOR.fov) > 0.01) { cam.fov = SURVIVOR.fov; cam.updateProjectionMatrix() }
  }
}

