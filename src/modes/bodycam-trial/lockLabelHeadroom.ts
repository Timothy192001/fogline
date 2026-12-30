import type { Box } from './hud.ts'

function valid(box: Box) {
  return box.width > 0 && box.height > 0 && Number.isFinite(box.left) && Number.isFinite(box.top) &&
    Number.isFinite(box.left + box.width) && Number.isFinite(box.top + box.height)
}

/** All three rectangles are in viewport CSS pixels. Supply the span at its
 * original above-border position, even on the way back from a close-up.
 * Return a translation relative to that position, or null to hide the text. */
export function lockLabelOffset(view: Box, frame: Box, label: Box) {
  if (!valid(view) || !valid(frame) || !valid(label)) return null
  const left = Math.max(view.left, frame.left)
  const top = Math.max(view.top, frame.top)
  const right = Math.min(view.left + view.width, frame.left + frame.width)
  const bottom = Math.min(view.top + view.height, frame.top + frame.height)
  if (right <= left || bottom <= top) return null

  // The HUD already centers the text. Even a narrow distant target can
  // carry the full word above its border if the layer has room for it.
  if (label.top >= view.top && label.top + label.height <= frame.top &&
      label.left >= view.left && label.left + label.width <= view.left + view.width) {
    return { x: 0, y: 0 }
  }

  // One pixel of stroke plus two clear pixels. Never chase a retreating
  // sliver of the box down into the middle of the visible subject.
  const inset = 3
  const y = top + inset
  const minX = left + inset
  const maxX = right - inset - label.width
  if (minX > maxX || y + label.height > top + (bottom - top) / 4) return null

  let x = Math.max(minX, Math.min(label.left, maxX))
  // recognitionBox projects ~0.18 m above the head on a 0.72 m wide
  // trunk. Estimate the face from the *uncropped* box. When the pan brings
  // the eyes into this strip, use the space beside them or drop the word.
  const center = frame.left + frame.width / 2
  const faceY = frame.top + frame.width / 4
  const radius = frame.width / 8
  if (y < faceY + radius && y + label.height > faceY - radius &&
      x < center + radius && x + label.width > center - radius) {
    const before = center - radius - label.width
    const after = center + radius
    if (before >= minX) x = before
    else if (after <= maxX) x = after
    else return null
  }
  return { x: x - label.left, y: y - label.top }
}
