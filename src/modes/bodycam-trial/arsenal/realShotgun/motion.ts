// Spread is the cone half-angle in radians. Falloff distances are metres.
// The switcher measures each pellet in units of one pistol torso hit.
export const spec = {
  capacity: 6, interval: 0.85, reloadTime: 2.4, pellets: 8, spread: 0.056,
  damage: 0.62, falloffStart: 3, falloffEnd: 13, minDamageScale: 0.18,
} as const

const clamp = (n: number) => Math.min(1, Math.max(0, n))
function ramp(time: number, start: number, end: number) {
  const x = clamp((time - start) / (end - start))
  return x * x * (3 - 2 * x)
}

export const travel = 0.087
export const ejectTime = 0.333

function cycle(t: number) {
  return ramp(t, 0, 0.16) - ramp(t, 0.213, 0.405)
}

// Reuse the same sample for the whole lifetime of a rig. All tracks are
// absolute so a slow frame can cross a latch or an entire shell insertion.
export function createMotion(reduced = false) {
  let fired = Infinity, loading = Infinity, start = 0, count = 0
  const weight = reduced ? 0.26 : 1
  const f = {
    recoil: 0, flash: 0, pump: 0, ejectAge: Infinity, roll: 0,
    release: 0, reach: 0, lift: 0, push: 0, shell: false, inserted: 0,
  }
  function reset() {
    fired = loading = Infinity
    start = count = 0
  }
  function shot() {
    if (fired < spec.interval - 0.08) return
    fired = 0
    loading = Infinity
    count = 0
  }
  function reload(ammo: number) {
    if (loading < spec.reloadTime || ammo >= spec.capacity) return
    count = spec.capacity - Math.max(0, Math.floor(ammo))
    // Allow the last fired round to clear even on an immediate reload.
    start = Math.max(0, 0.62 - fired)
    loading = 0
  }
  function advance(dt: number) {
    // On a slow phone the first update can span 75 ms, nearly the whole
    // flash. Sample that first exposure halfway through the frame.
    const flashTime = fired === 0 && dt < 0.082 ? dt * 0.5 : fired + dt
    fired += dt
    loading += dt
    const dry = count === spec.capacity
    const end = dry ? 1.82 : 2.12
    const ready = start + 0.26
    const progress = count * clamp((loading - ready) / (end - ready))
    const phase = progress - Math.floor(progress)
    const back = ramp(loading, end, end + 0.22)
    f.release = ramp(loading, start, ready) - back
    f.roll = ramp(loading, start, ready + 0.025) - ramp(loading, end, end + 0.27)
    f.reach = (ramp(phase, 0.02, 0.42) - ramp(phase, 0.74, 1)) * f.release
    f.lift = ramp(phase, 0.34, 0.54) - ramp(phase, 0.76, 0.89)
    f.push = ramp(phase, 0.5, 0.73) - ramp(phase, 0.81, 1)
    f.shell = loading >= ready && loading < end && phase < 0.74
    f.inserted = Math.floor(progress) + Number(phase >= 0.73)
    f.pump = travel * Math.max(cycle(fired - 0.207), dry ? cycle((loading - 2.04) * 1.18) : 0)
    f.ejectAge = fired - ejectTime
    f.flash = (1 - ramp(flashTime, 0.018, 0.082)) * (reduced ? 0.38 : 1)
    f.recoil = weight * (ramp(fired, 0, 0.051) - ramp(fired, 0.051, 0.245)
      - 0.12 * (ramp(fired, 0.186, 0.275) - ramp(fired, 0.275, 0.43)))
    return f
  }
  return { reset, shot, reload, advance }
}
