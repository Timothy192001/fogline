import { Vector3, type Object3D } from 'three'
import { fitFov } from '../../../engine/orient.ts'
import { CHEST_CAMERA, barrelNdc } from '../cameraMotion.ts'
import { corners, makeLockOn, subjectOf } from '../lockOn.ts'
import type { BodycamAPI } from '../registry.ts'

const COLOR = 'rgba(121,213,121,.78)' // the LOCK label's

/** Dresses the HUD's own box while it is still finding its subject. It never
 * moves the box, picks the target or decides when it shows. */
export function registerBodycamModule({ ui, camera, state, reducedMotion, register }: BodycamAPI) {
  const step = makeLockOn<object>()
  const chests = new WeakMap<Object3D, Object3D>()
  const point = new Vector3()
  const brackets = document.createElement('div')
  // The box is hidden with `visibility` so its label goes too, and these don't.
  brackets.style.cssText = 'position:absolute;visibility:visible'
  brackets.hidden = true
  const marks = [['top', 'left'], ['top', 'right'], ['bottom', 'left'], ['bottom', 'right']].map(([y, x]) => {
    const mark = document.createElement('i')
    mark.style.cssText = `position:absolute;box-sizing:border-box;${y}:0;${x}:0;border:0 solid ${COLOR};border-${y}-width:1px;border-${x}-width:1px`
    brackets.append(mark)
    return mark
  })
  let frame: HTMLElement | undefined
  let subject: Object3D | null = null
  let width = 0, height = 0, last = 0

  function chestOnScreen(root: Object3D) {
    let chest = chests.get(root)
    if (!chest) chests.set(root, chest = root.getObjectByName('spine_03') ?? root)
    point.setFromMatrixPosition(chest.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
    if (-point.z < camera.near) return null
    point.applyMatrix4(camera.projectionMatrix)
    // The same lens the HUD draws through, or none with &skip=camera.
    const lens = camera.fov === fitFov(CHEST_CAMERA.fov, camera.aspect)
    const { x, y } = lens ? barrelNdc(point.x, point.y, width / height) : point
    return { x: (1 + x) * width / 2, y: (1 - y) * height / 2 }
  }

  function inBox({ style }: HTMLElement) {
    const at = /translate\((-?[\d.e+-]+)px, ?(-?[\d.e+-]+)px\)/.exec(style.transform)
    if (!at) return subject
    const box = { left: +at[1], top: +at[2], width: parseFloat(style.width), height: parseFloat(style.height) }
    const bodies = state.zombies.map(({ root, alive }) => ({ id: root, alive, at: chestOnScreen(root) }))
    return subjectOf(box, bodies, subject)
  }

  register({
    order: 100.2, // once the HUD (100) has placed the box
    onInit() {
      const box = ui.querySelector(':scope > div > div[role="log"][aria-label="Radio"]')?.previousElementSibling
      if (!(box instanceof HTMLElement) || !box.matches('div[aria-hidden="true"]')) return
      frame = box
      frame.append(brackets)
    },
    onResize(w, h) {
      width = w
      height = h
    },
    onAfterRender() {
      if (!frame) return
      const dt = Math.max(0, state.time - last)
      last = state.time
      const on = !frame.hidden
      if (on) subject = inBox(frame)
      // A box around nobody we can place still has to lock.
      const hold = step(on ? subject ?? frame : null, dt)
      if (!on) return
      const show = hold?.locked ? '' : 'hidden'
      if (frame.style.visibility !== show) frame.style.visibility = show
      brackets.hidden = !hold || hold.locked
      if (!hold || hold.locked) return
      const { out, arm } = corners(parseFloat(frame.style.width), parseFloat(frame.style.height), reducedMotion ? 0 : hold.spread)
      brackets.style.inset = `${-out - 1}px` // over the hidden border
      for (const mark of marks) mark.style.width = mark.style.height = `${arm}px`
    },
    dispose() {
      brackets.remove()
      if (frame) frame.style.visibility = ''
      frame = undefined
      subject = null
    },
  })
}
