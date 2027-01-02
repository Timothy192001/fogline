import { findRigs, type CameraLike } from './modules/singlePistol.ts'

/** The sleeve moves first. The flap opens when the hand actually takes the
 * spare magazine, at a different point in tactical and empty reloads. */
export function listenForPouch(events: EventTarget, camera: CameraLike, signal: AbortSignal, play: () => void) {
  events.addEventListener('bodycam-weapon', event => {
    const beat = (event as CustomEvent<{ beat: string }>).detail?.beat
    if (beat === 'pouch' && findRigs(camera).viewmodel) play()
  }, { signal })
}
