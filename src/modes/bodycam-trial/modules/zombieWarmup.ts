import * as THREE from 'three'
import type { BodycamAPI } from '../registry.ts'
import { forceDraw, lightSet, nextSheets } from '../zombieWarmup.ts'

/** Sends each zombie's textures, body and shaders to the graphics card before
 * the player first turns to face it. */
export function registerBodycamModule({ renderer, state, register }: BodycamAPI): void {
  /** Textures left to send, and the lights it was last drawn under. */
  const known = new Map<THREE.Object3D, { sheets: THREE.Texture[]; lights: string }>()
  let restore: (() => void) | undefined

  function putBack() {
    restore?.()
    restore = undefined
  }

  /** Only the detail level in use. */
  function meshes(root: THREE.Object3D) {
    const found: THREE.Mesh[] = []
    root.traverse(o => { if (o instanceof THREE.Mesh && o.visible) found.push(o) })
    return found
  }

  function meet(root: THREE.Object3D) {
    const sheets = new Set<THREE.Texture>()
    for (const { material } of meshes(root)) {
      for (const m of Array.isArray(material) ? material : [material]) {
        for (const value of Object.values(m)) if (value instanceof THREE.Texture) sheets.add(value)
      }
    }
    const entry = { sheets: [...sheets], lights: '' }
    known.set(root, entry)
    return entry
  }

  register({
    order: 800, // after the shadows, puddles and tracker have asked who is in the hall
    onBeforeRender() {
      putBack() // if the last draw failed part way
      const lights = lightSet(state.lights)
      // One job a frame. The next zombie waits its turn.
      for (const { root } of state.zombies) {
        const entry = known.get(root) ?? meet(root)
        if (entry.sheets.length) {
          for (const sheet of nextSheets(entry.sheets)) renderer.initTexture(sheet)
          return
        }
        if (entry.lights === lights) continue
        entry.lights = lights
        restore = forceDraw(root, meshes(root))
        return
      }
    },
  })
  register({
    order: -1000, // before anything else looks at the scene again
    onAfterRender: putBack,
    dispose() {
      putBack()
      known.clear()
    },
  })
}
