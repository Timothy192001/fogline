// Bodycam Trial zombies: procedural pose from a brain. Pure (no three, no DOM).
//
// Layers, all additive Euler offsets on the rig in zombieRig.ts:
//   hunch      forward-pitched spine, head thrust out and tipped up, arms hanging loose, knees bent
//   shamble    uneven lurching gait: one leg drags with its toes scraping, hips drop over the bad leg
//   burst      deep forward lean, high knees, arms flailing on noise, head locked on the target
//   windup     the coil: crouch, shoulders hitch, head snaps
//   stagger    the stumble after a burst
//   attack     reach up and swipe down and in
//   twitch     erratic snapping channels (head, shoulders, chest) from the brain's stiff springs
//   flinch     hit reaction springs, written instantly by hitBrain so the very next frame shows it
import { B, type Pose } from './zombieRig.ts'
import { F, type Brain } from './zombieBrain.ts'

const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Layer weights the pose uses, exported for tests. */
export function gaitWeights(speed: number) {
  const run = smooth(1.2, 3.0, speed)
  const walk = clamp(speed / 0.45, 0, 1) * (1 - run)
  return { walk, run }
}

export function zombiePose(b: Brain, out: Pose): Pose {
  const R = out.rot
  R.fill(0)
  out.hips[0] = out.hips[1] = out.hips[2] = 0
  const add = (bone: number, x: number, y: number, z: number) => {
    R[bone * 3] += x
    R[bone * 3 + 1] += y
    R[bone * 3 + 2] += z
  }
  const q = b.quirk, H = q.hunch, t = b.t
  const phi = b.gait * Math.PI * 2
  const c = Math.cos(phi), s = Math.sin(phi)
  const { walk, run } = gaitWeights(b.mode === 'dead' ? 0 : b.speed)

  // Hunch, read from the chest-height camera too: the trunk pitched ~0.7 rad, the neck hanging forward so
  // the head sits low between the shoulders with the face tipped up at you, arms hanging a touch out and forward,
  // near-plumb from a pitched chest
  // with bent elbows and curled claws, a wide bent-kneed stance.
  add(B.hips, 0.12 * H, 0, 0)
  add(B.spine, 0.26 * H, 0, 0)
  add(B.chest, 0.3 * H, 0, 0)
  add(B.neck, 0.42 * H, 0, 0)
  add(B.head, -0.86 * H, 0, q.lean)
  out.hips[1] -= 0.06 + 0.015 * H
  for (const side of [1, -1]) {
    const L = side === 1
    const ua = L ? B.upperArmL : B.upperArmR, fa = L ? B.foreArmL : B.foreArmR, hd = L ? B.handL : B.handR
    const th = L ? B.thighL : B.thighR, sh = L ? B.shinL : B.shinR, ft = L ? B.footL : B.footR
    const dragged = side === q.drag
    // (No yaw on the upper arm: with XYZ order it would swing the elbow bend out sideways.)
    add(ua, -0.68 * H * 0.9 - 0.1, 0, side * 0.2)
    add(fa, -0.5, side * 0.15, 0)
    add(hd, -0.3, 0, -side * 0.15)
    add(th, -0.12 * H - 0.3, 0, side * 0.1)
    add(sh, 0.58, 0, 0)
    add(ft, -0.28, 0, -side * 0.08) // flat: hips + thigh + shin pitch sum to 0.28

    // Shamble: a leg's forward position is -cos(phi)*side, so it swings through while sin(phi)*side > 0
    // (the brain stalls the body while the dragged one does).
    const swing = s * side, ahead = -c * side
    const amp = dragged ? 0.2 : 0.42
    add(th, -amp * ahead * walk, 0, 0)
    add(sh, (dragged ? 0.1 : 0.55) * Math.max(0, swing) * walk, 0, 0)
    add(ft, (dragged ? 0.38 : -0.1 * Math.max(0, swing)) * walk, 0, 0)
    // Arms dangle against the legs with a late, floppy follow-through.
    add(ua, 0.16 * Math.cos(phi - 0.6) * side * walk, 0, 0)
    add(fa, -0.14 * Math.max(0, Math.sin(phi - 1.2) * side) * walk, 0, 0)

    // Burst: high knees, arms pumping wildly off-beat, elbows flapping out.
    const n1 = Math.sin(t * 13.1 + q.phase * side) * 0.6 + Math.sin(t * 7.7 + q.phase * 1.7 + side) * 0.4
    const n2 = Math.sin(t * 11.3 + q.phase * 2.3 - side) * 0.5 + Math.sin(t * 5.3 + side * 2) * 0.5
    add(th, run * (-0.88 * ahead - 0.25), 0, 0)
    add(sh, run * (0.3 + 1.3 * Math.max(0, swing)), 0, 0)
    add(ft, run * (-0.15 + 0.35 * Math.max(0, -swing)), 0, 0)
    add(ua, run * (-0.3 + 0.8 * c * side + 0.4 * n1), 0, side * run * (0.3 + 0.35 * Math.abs(Math.sin(phi + 0.7 * side)) + 0.25 * n2))
    add(fa, run * (-0.5 - 0.5 * Math.max(0, Math.sin(phi * side + 1)) + 0.35 * n2), 0, 0)
    add(hd, run * 0.45 * n1, 0, 0)
  }
  // Shamble body: limp drop over the bad leg, counter-twist, heavy lurch on the dragging step, lolling head.
  const dragStep = Math.max(0, s * q.drag)
  out.hips[1] += walk * (0.025 * (1 - Math.abs(c)) - 0.015 - 0.03 * Math.max(0, -s * q.drag))
  add(B.hips, 0, 0.14 * c * walk, (0.06 * c + 0.06 * q.drag * dragStep) * walk)
  add(B.spine, 0, -0.06 * c * walk, -0.04 * c * walk)
  add(B.chest, 0.1 * dragStep * walk, -0.1 * c * walk, 0.07 * c * walk)
  add(B.neck, 0.06 * Math.abs(s) * walk, 0, 0)
  add(B.head, 0, 0, 0.1 * Math.cos(phi + 0.9) * walk)

  // Burst body: thrown forward, head up and fixed.
  out.hips[1] += run * (0.05 * Math.abs(s) - 0.05)
  add(B.hips, 0.05 * run, 0.2 * c * run, 0)
  add(B.spine, 0.18 * run, -0.08 * c * run, 0)
  add(B.chest, 0.18 * run, -0.22 * c * run, 0.06 * Math.sin(t * 9 + q.phase) * run)
  add(B.neck, -0.25 * run, 0, 0)
  add(B.head, -0.12 * run, 0, -q.lean * 0.6 * run)

  switch (b.mode) {
    case 'idle': {
      add(B.chest, 0.04 * Math.sin(t * 1.3 + q.phase), 0.08 * Math.sin(t * 0.21 + q.phase), 0)
      add(B.head, 0.06 * Math.sin(t * 0.7), 0, 0.22 * Math.sin(t * 0.37 + q.phase))
      add(B.hips, 0, 0, 0.04 * Math.sin(t * 0.5 + q.phase))
      break
    }
    case 'windup': {
      const k = smooth(0, 0.06, b.modeTime)
      out.hips[1] -= 0.07 * k
      add(B.spine, 0.18 * k, 0, 0)
      add(B.chest, 0.14 * k, 0, 0)
      add(B.neck, -0.22 * k, 0, 0)
      add(B.head, -0.1 * k, 0, 0)
      for (const side of [1, -1]) {
        add(side === 1 ? B.upperArmL : B.upperArmR, -0.25 * k, 0, side * 0.32 * k)
        add(side === 1 ? B.foreArmL : B.foreArmR, -0.3 * k, 0, 0)
        add(side === 1 ? B.thighL : B.thighR, -0.3 * k, 0, 0)
        add(side === 1 ? B.shinL : B.shinR, 0.4 * k, 0, 0)
      }
      break
    }
    case 'stagger': {
      const k = 1 - smooth(0, b.modeLength, b.modeTime)
      const w = Math.sin(b.modeTime * 13 + q.phase)
      add(B.spine, 0.12 * k, 0, 0.16 * w * k)
      add(B.chest, 0.22 * k, 0.1 * w * k, 0)
      add(B.head, 0.15 * k, 0, -0.2 * w * k)
      add(q.drag === 1 ? B.shinL : B.shinR, 0.45 * k, 0, 0)
      out.hips[1] -= 0.05 * k
      break
    }
    case 'attack': {
      const a = b.attack
      const raise = smooth(0, 0.35, a) * (1 - smooth(0.62, 1, a))
      const slash = smooth(0.38, 0.58, a) * (1 - smooth(0.72, 1, a))
      add(B.spine, 0.08 * slash - 0.06 * raise, 0.18 * slash, 0)
      add(B.chest, 0.22 * slash - 0.12 * raise, -0.15 * raise + 0.2 * slash, 0)
      add(B.neck, -0.18 * raise, 0, 0)
      for (const side of [1, -1]) {
        add(side === 1 ? B.upperArmL : B.upperArmR, -1.5 * raise + 0.95 * slash, 0, side * (0.4 * raise - 0.55 * slash))
        add(side === 1 ? B.foreArmL : B.foreArmR, -0.45 * raise + 0.25 * slash, 0, 0)
        add(side === 1 ? B.handL : B.handR, 0.35 * raise - 0.3 * slash, 0, 0)
      }
      break
    }
  }

  // Twitches (erratic snaps).
  const tw = b.twitch
  add(B.neck, 0, tw[0] * 0.3, 0)
  add(B.head, tw[2] * 0.7, tw[0], tw[1])
  add(B.upperArmL, tw[3] * 0.4, 0, tw[3] * 0.8)
  add(B.upperArmR, tw[4] * 0.4, 0, -tw[4] * 0.8)
  add(B.chest, 0, tw[5] * 0.6, tw[5] * 0.15)

  // Hit flinch.
  const f = b.flinch
  add(B.spine, 0.45 * f[F.torsoPitch], 0.4 * f[F.torsoYaw], 0.4 * f[F.torsoRoll])
  add(B.chest, 0.75 * f[F.torsoPitch], f[F.torsoYaw], f[F.torsoRoll])
  add(B.neck, 0.5 * f[F.headPitch], 0.3 * f[F.headYaw], 0)
  add(B.head, 0.8 * f[F.headPitch], f[F.headYaw], 0)
  add(B.upperArmL, 0.9 * f[F.armL], 0, 0.5 * f[F.armL])
  add(B.foreArmL, -0.6 * f[F.armL], 0, 0)
  add(B.upperArmR, 0.9 * f[F.armR], 0, -0.5 * f[F.armR])
  add(B.foreArmR, -0.6 * f[F.armR], 0, 0)
  for (const [th, sh] of [[B.thighL, B.shinL], [B.thighR, B.shinR]]) {
    add(th, -0.5 * f[F.knee], 0, 0)
    add(sh, 0.9 * f[F.knee], 0, 0)
  }
  out.hips[1] -= 0.12 * Math.max(0, f[F.knee])

  add(B.jaw, 0.5 * b.jaw, 0, 0)
  return out
}
