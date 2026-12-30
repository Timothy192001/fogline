import type { BodycamAPI } from '../registry.ts'
import { trackerClip, type Bounds } from '../radioTrackerClearance.ts'

function readLines(radio: HTMLElement, range: Range) {
  const lines: Bounds[] = []
  for (const call of radio.children) {
    if (!call.textContent?.trim()) continue
    const style = getComputedStyle(call)
    if (style.visibility !== 'visible' || Number(style.opacity) === 0) continue
    // Each transmission is a block. Only the text fragments give us
    // the prefix and the actual end of each soft-wrapped line.
    range.selectNodeContents(call)
    for (const rect of range.getClientRects()) lines.push(rect)
  }
  return lines
}

export function registerBodycamModule({ ui, register }: BodycamAPI) {
  let hud: { radio: HTMLElement; frame: HTMLElement; label: HTMLElement; range: Range } | undefined
  let applied = ''

  function setClip(value: string) {
    if (!hud || value === applied) return
    hud.frame.style.clipPath = value
    applied = value
  }

  register({
    order: 101, // modules/hud.ts projects the target and updates both calls at 100
    onInit() {
      const radio = ui.querySelector<HTMLElement>(':scope > div > div[role="log"][aria-label="Radio"]')
      const frame = radio?.previousElementSibling
      const label = frame?.firstElementChild
      if (!radio || !(frame instanceof HTMLElement) || !frame.matches('div[aria-hidden="true"]') ||
        !(label instanceof HTMLElement) || !label.matches('span')) return
      hud = { radio, frame, label, range: ui.ownerDocument.createRange() }
    },
    onAfterRender() {
      if (!hud) return
      const { radio, frame, label, range } = hud
      if (frame.hidden || !radio.childElementCount || !ui.contains(radio) || radio.previousElementSibling !== frame) {
        setClip('')
        return
      }
      // Read after the HUD writes, then change only the paint clip. Read
      // fresh bounds on rotation, during fades and as display slots change.
      const lines = readLines(radio, range)
      setClip(lines.length ? trackerClip(frame.getBoundingClientRect(), label.getBoundingClientRect(), lines) : '')
    },
    dispose() {
      setClip('')
      hud = undefined
    },
  })
}
