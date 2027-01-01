export interface Foot { x: number; y: number; z: number }
export interface Ground {
  // A step may fail even where there is floor (furniture, walls or a steep drop).
  step(x: number, y: number, z: number): number | undefined
  floor(x: number, y: number, z: number): number | undefined
}

export function walk(map: Ground, p: Foot, dx: number, dz: number, out: Foot) {
  let { x, y, z } = p
  const count = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.06))
  for (let i = 0; i < count; i++) {
    const nx = x + dx / count, nz = z + dz / count
    const horizontal = map.step(nx, y, z)
    if (horizontal !== undefined) { x = nx; y = horizontal }
    const vertical = map.step(x, y, nz)
    if (vertical !== undefined) { z = nz; y = vertical }
  }
  out.x = x
  out.y = y
  out.z = z
  return out
}

const cell = 0.3
interface Node extends Foot {
  edges: Node[]
  next?: Node
  distance: number
}

// Distinct keys for stacked floors. A ramp need only agree on the height
// at a sample, never on a level number shared by its two ends.
function key(i: number, y: number, j: number) {
  return (Math.round(y * 2) * 1024 + i) * 1024 + j
}

export function navigation(map: Ground) {
  const nodes = new Map<number, Node>()
  const queue: Node[] = []
  function add(i: number, y: number, j: number) {
    const id = key(i, y, j)
    let node = nodes.get(id)
    if (!node) {
      node = { x: i * cell, y, z: j * cell, edges: [], distance: Infinity }
      nodes.set(id, node)
      queue.push(node)
    }
    return node
  }

  function clear(a: Foot, b: Foot) {
    const dx = b.x - a.x, dz = b.z - a.z
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.1))
    let y = a.y
    for (let i = 1; i <= steps; i++) {
      const h = map.step(a.x + dx * i / steps, y, a.z + dz * i / steps)
      if (h === undefined) return false
      y = h
    }
    return Math.abs(y - b.y) < 0.08
  }

  // Discover only navigable space from spawn. Both directions must work:
  // otherwise a one-way ledge would become a shortcut for pursuers.
  add(0, 0, 0)
  const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  for (let n = 0; n < queue.length && n < 24000; n++) {
    const a = queue[n]
    for (const [di, dj] of directions) {
      const i = Math.round(a.x / cell) + di, j = Math.round(a.z / cell) + dj
      const x = i * cell, z = j * cell
      const y = map.step(x, a.y, z)
      if (y === undefined) continue
      const b = { x, y, z }
      if (clear(a, b) && clear(b, a)) a.edges.push(add(i, y, j))
    }
  }

  function nearest(p: Foot) {
    const i = Math.round(p.x / cell), j = Math.round(p.z / cell)
    let best: Node | undefined, min = Infinity
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      for (let level = -1; level <= 1; level++) {
        const node = nodes.get(key(i + di, p.y + level * 0.5, j + dj))
        if (!node) continue
        const cost = (node.x - p.x) ** 2 + (node.z - p.z) ** 2 + (node.y - p.y) ** 2
        if (cost < min && clear(p, node)) { best = node; min = cost }
      }
    }
    return best
  }

  // One reverse search shared by the whole cast, only when the player
  // crosses a cell. Reuse the queue instead of allocating paths per actor.
  let goal: Node | undefined
  function route(from: Foot, player: Foot) {
    if (Math.hypot(player.x - from.x, player.z - from.z) < 3 && clear(from, player)) return player
    const target = nearest(player)
    if (!target) return from
    if (goal !== target) {
      goal = target
      for (const n of nodes.values()) { n.distance = Infinity; n.next = undefined }
      queue[0] = target
      target.distance = 0
      let end = 1
      for (let i = 0; i < end; i++) {
        const at = queue[i]
        for (const n of at.edges) {
          if (n.distance !== Infinity) continue
          n.distance = at.distance + 1
          n.next = at
          queue[end++] = n
        }
      }
    }
    let n = nearest(from)
    if (!n || n.distance === Infinity) return from
    // Look through several cells to smooth the grid turns, without
    // cutting across railings or the inside corner of a doorway.
    for (let i = 0; i < 7 && n.next && clear(from, n.next); i++) n = n.next
    return n
  }
  return { map, clear, route }
}

export type Navigation = ReturnType<typeof navigation>
