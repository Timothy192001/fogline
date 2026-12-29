// A small CMOS sensor reads its rows one after another, top first. The camera
// has turned a little further by the last row, so uprights lean in a fast pan
// and the picture stretches and squashes on a nod. Radians and seconds. No
// three import, so node can test it.
export const SHUTTER = {
  readout: 0.024, // top row to bottom row. Slow, as in cheap body cameras.
  most: 0.13, // about 7.5 degrees of lean, however hard the flick
} as const

/** How fast the lens is turning about its own axes: left and up are positive. */
export interface Turn { yaw: number; pitch: number }

/** The rows only see the average over the time they take to read. This also
 * takes out the jitter of a mouse that reports less often than the screen. */
export function averageTurn(last: Turn, now: Turn, dt: number): Turn {
  if (dt <= 0) return last
  const k = 1 - Math.exp(-2 * dt / SHUTTER.readout)
  return { yaw: last.yaw + (now.yaw - last.yaw) * k, pitch: last.pitch + (now.pitch - last.pitch) * k }
}

/** What the readout does to the view, in camera space, for a vertical field of
 * view in degrees: x gains `lean` of y, and y grows by `stretch`. The middle
 * row is the drawn pose, so the point of aim stays put. */
export function rowSkew(turn: Turn, fov: number) {
  const perRow = SHUTTER.readout / (2 * Math.tan(fov * Math.PI / 360))
  const bound = (v: number) => SHUTTER.most * Math.tanh(v / SHUTTER.most)
  return { lean: bound(-turn.yaw * perRow), stretch: bound(turn.pitch * perRow) }
}
