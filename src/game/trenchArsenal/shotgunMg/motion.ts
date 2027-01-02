import type { Quality } from '../../../shared/arsenal/finish.ts'
import type { RecoilSpec } from '../recoil.ts'

// Preserve the base mass and shoulder brace. The feed and bolt contribute a
// short secondary shove and a sustained, damped climb through the shared springs.
export const machineRecoil: Partial<RecoilSpec> = {
  impulse: 13.5, rise: 0.81, roll: 0.055, yaw: 0.038, climb: 0.17, rattle: 0.0031,
}

export function detail(quality: Quality, touch: boolean) {
  const light = touch || quality === 'low' || quality === 'auto'
  return light
    ? { light, round: 12, pan: 32, fins: 8, ribs: 12, vents: 14 }
    : { light, round: 24, pan: 64, fins: 16, ribs: 24, vents: 20 }
}

function ease(t: number) {
  const x = Math.min(1, Math.max(0, t))
  return x * x * (3 - 2 * x)
}

// Input in metres from the view model. No clock of our own, so pausing,
// interrupting a reload and Quick Hands all work on the very same frame.
export const boltTravel = (pumpZ: number) => 0.081 * ease((pumpZ - 0.004) / 0.081)
export const gateLift = (visible: boolean, shellZ: number) => visible ? ease(-shellZ / 0.044) : 0

export const spindleZ = -0.057

// The pan travels a quarter metre to the left during the exchange. On the
// return stroke the handle draws back as the pan locks, then snaps forward
// as the gun rolls upright. Multiple matrix updates per frame must be safe.
export class PanAction {
  private released = false
  charge = 0
  lift = 0
  twist = 0
  x = 0
  z = spindleZ

  step(x: number, visible: boolean, roll: number, equipped: boolean, yaw: number) {
    // The feed well sits forward of the hand anchor. Counter-rotate only
    // this offset so that indexing turns the dish about its own spindle.
    this.x = -spindleZ * Math.sin(yaw)
    this.z = spindleZ * Math.cos(yaw)
    const off = equipped ? ease(-x / 0.25) : 0
    if (off > 0.75 || !visible) this.released = true
    if (!equipped || (off === 0 && Math.abs(roll) < 0.08)) this.released = false
    this.lift = ease(off * 5)
    this.twist = 0.18 * this.lift
    this.charge = this.released && visible
      ? (1 - ease(off / 0.42)) * ease((roll - 0.12) / 0.21) : 0
  }
}
