// Bodycam Trial, pillar 5: one pair of hands, one pistol.
//
// Two weapon modules can be on the camera at once: the low-held pistol from
// main (modules/pistol.ts, a camera child named "Bodycam pistol") and the
// point-shooting viewmodel (modules/weapon.ts, a camera child named
// "Bodycam viewmodel" whose gun pivot is named "Grip"). Each is complete on
// its own. Loaded together they draw two pairs of gloves, two slides kicking
// out of phase and two magazine exchanges, with the second support wrist
// crossing the frame. The reference (c_004, c_006) shows one low, two-handed
// silhouette.
//
// This module arbitrates only what is drawn. After every update has run and
// just before the frame is drawn it inspects the camera's children; if the
// viewmodel is attached and its Grip is actually shown, the main pistol root
// is hidden for that draw and given back its previous visibility right after
// (and on disposal). Neither rig is edited, both keep animating every frame,
// and the trigger, magazine and reload timing stay with the host and the
// weapon modules. When either rig runs on its own, or the viewmodel is
// missing, detached or hidden, nothing is touched.
//
// No three.js import: the logic is structural so the tests can drive it with
// plain objects, and three's Object3D satisfies the same shape.

/** Camera child added by the main pistol module (pistolModel.ts). */
export const PISTOL_ROOT = 'Bodycam pistol'
/** Camera child added by the point-shooting viewmodel (modules/weapon.ts). */
export const VIEWMODEL_ROOT = 'Bodycam viewmodel'
/** The viewmodel's gun pivot; the hands and pistol hang under it. */
export const VIEWMODEL_GRIP = 'Grip'
/** The group at the bore that carries the viewmodel's flash sprites. */
export const VIEWMODEL_MUZZLE = 'Bodycam muzzle'

/** After both weapon modules (pistol 20, weapon 30) and the lighting (40) and
 * HUD (100) passes: the before-render check sees every final pose, and the
 * after-render restore runs once the lens and HUD passes have finished. */
export const SINGLE_PISTOL_ORDER = 900

/** How deep under the viewmodel root to look for the Grip. The viewmodel puts
 * it one level down; the margin tolerates an extra wrapper group. */
const GRIP_DEPTH = 4

export interface SceneNode {
  name: string
  visible: boolean
  /** Three keeps this in sync with `children`. Plain test objects may omit it. */
  parent?: SceneNode | null
  readonly children: readonly SceneNode[]
}

export interface CameraLike {
  readonly children: readonly SceneNode[]
}

// Read the mount even on slow frames when the individual flame sprites
// have faded. A hidden grip or detached rig leaves lighting to the fallback.
export function visibleMuzzle<T extends SceneNode>(camera: SceneNode & { getObjectByName(name: string): T | undefined }) {
  const muzzle = camera.getObjectByName(VIEWMODEL_MUZZLE)
  for (let node: SceneNode | null | undefined = muzzle; node !== camera; node = node.parent) {
    if (!node?.visible) return undefined
  }
  return muzzle
}

/** True when `node` is a live child of `camera`: listed, and not re-parented
 * elsewhere while a stale list still holds it. */
export function attachedTo(node: SceneNode, camera: CameraLike): boolean {
  if (node.parent !== undefined && node.parent !== camera) return false
  return camera.children.includes(node)
}

/** Whether the viewmodel would draw its grip: every node from the root down to
 * a node named Grip is visible. A hidden ancestor hides the whole hold. */
export function showsGrip(node: SceneNode, depth = GRIP_DEPTH): boolean {
  if (!node.visible) return false
  if (node.name === VIEWMODEL_GRIP) return true
  if (depth <= 0) return false
  for (const child of node.children) if (showsGrip(child, depth - 1)) return true
  return false
}

export interface WeaponRigs {
  /** The first attached viewmodel whose Grip is shown, if any. */
  viewmodel?: SceneNode
  /** Every attached main pistol root (normally one). */
  pistols: SceneNode[]
}

/** Read the camera's direct children. Order does not matter: either weapon
 * module may have attached first. */
export function findRigs(camera: CameraLike): WeaponRigs {
  const rigs: WeaponRigs = { pistols: [] }
  for (const child of camera.children) {
    if (!attachedTo(child, camera)) continue
    if (child.name === PISTOL_ROOT) rigs.pistols.push(child)
    else if (child.name === VIEWMODEL_ROOT && !rigs.viewmodel && showsGrip(child)) rigs.viewmodel = child
  }
  return rigs
}

/** The main pistol roots to hide for this draw: all visible ones when a shown
 * viewmodel is attached, none otherwise. Already hidden roots are left as they are. */
export function pistolsToHide(camera: CameraLike): SceneNode[] {
  const { viewmodel, pistols } = findRigs(camera)
  return viewmodel ? pistols.filter(p => p.visible) : []
}

export interface SinglePistolGate {
  /** Before the draw: hide the duplicate pistol if needed. Returns how many
   * roots are hidden for this draw. */
  hide(): number
  /** After the draw: give back what `hide` took. Safe to call any time. */
  restore(): void
  /** Restore and stop arbitrating. Idempotent. */
  dispose(): void
  /** Roots currently hidden by the gate (for diagnostics). */
  readonly hidden: readonly SceneNode[]
}

export function createSinglePistolGate(camera: CameraLike): SinglePistolGate {
  // Only roots this gate switched from visible to hidden, so restoring can never
  // reveal a root that was already hidden by its owner.
  const hidden: SceneNode[] = []
  let disposed = false

  function restore() {
    for (const root of hidden.splice(0)) {
      // If something else changed it during the draw, that newer value wins.
      if (!root.visible) root.visible = true
    }
  }

  return {
    hide() {
      // A draw that threw skips the after-render hook; settle that frame first
      // so its hidden state is never recorded as the root's own.
      restore()
      if (disposed) return 0
      for (const root of pistolsToHide(camera)) {
        root.visible = false
        hidden.push(root)
      }
      return hidden.length
    },
    restore,
    dispose() {
      disposed = true
      restore()
    },
    get hidden() { return hidden },
  }
}

export interface SinglePistolHooks {
  order: number
  onBeforeRender(): void
  onAfterRender(): void
  dispose(): void
}

/** Structural subset of the trial registry (registry.ts), so the module can
 * land independently of either weapon module. */
export interface SinglePistolHost {
  camera: CameraLike
  register(hooks: SinglePistolHooks): void
}

export function createSinglePistolHooks(camera: CameraLike): SinglePistolHooks & { gate: SinglePistolGate } {
  const gate = createSinglePistolGate(camera)
  return {
    gate,
    order: SINGLE_PISTOL_ORDER,
    // Deliberately no onUpdate, onShot or onReload: input, shots and reload
    // timing keep their existing owners. This only decides what is drawn.
    onBeforeRender() { gate.hide() },
    onAfterRender() { gate.restore() },
    dispose() { gate.dispose() },
  }
}

/** Registry entry point (src/modes/bodycam-trial/registry.ts). */
export function registerBodycamModule(api: SinglePistolHost): void {
  api.register(createSinglePistolHooks(api.camera))
}
