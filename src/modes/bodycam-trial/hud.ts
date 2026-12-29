// Recognition works in CSS pixels. Keep the camera projection, target choice
// and radio clock independent of both the renderer and browser frame rate.
interface Point { x: number; y: number; z: number }
export interface View {
  width: number
  height: number
  near: number
  far: number
  focalX: number
  focalY: number
  warp?: (x: number, y: number, aspect: number) => { x: number; y: number }
}
export interface Box { left: number; top: number; width: number; height: number }

export interface TrackedBody { head: Point; chest: Point; scale: number }

/** Test the camera-to-joint segment against the solid cores of nearer
 * zombies. Use the head and torso hit radii, leaving gaps around limbs
 * so a swinging hand alone can't steal the lock. Camera looks down -Z. */
export function coveredAnchor(target: TrackedBody, joint: 'head' | 'chest', bodies: readonly TrackedBody[]) {
  const p = target[joint]
  const lengthSq = p.x * p.x + p.y * p.y + p.z * p.z
  function covers(center: Point, radius: number) {
    if (center.z >= 0) return false
    const t = (center.x * p.x + center.y * p.y + center.z * p.z) / lengthSq
    if (t <= 0 || t >= 1) return false
    const x = center.x - t * p.x, y = center.y - t * p.y, z = center.z - t * p.z
    return x * x + y * y + z * z < radius * radius
  }
  for (const body of bodies) {
    // Order by chest depth for both probes. Two lunging heads must never
    // cause the pair to hide each other.
    if (body.chest.z <= target.chest.z + 0.05) continue
    if (covers(body.head, 0.13 * body.scale) || covers(body.chest, 0.165 * body.scale)) return true
  }
  return false
}

/** Rocketbox meshes at all detail levels share the same skeleton. Cache
 * the joints, never their positions: a pooled actor keeps animating even
 * when its root stands still. Unrigged stand-ins use the bounds fallback. */
export function makeRigLookup<Joint>() {
  type Root = { getObjectByName(name: string): Joint | undefined }
  const rigs = new WeakMap<Root, { head: Joint; chest: Joint } | null>()
  return (root: Root) => {
    let rig = rigs.get(root)
    if (rig === undefined) {
      const head = root.getObjectByName('Head'), chest = root.getObjectByName('spine_03')
      rig = head && chest ? { head, chest } : null
      rigs.set(root, rig)
    }
    return rig
  }
}

/** Camera-space anchors, looking down -Z. Warp the edges separately: a
 * constant pixel offset after a wide lens would overestimate peripheral size. */
export function recognitionBox(view: View, head: Point, chest: Point, feet: Point, scale: number) {
  const { width, height, near, far, focalX, focalY, warp } = view
  if (!(width > 0 && height > 0 && scale > 0 && -chest.z > near && -chest.z < far)) return null
  function project(p: Point, dx = 0, dy = 0) {
    const depth = Math.max(-p.z, near)
    const x = (p.x + dx * scale) * focalX / depth
    const y = (p.y + dy * scale) * focalY / depth
    const ndc = warp ? warp(x, y, width / height) : { x, y }
    return { x: (1 + ndc.x) * width / 2, y: (1 - ndc.y) * height / 2 }
  }
  const inside = (p: Point) => {
    if (!(-p.z > near && -p.z < far)) return false
    const q = project(p)
    return q.x >= 0 && q.x <= width && q.y >= 0 && q.y <= height
  }
  const seeHead = inside(head), seeChest = inside(chest)
  if (!seeHead && !seeChest) return null

  // Follow the trunk, not the bounding box of flailing arms. Allow the
  // bottom to run out of shot, just as a close subject's legs do.
  const left = Math.min(project(chest, -0.36).x, project(head, -0.15).x, project(feet, -0.16).x)
  const right = Math.max(project(chest, 0.36).x, project(head, 0.15).x, project(feet, 0.16).x)
  const top = Math.min(project(head, 0, 0.18).y, project(chest, 0, 0.26).y)
  const bottom = Math.max(project(feet, 0, -0.025).y, project(chest, 0, -0.24).y)
  const w = right - left, h = bottom - top
  // Suppress tiny specks and extreme near-plane intersections.
  if (!(w >= 10 && h >= 22 && w < width * 2 && h < height * 4)) return null
  const center = project(chest)
  const offset = Math.hypot(2 * center.x / width - 1, 2 * center.y / height - 1)
  return { box: { left, top, width: w, height: h }, seeHead, seeChest, offset, depth: -chest.z }
}

/** Prefer the near, central threat. A small lead for the current subject
 * stops two shamblers crossing in the doorway from trading the lock. */
export function priority(depth: number, offset: number, locked: boolean): number {
  return offset + 0.34 * Math.log(depth) - (locked ? 0.22 : 0)
}

/** New subjects acquire in one frame. Damp small pose noise more strongly
 * than camera pans. A hard cut must never sweep a box across empty space. */
export function trackBox(previous: Box | null, next: Box, dt: number): Box {
  if (!previous) return next
  const delta = Math.hypot(next.left - previous.left, next.top - previous.top)
  const motion = delta / Math.min(previous.width, next.width)
  if (motion > 0.55 || dt > 0.15) return next
  const t = 1 - Math.exp(-Math.max(0, dt) * (32 + 115 * motion))
  return {
    left: previous.left + (next.left - previous.left) * t,
    top: previous.top + (next.top - previous.top) * t,
    width: previous.width + (next.width - previous.width) * t,
    height: previous.height + (next.height - previous.height) * t,
  }
}

export interface RadioLine { text: string; start: number; end: number; live?: boolean }

/** Times are simulation seconds. Explicit newlines are separate transmissions.
 * Live calls have already been paced by the speaker. Show the first line
 * immediately and discard unspoken chatter. Keep pacing scripted exchanges. */
export function transmit(lines: RadioLine[], now: number, text: string, duration?: number, live = false): RadioLine[] {
  let queue = lines.filter(line => line.end > now)
  for (const raw of text.split('\n')) {
    const words = raw.trim().replace(/^(?:>>\s*)+/, '').replace(/\s+/g, ' ')
    if (!words) continue
    const caption = '>> ' + words
    if (live) queue = queue.filter(line => line.start <= now)
    const last = queue.at(-1)
    if (last?.text === caption) continue
    if (live) queue = queue.slice(-1)
    const start = last && !live ? Math.max(now, last.start + 1.3) : now
    if (start > now + 4) break
    // Give the outgoing line its fade before a third line needs its slot.
    // It must never pop back in if the newer callout is shorter.
    const older = queue.at(-2)
    if (older && older.end > start) queue[queue.length - 2] = { ...older, end: start }
    const seconds = duration && Number.isFinite(duration) ? duration : 1.65 + words.length / 17
    queue.push({ text: caption, start, end: start + Math.max(1.4, Math.min(7, seconds)), live })
    live = false
  }
  return queue
}

export function radioOpacity(line: RadioLine, time: number): number {
  const fadeIn = line.live && time >= line.start ? 1 : (time - line.start) / 0.09
  const f = Math.max(0, Math.min(1, fadeIn, (line.end - time) / 0.52))
  return f * f * (3 - 2 * f)
}
