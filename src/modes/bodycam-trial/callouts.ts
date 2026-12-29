// What comes over the radio as a fight unfolds. The HUD does the captions.
// Metres and seconds. No three import, so node can test it.
export type Callout = 'ahead' | 'running' | 'close' | 'down' | 'dry' | 'hurry' | 'quiet'

interface Call { lines: readonly string[]; /** Higher talks over lower. */ rank: number; /** Seconds before it can be said again. */ rest: number }

export const CALLS: Record<Callout, Call> = {
  ahead: { lines: ['Contact, front.', 'Another one. Down the hall.', 'There. In your light.'], rank: 2, rest: 8 },
  running: { lines: ['It’s running!', 'Here it comes!'], rank: 4, rest: 7 },
  close: { lines: ['Get back!', 'It’s on you. Shoot it!'], rank: 4, rest: 8 },
  down: { lines: ['It’s down.', 'Good hit.', 'That one’s done.'], rank: 2, rest: 3 },
  dry: { lines: ['You’re out. Reload!', 'You’re empty!'], rank: 3, rest: 5 },
  hurry: { lines: ['Hurry. It’s close.', 'Quick. It’s still up.'], rank: 3, rest: 9 },
  quiet: { lines: ['Nothing. Keep moving.', 'Hear that?', 'Take it slow.'], rank: 0, rest: 24 },
}

export const PACE = {
  gap: 1.3, // seconds between lines, unless one talks over another
  stale: 1.8, // a call that could not be made in time is dropped. Longer than the gap.
  silence: 16,
  opening: 5, // the HUD's own radio check, and its first contact call
} as const

interface Report {
  cues: Callout[]
  calm: boolean
  front: boolean
  empty: boolean
}

// Contact and empty-magazine calls are raised only once. A kill is a
// completed event. Other warnings must still be coming from the spotter.
function relevant(cue: Callout, report: Report) {
  switch (cue) {
    case 'ahead': return report.front
    case 'dry': return report.empty
    case 'down': return true
    case 'quiet': return report.calm
    default: return report.cues.includes(cue)
  }
}

export function makeVoice(random: () => number = Math.random) {
  const said = new Map<Callout, { at: number; pick: number }>()
  let time = 0, spoke = 0, rank = -1
  let next: { cue: Callout; at: number } | undefined

  function speak(cue: Callout) {
    const { lines, rank: weight } = CALLS[cue]
    // Never the same words twice running.
    const last = said.get(cue)?.pick
    let pick = Math.floor(random() * (last === undefined ? lines.length : lines.length - 1))
    if (last !== undefined && pick >= last) pick++
    said.set(cue, { at: time, pick })
    spoke = time
    rank = weight
    return lines[pick]
  }

  function say(cue: Callout) {
    const last = said.get(cue)
    if (last && time - last.at < CALLS[cue].rest) return
    if (!next || CALLS[cue].rank >= CALLS[next.cue].rank) next = { cue, at: time }
  }

  return {
    say,
    // Retire an obsolete warning before comparing priorities, or it can
    // still block the lower-ranked confirmation that the zombie is down.
    listen(report: Report | null) {
      if (next && (!report || !relevant(next.cue, report))) next = undefined
      report?.cues.forEach(say)
    },
    /** Returns a line on the frame it is spoken. `calm` if nothing is about. */
    step(dt: number, calm: boolean): string | undefined {
      time += dt
      if (calm && !next && time - spoke > PACE.silence) say('quiet')
      if (next && time - next.at > PACE.stale) next = undefined
      if (!next || (time - spoke < PACE.gap && CALLS[next.cue].rank <= rank)) return
      const { cue } = next
      next = undefined
      return speak(cue)
    },
  }
}

export interface Contact<T> { id: T; alive: boolean; x: number; z: number }
/** Unit vector (fx, fz) is the way the player faces along the floor. */
export interface Scene<T> {
  time: number
  player: { x: number; z: number; fx: number; fz: number }
  ammo: number
  reloading: boolean
  contacts: readonly Contact<T>[]
}

/** Turns what can be seen into calls. Nothing behind the player is ever
 * mentioned: that warning is the partner's to give. */
export function makeSpotter<T>() {
  const known = new Map<T, { x: number; z: number; seen: boolean }>()
  let armed = true
  return (scene: Scene<T>, dt: number): Report => {
    const { player: p, contacts, ammo, reloading } = scene
    const cues: Callout[] = []
    let nearest = Infinity, front = false
    for (const { id, alive, x, z } of contacts) {
      const last = known.get(id)
      if (!alive) {
        if (last?.seen) cues.push('down')
        known.delete(id)
        continue
      }
      const dx = x - p.x, dz = z - p.z, range = Math.hypot(dx, dz)
      const facing = (dx * p.fx + dz * p.fz) / Math.max(range, 1e-4)
      const seen = facing > 0.92 && range < 9
      if (seen) front = true
      // Project only the zombie's movement toward the player. A change in
      // range alone also counts the player's own sprint or retreat.
      const approach = last && dt > 0 && range > 0
        ? ((last.x - x) * dx + (last.z - z) * dz) / (range * dt) : 0
      nearest = Math.min(nearest, range)
      if (range < 1.3 && facing > 0) cues.push('close')
      else if (seen && last?.seen && approach > 2.9 && range > 1.8) cues.push('running')
      else if (seen && !last?.seen && scene.time > PACE.opening) cues.push('ahead')
      known.set(id, { x, z, seen: seen || !!last?.seen })
    }
    if (ammo > 0) armed = true
    if (reloading) {
      if (nearest < 5) cues.push('hurry')
    } else if (ammo <= 0 && armed) {
      armed = false
      cues.push('dry')
    }
    return { cues, front, empty: ammo <= 0 && !reloading, calm: nearest === Infinity && scene.time > PACE.opening }
  }
}

/** No observations during a knockdown. Keep spoken-line cooldowns, but
 * don't infer kills or charges across the gap in observations. */
export function makeRadio<T>(random: () => number = Math.random) {
  const voice = makeVoice(random)
  let spot: ReturnType<typeof makeSpotter<T>> | undefined
  return (scene: Scene<T> | null, dt: number) => {
    if (!scene) {
      spot = undefined
      voice.listen(null)
      return
    }
    spot ??= makeSpotter<T>()
    const report = spot(scene, dt)
    voice.listen(report)
    return voice.step(dt, report.calm)
  }
}
