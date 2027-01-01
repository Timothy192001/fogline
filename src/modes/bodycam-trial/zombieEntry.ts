// What the zombies module shares in state.zombies, beyond the registry's
// { root, alive }. No three import, so node can test it.

/** One on its way in through a doorway is `hidden`: behind a wall, heard but
 * not yet `alive`, so nothing can call it out, box it or shoot it. */
export interface ZombieEntry { alive: boolean; hidden?: boolean }

/** On its feet, whether or not it can be seen yet. A body that is not alive
 * is only a corpse if it is not still coming in. */
export function upright(entry: { alive: boolean }): boolean {
  return entry.alive || (entry as ZombieEntry).hidden === true
}
