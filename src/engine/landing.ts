// Jumps and landings for a third-person body (movement plan step 2.4).
//  - take-off: the jump clip's crouch-and-spring start (sped up: our jump is a hop in full kit);
//  - in the air: the airborne clip, also when stepping off the fire step or into the trench;
//  - landing: the knees take it. A soft landing is a quick dip that doesn't interrupt walking; a hard
//    one (a big drop) plays the landing clip, sinks deeper, tips the body forward and holds it a moment.
// Sound chat file, written for the Characters chat's third.ts. It only decides; third.ts applies it:
//   const j = this.jump.update(dt, { grounded: p.move.grounded, jumped: p.move.jumped, landed: p.move.landed,
//                                    landImpact: p.move.landImpact, speed })
//   if (j.clip) (j.once ? b.playOnce(j.clip, j.fade, j.speed) : b.play(j.clip, j.fade, j.speed))
//   (once = true only on the first frame; after that the same name comes back with once = false, and
//    Body.play is a no-op for the clip already playing, so nothing restarts)
//   else ...the normal walk / jog / idle choice...
//   c.model.position.y += j.sink;  c.model.rotation.x += j.pitch
// (`jumped` / `landed` are true for one movement step, so call this every frame right after the move.)
import * as THREE from 'three'

/** Tuning, all in one place. */
export const JUMP = {
  /** Take-off clip speed (the clip's crouch is long for a soldier's small hop). */
  startSpeed: 1.8,
  /** How long the take-off owns the body before the airborne clip (s). */
  startTime: 0.22,
  /** Airborne this long without a jump (stepping off something) before the body shows it (s). */
  fallAfter: 0.18,
  /** landImpact (0..1) at or above which a landing counts as hard. */
  hard: 0.55,
  /** Soft landing: deepest sink (m) and forward tip (radians) at impact 0.5. */
  softSink: 0.09,
  softTip: 0.05,
  /** Hard landing: deepest sink (m), forward tip (radians) and how long the body is held (s). */
  hardSink: 0.2,
  hardTip: 0.16,
  hardHold: 0.42,
  /** Spring that brings the sink back up: stiffness and damping. */
  stiff: 90,
  damp: 13,
}

export interface JumpIn {
  grounded: boolean
  /** True on the step the jump started. */
  jumped: boolean
  /** True on the step the feet touched down. */
  landed: boolean
  /** 0..1 how hard the landing was (MoveState.landImpact). */
  landImpact: number
  /** Ground speed (m/s). */
  speed: number
}

export interface JumpOut {
  /** A clip to play instead of the locomotion choice, or null to carry on as normal. */
  clip: string | null
  once: boolean
  fade: number
  speed: number
  /** Add to the model's height (m, negative = sink). */
  sink: number
  /** Add to the model's forward tip (radians). */
  pitch: number
  /** 0..1 while a hard landing holds the body (third.ts may slow turning / aiming with it). */
  stagger: number
}

export class JumpFeel {
  private air = 0
  private fromJump = false
  /** The clip that owns the body right now, and for how much longer (s). */
  private own: string | null = null
  private ownT = 0
  private hard = 0
  private y = 0 // spring position (sink depth, positive = down)
  private v = 0
  private tip = 0
  private out: JumpOut = { clip: null, once: false, fade: 0.1, speed: 1, sink: 0, pitch: 0, stagger: 0 }

  /** Start a clip that plays once (returned with once = true this frame only, then held by name). */
  private start(o: JumpOut, clip: string, time: number, speed: number, fade: number): void {
    this.own = clip; this.ownT = time
    o.clip = clip; o.once = true; o.speed = speed; o.fade = fade
  }

  update(dt: number, s: JumpIn): JumpOut {
    const J = JUMP, o = this.out
    o.clip = null; o.once = false; o.fade = 0.1; o.speed = 1
    this.ownT -= dt
    if (this.ownT <= 0) this.own = null
    if (s.jumped) {
      this.fromJump = true
      this.air = 0
      this.v -= 0.6 // a push down into the take-off, then the spring brings it up
      this.start(o, 'Jump_Start', J.startTime, J.startSpeed, 0.06)
    } else if (!s.grounded) {
      this.air += dt
      if (!this.own && (this.fromJump || this.air > J.fallAfter)) { o.clip = 'Jump_Loop'; o.fade = 0.15 }
    }
    if (s.landed) {
      const impact = THREE.MathUtils.clamp(s.landImpact, 0, 1)
      const wasAir = this.fromJump || this.air > J.fallAfter
      this.fromJump = false
      this.air = 0
      this.own = null
      if (impact >= J.hard) {
        this.hard = J.hardHold
        this.v += J.hardSink * Math.sqrt(J.stiff) * 2.6
        this.tip = J.hardTip
        this.start(o, 'Jump_Land', J.hardHold, 1.2, 0.05)
      } else if (wasAir) {
        const k = Math.max(0.35, impact / 0.5)
        this.v += J.softSink * k * Math.sqrt(J.stiff) * 2.6
        this.tip = Math.max(this.tip, J.softTip * k)
        // standing still: a short landing clip; on the move: just the dip, the legs keep walking
        if (s.speed < 1) this.start(o, 'Jump_Land', 0.22, 1.6, 0.05)
      }
    }
    // a clip already started keeps the body (named again without restarting it)
    if (!o.clip && this.own) o.clip = this.own
    this.hard = Math.max(0, this.hard - dt)
    // sink spring: impulses push it down, it comes back up with a little overshoot
    this.v += (-J.stiff * this.y - J.damp * this.v) * dt
    this.y += this.v * dt
    if (this.y < -0.05) { this.y = -0.05; this.v = Math.max(0, this.v) }
    this.tip *= Math.exp(-dt * (this.hard > 0 ? 2 : 7))
    o.sink = -Math.max(0, this.y)
    o.pitch = this.tip
    o.stagger = this.hard / J.hardHold
    return o
  }
}
