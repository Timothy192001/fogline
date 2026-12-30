import { transmit, type RadioLine } from './hud.ts'

export const OPENING = 'Radio check.\nCopy. Keep it quiet.'
export const FIRST_CONTACT = 'Movement up ahead.'

/** The HUD's own few lines, until a live speaker takes over the channel. */
export function makeOpening() {
  let called = false
  return {
    start: (now: number): RadioLine[] => transmit([], now + 0.55, OPENING),

    /** Call out the first zombie on camera, but only on a frame that still
     * shows it. Queued behind the script, the call would come late, to a
     * wearer who may have turned to face a wall. */
    sight(lines: RadioLine[], now: number, visible: boolean): RadioLine[] {
      if (called || !visible) return lines
      const next = transmit(lines, now, FIRST_CONTACT)
      if (next.at(-1)!.start > now) return lines // wait for the channel
      called = true
      return next
    },

    /** Nobody asks for quiet over gunfire, nor points out what is being shot
     * at. A line already on the air finishes. */
    shot(lines: RadioLine[], now: number, visible: boolean): RadioLine[] {
      called ||= visible
      return lines.filter(line => line.start <= now)
    },
  }
}
