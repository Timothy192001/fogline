/** Real footage has no buttons in it. While the wearer is moving, looking or
 * shooting the on-screen controls sink into the picture, still in place and
 * still live. A pause in play brings them back. Times are seconds. */
export const CONTROL_FADE = {
  settle: 1.5, // of play before the controls go, so a new player sees them first
  rest: 3, // without input before they return
  opacity: 0.4,
} as const

export function controlFade() {
  let played = 0
  let idle: number = CONTROL_FADE.rest
  /** Call every frame. True while the controls should stay out of the shot. */
  return (dt: number, playing: boolean): boolean => {
    idle = playing ? 0 : idle + dt
    // Gaps between taps and strides count as play.
    played = idle < CONTROL_FADE.rest ? played + dt : 0
    return played >= CONTROL_FADE.settle
  }
}

/** Slip away slowly, come back at once. Pointing at a control or reaching it
 * from the keyboard always shows it. A touch leaves :hover stuck on a button,
 * so only trust that from a device that can hover. */
export function dimControl(button: HTMLElement, dim: boolean, canHover: boolean): void {
  const used = button.matches(canHover ? ':hover, :focus-visible' : ':focus-visible')
  const opacity = dim && !used ? String(CONTROL_FADE.opacity) : '1'
  if (button.style.opacity === opacity) return
  button.style.transition = opacity === '1' ? 'opacity .12s' : 'opacity .8s'
  button.style.opacity = opacity
}
