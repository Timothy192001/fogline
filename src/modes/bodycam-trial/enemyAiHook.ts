// Where the enemy AI gets hold of each zombie's mind. The zombies module keeps
// its minds private and steps each one inside Actor.update: advance(), stand
// the model, pose it, then the trip rig. The trip rig is handed the mind, so
// wrapping its update is a way in that edits no file: it runs after
// zombieBrain's step and before anything else reads the new position.
// No three import, so node can test it.
import type { Zombie } from './zombieBrain.ts'

type Update<B> = (this: unknown, body: B, walker: never, contacts: never, floor: number, dt: number) => void

/** The rig's prototype, as far as the patch needs it. */
interface Rig<B> { update: Update<B> }

/** A zombieBrain mind, not some other walker. */
export function isZombieMind(w: unknown): w is Zombie {
  if (!w || typeof w !== 'object') return false
  const o = w as Partial<Zombie>
  return typeof o.mode === 'string' && typeof o.x === 'number' && typeof o.z === 'number' && typeof o.heading === 'number' &&
    typeof o.timer === 'number' && typeof o.lit === 'number' && typeof o.turnLead === 'number' && typeof o.random === 'function'
}

/** Calls `after` ahead of every rig update. Returns the undo. A second patch
 * stacks on the first and they undo in any order. A throw in `after` turns the patch
 * off and is reported: the rig itself always runs. */
export function patchPost<B>(proto: Rig<B>, after: (body: B, walker: unknown, dt: number) => void,
  failed: (error: unknown) => void = error => console.warn('Bodycam Trial enemy AI stopped', error)): () => void {
  const original = proto.update
  let live = true
  const patched: Update<B> = function (this: unknown, body, walker, contacts, floor, dt) {
    if (live) {
      try { after(body, walker, dt) } catch (error) {
        live = false
        failed(error)
      }
    }
    return original.call(this, body, walker, contacts, floor, dt)
  }
  proto.update = patched
  return () => {
    live = false
    // Only unwind our own layer. If something wrapped us since, it keeps
    // calling through to a now-inert function, which is harmless.
    if (proto.update === patched) proto.update = original
  }
}
