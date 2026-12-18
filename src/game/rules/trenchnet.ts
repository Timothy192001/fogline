// The trenches behind the fire trench (plan Step 23): a zig-zag communication trench running back to a support
// trench 40 m behind. Plain rules, tested: the shape as straight pieces (boxes on the ground plan), the walls
// round their outline, and a small route graph so zombies (and anything else) can find their way through.

export interface Rect { x0: number; x1: number; z0: number; z1: number }

/** Tim: the shape. Centre lines (x, z) of the communication trench, from the fire trench to the support trench. */
export const NET = {
  /** Half the width of the new trenches (m). */
  half: 0.75,
  comm: [[6, 0.6], [6, 9], [1, 9], [1, 18], [7, 18], [7, 27], [2, 27], [2, 40]] as [number, number][],
  /** The support trench: a straight trench along x at this z. */
  support: { x0: -28, x1: 32, z: 40 },
  /** Where zombies break in from behind once the support line is open: a broken stretch of its back wall. */
  breach: { x: 24, w: 3 },
  /** Floor height of the new trenches (on the duckboards). */
  floor: -1.66,
  /** Places kept for things later steps put here (x, z on the support trench floor). */
  slots: {
    ammo: [10, 40.42] as [number, number],
    rack: [-6, 39.3] as [number, number],
    tonic: [-18, 40.5] as [number, number],
    generator: [18, 39.5] as [number, number],
  },
  /** Share of zombies that come from behind, through the breach, once the support line is open. */
  behind: 0.3,
}

/** The nearest point to (x, z) inside the trenches, kept `pad` m off the walls. */
export function clampToNet(rects: Rect[], x: number, z: number, pad = 0.3): [number, number] {
  let bx = x, bz = z, bd = Infinity
  for (const r of rects) {
    const cx = Math.min(Math.max(x, r.x0 + pad), r.x1 - pad), cz = Math.min(Math.max(z, r.z0 + pad), r.z1 - pad)
    const d = (cx - x) ** 2 + (cz - z) ** 2
    if (d < bd) { bd = d; bx = cx; bz = cz }
  }
  return [bx, bz]
}

/** The pieces: one box per comm-trench leg (ends overlap so corners are filled) and the support trench. */
export function netRects(n = NET): Rect[] {
  const out: Rect[] = []
  const h = n.half
  for (let i = 0; i < n.comm.length - 1; i++) {
    const [ax, az] = n.comm[i], [bx, bz] = n.comm[i + 1]
    out.push({ x0: Math.min(ax, bx) - h, x1: Math.max(ax, bx) + h, z0: Math.min(az, bz) - (i === 0 ? 0 : h), z1: Math.max(az, bz) + h })
  }
  out.push({ x0: n.support.x0, x1: n.support.x1, z0: n.support.z - h, z1: n.support.z + h })
  return out
}

