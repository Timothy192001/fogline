// Muzzle discipline for the flashlight partner. A round leaves along the
// lens, so standing in the middle of the picture is standing in the way.
// Metres and seconds. No three import, so node can test it.
interface Vec { x: number; y: number; z: number }
interface Threat { root: { visible: boolean; position: { x: number; z: number } }; alive: boolean }

export const DUCK = {
  enter: 0.4, // the line of fire passes this close to their spine
  leave: 0.6, // and must open to this before they trust it
  near: 0.5, far: 8,
  low: 0.85, high: 2.05, // a line through the shins or over the head can be ignored
  lane: 0.9, // a zombie this close to the line is what you are aiming at
  react: 0.09, // seconds with something to shoot beyond them
  notice: 0.5, // seconds with nothing there: you may only be looking round
  dip: 1.3, // how long they stay low when nothing is there
  clear: 0.3, // seconds of clear line before they stand again
  hips: 0.42, // how far the hips drop
  fold: 0.62, // radians of forward bend through the waist
} as const

/** Where the lens' line passes the partner, on the floor plane and in height. */
function pass(eye: Vec, way: Vec, at: { x: number; z: number }, floor: number) {
  const flat = Math.hypot(way.x, way.z)
  if (flat < 0.2) return null // straight up or down
  const x = way.x / flat, z = way.z / flat
  const dx = at.x - eye.x, dz = at.z - eye.z
  const ahead = dx * x + dz * z
  return { ahead, across: Math.abs(dx * z - dz * x), height: eye.y - floor + ahead * way.y / flat }
}

export class PartnerDuck {
  /** 0 standing, 1 all the way under the line. */
  amount = 0
  private rate = 0
  private covered = false
  private inLine = 0
  private clear = Infinity
  private low = 0
  private down = false
  private warned = false

  /** Returns what to call on the frame they react: `under` with a target
   * beyond them, `muzzle` when it is only them in your sights. */
  update(dt: number, eye: Vec, way: Vec, mate: { x: number; z: number }, floor: number,
    threats: readonly Threat[], hold = false): 'under' | 'muzzle' | undefined {
    if (dt <= 0) return
    const line = hold ? null : pass(eye, way, mate, floor)
    const slack = this.covered ? DUCK.leave : DUCK.enter
    this.covered = !!line && line.ahead > DUCK.near && line.ahead < DUCK.far && line.across < slack
      && line.height > DUCK.low && line.height < DUCK.high
    const target = this.covered && threats.some(({ alive, root }) => {
      if (!alive || !root.visible) return false
      const beyond = pass(eye, way, root.position, floor)
      return !!beyond && beyond.ahead > line!.ahead && beyond.across < DUCK.lane
    })

    let call: 'under' | 'muzzle' | undefined
    if (this.covered) {
      this.clear = 0
      this.inLine += dt
    } else {
      this.clear += dt
      if (this.clear >= DUCK.clear) this.inLine = 0
      // Long enough that a glance away and back doesn't earn a second dip.
      if (this.clear >= 1) this.warned = false
    }
    if (target && this.inLine >= DUCK.react) {
      if (!this.down) call = 'under'
      this.down = this.warned = true
      this.low = 0
    } else if (this.covered && !this.down && !this.warned && this.inLine >= DUCK.notice) {
      call = 'muzzle'
      this.down = this.warned = true
      this.low = 0
    } else if (this.down) {
      this.low += dt
      if (this.clear >= DUCK.clear || (this.covered && this.low >= DUCK.dip)) this.down = false
    }

    // Exact critically damped step: they drop at once and rise with care.
    const want = this.down ? 1 : 0, speed = this.down ? 15 : 6.5
    const gap = this.amount - want, b = this.rate + speed * gap, decay = Math.exp(-speed * dt)
    this.amount = want + (gap + b * dt) * decay
    this.rate = (this.rate - speed * b * dt) * decay
    if (!this.down && this.amount < 1e-3) this.amount = this.rate = 0
    return call
  }
}
