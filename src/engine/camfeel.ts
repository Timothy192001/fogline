// Third-person camera feel (movement plan step 2.8): the small things that make the over-the-shoulder
// camera feel carried by a person rather than bolted to the player.
//  - lag: the camera trails a little behind when you set off and catches up when you stop;
//  - run bob: a soft up-down / side-side with each stride (smaller than first person: it's a camera
//    operator's walk, not your own head);
//  - landing dip: the camera sinks with you after a drop and springs back;
//  - shake: when a shell lands near, the camera's position jolts too (the rotation shake is already
//    done by FpsPlayer.applyCamera);
//  - aim ease: going in and out of the aim follows an S-curve instead of a straight blend.
// Sound chat file, written for the Characters chat's third.ts. Pure maths: no scene, no imports
// beyond three. How to use (in ThirdPerson.update, before the camera's wall check):
//   const off = this.feel.update(dt, { vx, vz, grounded, stride, landDip, aimK: k, trauma })
//   pivot.add(off)          // move the pivot before testing for walls, so the camera never ends up inside one
//   k = easeAim(k)          // optional: S-curve the aim blend for fov / distance / shoulder
import * as THREE from 'three'

/** Tuning, all in one place. */
export const CAMFEEL = {
  /** How far behind the camera trails, in seconds of movement (0.08 s at 5 m/s = 0.4 m). */
  lag: 0.08,
  /** Most it may trail (m), so a sprint doesn't leave the player small on screen. */
  maxLag: 0.35,
  /** How fast the trailing catches up (per second). */
  lagRate: 5,
  /** Run bob: up-down (m) and side-side (m) at a jog; scaled by speed, smaller when aiming. */
  bobUp: 0.025,
  bobSide: 0.015,
  /** Strides per metre is decided by the player's `stride` counter; this many bobs per metre. */
  bobPerMetre: 0.75,
  /** Landing dip follows the player's landDip, scaled (the body is on screen, so less than first person). */
  dip: 0.6,
  /** Position shake (m) at full trauma. */
  shake: 0.06,
  /** Below this speed the bob fades out (m/s). */
  bobFrom: 0.4,
}

export interface CamFeelIn {
  /** Player's ground velocity (m/s). */
  vx: number
  vz: number
  grounded: boolean
  /** Distance walked so far (m), FpsPlayer.stride. */
  stride: number
  /** Landing dip (m), FpsPlayer's landDip if it's exposed; 0 otherwise. */
  landDip?: number
  /** 0..1, how far into the aim. */
  aimK?: number
  /** 0..1 shake level (FpsPlayer.trauma if exposed). */
  trauma?: number
}

export class CamFeel {
  private lag = new THREE.Vector3()
  private out = new THREE.Vector3()
  private t = 0

  /** The offset (m, world space) to add to the camera pivot this frame. */
  update(dt: number, s: CamFeelIn): THREE.Vector3 {
    const C = CAMFEEL
    this.t += dt
    const aim = s.aimK ?? 0
    // trail: aim for "where the player was `lag` seconds ago", capped, eased in and out
    const wx = -s.vx * C.lag, wz = -s.vz * C.lag
    const m = Math.hypot(wx, wz)
    const cap = m > C.maxLag ? C.maxLag / m : 1
    const k = 1 - Math.exp(-dt * C.lagRate)
    const lagScale = 1 - aim * 0.7 // aiming wants a steady camera
    this.lag.x += (wx * cap * lagScale - this.lag.x) * k
    this.lag.z += (wz * cap * lagScale - this.lag.z) * k
    this.lag.y = 0
    // bob with the stride (only on the ground and when actually moving)
    const speed = Math.hypot(s.vx, s.vz)
    const moving = s.grounded ? THREE.MathUtils.smoothstep(speed, C.bobFrom, 2.5) * (1 - aim * 0.75) : 0
    const ph = s.stride * C.bobPerMetre * Math.PI * 2
    const up = Math.abs(Math.sin(ph)) * C.bobUp * moving
    const side = Math.sin(ph) * C.bobSide * moving
    // side is across the direction of travel
    const nx = speed > 0.01 ? -s.vz / speed : 0, nz = speed > 0.01 ? s.vx / speed : 0
    // shake: three unrelated wobbles, squared so small trauma barely shows
    const tr = (s.trauma ?? 0) ** 2 * C.shake
    const sx = Math.sin(this.t * 43 + 1.3) * tr, sy = Math.sin(this.t * 37 + 0.4) * tr, sz = Math.sin(this.t * 51 + 2.1) * tr
    this.out.set(this.lag.x + nx * side + sx, up - (s.landDip ?? 0) * C.dip + sy, this.lag.z + nz * side + sz)
    return this.out
  }

  /** Forget the trail (after a teleport / respawn). */
  reset(): void {
    this.lag.set(0, 0, 0)
  }
}

/** S-curve for the aim blend: slow to leave, quick through the middle, gentle to arrive. */
export function easeAim(k: number): number {
  const x = THREE.MathUtils.clamp(k, 0, 1)
  return x * x * (3 - 2 * x)
}
