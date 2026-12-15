// Animating a loaded character: plays the shared animation clips through an AnimationMixer with
// cross-fades, and lets game code bend bones on top afterwards (aim arms, tilt the head, lean).
// Same job as Elemental Bastions' captain animator, without the sword-fighting state machine.
import * as THREE from 'three'
import type { Character } from './character.ts'

/** Locomotion loops whose stride phase carries across a cross-fade (Realism stage 14). */
const GAIT = /(Walk|Jog|Sprint|Run|Crawl)[A-Za-z_]*Loop|^(Walk_Forward|Run_Sprint|Crouch_Walk|Prone_Crawl|Zombie_Shamble|Zombie_Run|Zombie_Crawl)$/ // + the WW moves (wwmoves.ts)

export class Body {
  readonly mixer: THREE.AnimationMixer
  private actions = new Map<string, THREE.AnimationAction>()
  current = ''
  private _q = new THREE.Quaternion()
  private _q2 = new THREE.Quaternion()
  private _v = new THREE.Vector3()
  private _w = new THREE.Vector3()
  private _d = new THREE.Vector3()

  constructor(readonly c: Character) {
    this.mixer = new THREE.AnimationMixer(c.model)
  }

  action(name: string): THREE.AnimationAction | null {
    let a = this.actions.get(name)
    if (!a) {
      const clip = this.c.clips.get(name)
      if (!clip) return null
      a = this.mixer.clipAction(clip)
      this.actions.set(name, a)
    }
    return a
  }

  /** Cross-fade to a looping clip (no-op if already playing). */
  play(name: string, fade = 0.25, speed = 1): void {
    const a = this.action(name)
    if (!a) return
    speed *= this.c.rate?.get(name) ?? 1 // clip aliases (WW2 zombies): the stand-in clip's own ground speed
    // Realism stage 14: a new speed eases in over ~0.2 s (update()) instead of snapping the stride rate
    this.speedWant.set(a, speed)
    if (this.current === name) return
    const prev = this.current ? this.actions.get(this.current) : null
    a.reset().setEffectiveWeight(1).play()
    a.timeScale = speed
    // Realism stage 14: walk / jog / sprint loops keep the stride phase across the cross-fade, so the feet don't
    // swap mid-step (the old random start made a foot jump on every gait change); anything else starts de-synced
    if (prev && prev.loop === THREE.LoopRepeat && GAIT.test(name) && GAIT.test(this.current)) {
      const pd = prev.getClip().duration
      a.time = ((prev.time % pd) / pd) * a.getClip().duration
    } else a.time = Math.random() * a.getClip().duration // de-sync crowds
    if (prev) a.crossFadeFrom(prev, fade, false)
    this.current = name
  }

  private speedWant = new Map<THREE.AnimationAction, number>()

  /** Play a clip once and hold its last frame (deaths). */
  playOnce(name: string, fade = 0.15, speed = 1): void {
    const a = this.action(name)
    if (!a) return
    speed *= this.c.rate?.get(name) ?? 1
    const prev = this.current ? this.actions.get(this.current) : null
    a.reset().setLoop(THREE.LoopOnce, 1)
    a.clampWhenFinished = true
    a.timeScale = speed
    this.speedWant.delete(a)
    a.play()
    if (prev) a.crossFadeFrom(prev, fade, false)
    this.current = name
  }

  update(dt: number): void {
    // undo last frame's extra bends first: the mixer only rewrites a bone when its animated value changes, so a
    // bone the clips hold still (spine_01) or any bone on a dt = 0 frame would otherwise keep adding them up
    for (const b of this.bent) b.quaternion.copy(this.unbent.get(b)!)
    this.bent.length = 0
    if (dt > 0) for (const [a, want] of this.speedWant) {
      const k = Math.min(1, dt * 10)
      a.timeScale += (want - a.timeScale) * k
      if (Math.abs(want - a.timeScale) < 1e-3) { a.timeScale = want; this.speedWant.delete(a) }
    }
    this.mixer.update(dt)
    this.c.model.updateMatrixWorld(true)
  }

  private bent: THREE.Bone[] = []
  private unbent = new Map<THREE.Bone, THREE.Quaternion>()
  /** Remember a bone's animated rotation before it is bent this frame. */
  private keep(b: THREE.Bone): void {
    if (this.bent.includes(b)) return
    this.bent.push(b)
    const q = this.unbent.get(b)
    if (q) q.copy(b.quaternion)
    else this.unbent.set(b, b.quaternion.clone())
  }

  /** Set a bone's local rotation for this frame only (undone before the next mixer update, like aim / twist). */
  setLocal(b: THREE.Bone, q: THREE.Quaternion): void {
    this.keep(b)
    b.quaternion.copy(q)
  }

  bone(name: string): THREE.Bone | undefined {
    return this.c.bones.get(name)
  }

  /**
   * Turn `bone` so the line from it to `child` points along `dir` (world space), blended by `w`.
   * Call parents before children; updates the matrices it touches.
   */
  aim(boneName: string, childName: string, dir: THREE.Vector3, w = 1): void {
    const b = this.bone(boneName), ch = this.bone(childName)
    if (!b || !ch || w <= 0) return
    this.keep(b)
    const from = b.getWorldPosition(this._v)
    const cur = ch.getWorldPosition(this._w).sub(from).normalize()
    const delta = this._q.setFromUnitVectors(cur, this._d.copy(dir).normalize())
    if (w < 1) delta.slerp(this._q2.identity(), 1 - w)
    // world rotation of the bone, turned by delta, back into the parent's space
    const world = b.getWorldQuaternion(this._q2)
    world.premultiply(delta)
    const parentQ = b.parent ? b.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion()
    b.quaternion.copy(parentQ.invert().multiply(world))
    b.updateMatrixWorld(true)
  }

  /** Extra rotation of a bone around a world axis (radians). */
  twist(boneName: string, axis: THREE.Vector3, angle: number): void {
    const b = this.bone(boneName)
    if (!b || angle === 0) return
    this.keep(b)
    const world = b.getWorldQuaternion(this._q2)
    world.premultiply(this._q.setFromAxisAngle(axis, angle))
    const parentQ = b.parent ? b.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion()
    b.quaternion.copy(parentQ.invert().multiply(world))
    b.updateMatrixWorld(true)
  }
}