export const inRect = (r: Rect, x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1

/** Is (x, z) inside one of the new trenches? */
export function inNet(rects: Rect[], x: number, z: number): boolean {
  for (const r of rects) if (inRect(r, x, z)) return true
  return false
}

/** A stretch of wall: from (x0, z0) to (x1, z1), straight along x or z; `out` is the side facing away from the trench. */
export interface WallSeg { x0: number; z0: number; x1: number; z1: number; outX: number; outZ: number }

/** Walls round the outline of the pieces (where one piece opens into another there is no wall). `others`: boxes that
 *  also count as trench (the fire trench) so no wall is built across the way in. */
export function netWalls(rects: Rect[], others: Rect[] = []): WallSeg[] {
  const all = [...rects, ...others]
  const segs: WallSeg[] = []
  const e = 0.02
  const subtract = (a: number, b: number, cuts: [number, number][]) => {
    let parts: [number, number][] = [[a, b]]
    for (const [c0, c1] of cuts) {
      const next: [number, number][] = []
      for (const [p0, p1] of parts) {
        if (c1 <= p0 || c0 >= p1) { next.push([p0, p1]); continue }
        if (c0 > p0) next.push([p0, c0])
        if (c1 < p1) next.push([c1, p1])
      }
      parts = next
    }
    return parts.filter(([p0, p1]) => p1 - p0 > 0.05)
  }
  for (const r of rects) {
    // sides along x (z fixed): front (z0) and back (z1)
    for (const [z, oz] of [[r.z0, -1], [r.z1, 1]] as [number, number][]) {
      const cuts = all.filter((o) => o !== r && inRange(z + oz * e, o.z0, o.z1)).map((o) => [o.x0, o.x1] as [number, number])
      for (const [a, b] of subtract(r.x0, r.x1, cuts)) segs.push({ x0: a, z0: z, x1: b, z1: z, outX: 0, outZ: oz })
    }
    // sides along z (x fixed): left (x0) and right (x1)
    for (const [x, ox] of [[r.x0, -1], [r.x1, 1]] as [number, number][]) {
      const cuts = all.filter((o) => o !== r && inRange(x + ox * e, o.x0, o.x1)).map((o) => [o.z0, o.z1] as [number, number])
      for (const [a, b] of subtract(r.z0, r.z1, cuts)) segs.push({ x0: x, z0: a, x1: x, z1: b, outX: ox, outZ: 0 })
    }
  }
  return segs
}
const inRange = (v: number, a: number, b: number) => v > a && v < b

// ---- routes: nodes on the centre lines; the fire trench joins at the first comm-trench point
export interface NavNode { x: number; z: number; links: number[] }

/** The route graph: the comm trench's corners, the support trench's ends and its breach point. */
export function netGraph(n = NET): NavNode[] {
  const nodes: NavNode[] = n.comm.map(([x, z]) => ({ x, z, links: [] }))
  for (let i = 0; i < nodes.length - 1; i++) { nodes[i].links.push(i + 1); nodes[i + 1].links.push(i) }
  const join = nodes.length - 1 // the comm trench meets the support trench here
  const sup = [n.support.x0 + 1, n.breach.x, n.support.x1 - 1].map((x) => nodes.push({ x, z: n.support.z, links: [] }) - 1)
  // the support trench is a line: join its points in x order with the junction
  const line = [...sup, join].sort((a, b) => nodes[a].x - nodes[b].x)
  for (let i = 0; i < line.length - 1; i++) { nodes[line[i]].links.push(line[i + 1]); nodes[line[i + 1]].links.push(line[i]) }
  return nodes
}

/** Nearest node to (x, z). */
export function nearestNode(g: NavNode[], x: number, z: number): number {
  let best = 0, bd = Infinity
  g.forEach((nd, i) => { const d = Math.hypot(nd.x - x, nd.z - z); if (d < bd) { bd = d; best = i } })
  return best
}

/** The path of node indices from a to b (shortest by length), both included. */
export function route(g: NavNode[], a: number, b: number): number[] {
  const dist = g.map(() => Infinity), prev = g.map(() => -1), done = g.map(() => false)
  dist[a] = 0
  for (;;) {
    let u = -1
    for (let i = 0; i < g.length; i++) if (!done[i] && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i
    if (u < 0 || u === b) break
    done[u] = true
    for (const v of g[u].links) {
      const d = dist[u] + Math.hypot(g[u].x - g[v].x, g[u].z - g[v].z)
      if (d < dist[v]) { dist[v] = d; prev[v] = u }
    }
  }
  if (dist[b] === Infinity) return []
  const out = [b]
  while (out[0] !== a) out.unshift(prev[out[0]])
  return out
}

// Project a retreating defender onto the closest leg. This also works after
// leaving the guide to fight or taking a different path into the zigzag.
export function returnTarget(x:number,z:number){
  if(z<.93 && Math.abs(x-6)>.3)return [6,.18]
  let best=Infinity,index=1
  for(let i=1;i<NET.comm.length;i++){
    const [a,b]=NET.comm[i-1],[c,d]=NET.comm[i]
    const k=Math.max(0,Math.min(1,((x-a)*(c-a)+(z-b)*(d-b))/((c-a)**2+(d-b)**2)))
    const dist=(a+k*(c-a)-x)**2+(b+k*(d-b)-z)**2
    if(dist<=best){best=dist;index=i}
  }
  const to=NET.comm[index]
  return Math.hypot(x-to[0],z-to[1])<.29 ? NET.comm[index+1]??to : to
}

// Reverse the same centreline. Turn west inside the fire trench to reach its raised deck.
export function advanceTarget(x:number,z:number) {
  if (z > 38.8 && Math.abs(x-2) > .32) return [2,39.6]
  if (z < .72) return [0,.35]
  let best = Infinity, index = 0
  for (let i=0; i<NET.comm.length-1; i++) {
    const [a,b]=NET.comm[i], [c,d]=NET.comm[i+1]
    const k=Math.max(0,Math.min(1,((x-a)*(c-a)+(z-b)*(d-b))/((c-a)**2+(d-b)**2)))
    const dist=(a+k*(c-a)-x)**2+(b+k*(d-b)-z)**2
    if (dist<best) {best=dist;index=i}
  }
  const to=NET.comm[index]
  return Math.hypot(x-to[0],z-to[1])<.29 ? NET.comm[index-1]??to : to
}
