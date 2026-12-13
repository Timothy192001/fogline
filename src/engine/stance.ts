// Stance: standing, crouched or prone, and the slide (sprint, then crouch). Plain code, no DOM, tested.
// input.ts feeds it the crouch button (and the prone key) each frame; fps.ts moves the body to match.
//
//   tap crouch           stand <-> crouch (from crouch it stands when you let go, so a hold can go prone)
//   hold crouch          prone, after STANCE.holdProne seconds (keyboard C / Ctrl, controller B, phone ▾)
//   prone key (Z)        straight down to prone, or back up to standing
//   crouch at a sprint   a slide: the run carries you low along the ground and ends in a crouch
//   jump while prone     up to a crouch (no jump); sprinting forward gets you all the way up
//   jump in a slide      up and jumping, keeping the speed

export type Pose = 'stand' | 'crouch' | 'prone'

export const STANCE = {
  /** Seconds the crouch button is held before you drop prone. */
  holdProne: 0.45,
}

export interface StanceIn {
  /** The crouch button went down this frame. */
  crouchEdge: boolean
  /** The crouch button is held. */
  crouchHeld: boolean
  /** The prone key went down this frame. */
  proneEdge: boolean
  /** Jump went down this frame. */
  jumpEdge: boolean
  /** Running forward (sprint held, pushing forward). */
  sprinting: boolean
}

export interface StanceOut {
  pose: Pose
  /** Start a slide this frame. */
  slide: boolean
  /** The jump press was spent getting up (the body must not also jump). */
  ateJump: boolean
}

export class Stance {
  pose: Pose = 'stand'
  /** How long the crouch button has been held (−1: not held, or the hold is used up). */
  private holdT = -1
  /** The press that started this hold should stand you up on release (it began crouched). */
  private standOnRelease = false
  /** Slid: still holding run from before the slide, which must not stand you straight back up. */
  private slideLock = false

  set(p: Pose): void { this.pose = p; this.holdT = -1; this.standOnRelease = false; this.slideLock = false }

  step(dt: number, i: StanceIn): StanceOut {
    let slide = false, ateJump = false
    if (i.crouchEdge) {
      if (i.sprinting && this.pose === 'stand') {
        // crouch at a run: slide, and don't count this press towards going prone
        slide = true
        this.slideLock = true
        this.pose = 'crouch'
        this.holdT = -1
        this.standOnRelease = false
      } else if (this.pose === 'prone') {
        this.pose = 'crouch'
        this.holdT = -1
      } else {
        this.holdT = 0
        this.standOnRelease = this.pose === 'crouch'
        if (this.pose === 'stand') this.pose = 'crouch'
      }
    } else if (this.holdT >= 0) {
      if (!i.crouchHeld) {
        if (this.standOnRelease) this.pose = 'stand'
        this.holdT = -1
      } else {
        this.holdT += dt
        if (this.holdT >= STANCE.holdProne) { this.pose = 'prone'; this.holdT = -1 }
      }
    }
    if (i.proneEdge) { this.pose = this.pose === 'prone' ? 'stand' : 'prone'; this.holdT = -1 }
    if (i.jumpEdge && this.pose === 'prone') { this.pose = 'crouch'; ateJump = true }
    // jumping out of a slide: up and away with the speed (the jump goes through)
    else if (i.jumpEdge && this.slideLock && this.pose === 'crouch') this.pose = 'stand'
    // running gets you up (as crouch always did), once the run held through a slide is let go
    if (!i.sprinting) this.slideLock = false
    if (i.sprinting && !this.slideLock && this.pose !== 'stand') { this.pose = 'stand'; this.holdT = -1 }
    return { pose: this.pose, slide, ateJump }
  }
}
