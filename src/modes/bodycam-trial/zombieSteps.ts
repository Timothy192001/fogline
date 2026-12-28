export interface ZombieStep {
  foot: 'foot_l' | 'foot_r'
  cue: 'step' | 'drag' | 'run'
}

/** The trial clips plant the left foot at the loop seam and the right
 * halfway through. Sample the mixer's interval after it has chosen the
 * start phase, so a random start or a gait change isn't a footfall.
 * Even the fastest sprint advances less than half a cycle in 75 ms. */
export function zombieStep(clip: string, before: number, after: number, duration: number, weight: number): ZombieStep | null {
  const run = clip === 'Sprint_Loop'
  if ((!run && clip !== 'Zombie_Walk_Fwd_Loop') || weight < 0.5) return null
  if (after < before) return { foot: 'foot_l', cue: run ? 'run' : 'step' }
  if (before < duration / 2 && after >= duration / 2) return { foot: 'foot_r', cue: run ? 'run' : 'drag' }
  return null
}
