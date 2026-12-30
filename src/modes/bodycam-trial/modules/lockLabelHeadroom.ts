import type { BodycamAPI } from '../registry.ts'
import { lockLabelOffset } from '../lockLabelHeadroom.ts'

export function registerBodycamModule({ ui, register }: BodycamAPI) {
  let tracker: {
    layer: HTMLElement
    frame: HTMLElement
    label: HTMLElement
    translate: string
    visibility: string
  } | undefined
  let dx = 0, dy = 0

  register({
    order: 100.5, // after hud (100), before radioTrackerClearance (101)
    onInit() {
      const radio = ui.querySelector(':scope > div > div[role="log"][aria-label="Radio"]')
      const layer = radio?.parentElement
      const frame = radio?.previousElementSibling
      const label = frame?.firstElementChild
      if (!layer || !(frame instanceof HTMLElement) || !frame.matches('div[aria-hidden="true"]') ||
          !(label instanceof HTMLSpanElement) || label.textContent !== 'LOCK') return
      const { translate, visibility } = label.style
      tracker = { layer, frame, label, translate, visibility }
    },
    onAfterRender() {
      if (!tracker) return
      const { layer, frame, label, translate, visibility } = tracker
      if (frame.hidden || label.hidden || !ui.contains(layer) || frame.parentElement !== layer ||
          label.parentElement !== frame) return

      // Read together after projection. Undo our last paint offset in the
      // measurements so a tucked span never looks like newly free headroom.
      const view = layer.getBoundingClientRect()
      const box = frame.getBoundingClientRect()
      const rect = label.getBoundingClientRect()
      if (!box.width || !rect.width) return
      const offset = lockLabelOffset(view, box, {
        left: rect.left - dx, top: rect.top - dy, width: rect.width, height: rect.height,
      })

      // The independent translate property preserves the HUD's translateX
      // centering and em gap. Visibility keeps the span measurable on return.
      dx = offset?.x ?? 0
      dy = offset?.y ?? 0
      const move = dx || dy ? `${dx}px ${dy}px` : translate
      const show = offset ? visibility : 'hidden'
      if (label.style.translate !== move) label.style.translate = move
      if (label.style.visibility !== show) label.style.visibility = show
    },
    dispose() {
      if (!tracker) return
      const { label, translate, visibility } = tracker
      label.style.translate = translate
      label.style.visibility = visibility
      tracker = undefined
    },
  })
}
