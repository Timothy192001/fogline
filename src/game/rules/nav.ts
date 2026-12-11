// Paths through the trenches (plan Step 49): plain rules, tested. One route graph over the fire trench, the
// communication trench, the support line and the HQ dugout (stairs, doorway, room), and the walkable boxes round
// them. Zombies inside follow it to whoever they're after; routes are worked out a few times a second, not every frame.

import { NET, netRects, route, type NavNode, type Rect } from './trenchnet.ts'
import { DUGOUT } from './dugout.ts'

export interface Nav {
  nodes: (NavNode & { area: string })[]
  rects: Rect[]
}

/** Tim: spacing of the fire trench's points (m), and how often a zombie works out its route again (s, near / far). */
export const NAV = { fireStep: 8, repath: { near: 0.35, far: 1.2, nearDist: 20 } }

/** The graph and the walkable boxes. `fire`: the fire trench (its x span and floor box). */
export function buildNav(fire: Rect): Nav {
  const nodes: (NavNode & { area: string })[] = []
  const add = (x: number, z: number, area: string) => nodes.push({ x, z, links: [], area }) - 1
  const link = (a: number, b: number) => { nodes[a].links.push(b); nodes[b].links.push(a) }
  // the fire trench: points along its middle, with one where the communication trench leaves it
  const fz = (fire.z0 + fire.z1) / 2
  const xs: number[] = []
  for (let x = fire.x0 + 2; x <= fire.x1 - 2; x += NAV.fireStep) xs.push(x)
  xs.push(NET.comm[0][0])
  xs.sort((a, b) => a - b)
  const fireIds = xs.map((x) => add(x, fz, 'line'))
  for (let i = 0; i < fireIds.length - 1; i++) link(fireIds[i], fireIds[i + 1])
  // the communication trench's corners
  const comm = NET.comm.map(([x, z], i) => add(x, z, i === 0 ? 'line' : 'support'))
  for (let i = 0; i < comm.length - 1; i++) link(comm[i], comm[i + 1])
  link(fireIds[xs.indexOf(NET.comm[0][0])], comm[0])
  // the support line: its ends, the breach, the dugout's stair head, and the junction
  const s = NET.support
  const sup = [s.x0 + 1, NET.breach.x, DUGOUT.x, s.x1 - 1].map((x) => add(x, s.z, 'support'))
  const line = [...sup, comm[comm.length - 1]].sort((a, b) => nodes[a].x - nodes[b].x)
  for (let i = 0; i < line.length - 1; i++) link(line[i], line[i + 1])
  // the dugout: down the stairs, through the doorway, into the room
  const top = add(DUGOUT.x, DUGOUT.stair.z0 + 0.3, 'hq')
  const door = add(DUGOUT.x, DUGOUT.doorZ, 'hq')
  const r = DUGOUT.room
  const roomIn = add(DUGOUT.x, r.z0 + 0.6, 'hq')
  const mid = add((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2, 'hq')
  link(sup[2], top); link(top, door); link(door, roomIn); link(roomIn, mid)
  const half = DUGOUT.stairW / 2
  const rects: Rect[] = [fire, ...netRects(), { x0: DUGOUT.x - half, x1: DUGOUT.x + half, z0: s.z, z1: r.z0 + 1 }, { x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1 }]
  return { nodes, rects }
}

/** Nearest node to (x, z) among those whose area is open. */
export function nearestOpen(nav: Nav, x: number, z: number, open: (area: string) => boolean): number {
  let best = -1, bd = Infinity
  nav.nodes.forEach((n, i) => { if (!open(n.area)) return; const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; best = i } })
  return best
}

/** The route (node indices) from (ax, az) to (bx, bz) through open areas only; [] if there's none. */
export function navRoute(nav: Nav, ax: number, az: number, bx: number, bz: number, open: (area: string) => boolean): number[] {
  const a = nearestOpen(nav, ax, az, open), b = nearestOpen(nav, bx, bz, open)
  if (a < 0 || b < 0) return []
  // closed areas: no links into them
  const g = nav.nodes.map((n) => ({ x: n.x, z: n.z, links: n.links.filter((l) => open(nav.nodes[l].area)) }))
  return route(g, a, b)
}

/** Where to head next along `path` from (x, z): skip a node already passed (nearer the next one than it is to it). */
export function nextPoint(nav: Nav, path: number[], x: number, z: number): [number, number] | null {
  if (path.length < 2) return null
  let k = 0
  while (k + 1 < path.length) {
    const a = nav.nodes[path[k]], b = nav.nodes[path[k + 1]]
    const passed = Math.hypot(b.x - x, b.z - z) < Math.hypot(b.x - a.x, b.z - a.z) || Math.hypot(a.x - x, a.z - z) < 0.6
    if (!passed) break
    k++
  }
  const n = nav.nodes[path[k]]
  return k >= path.length - 1 ? null : [n.x, n.z]
}

/** The nearest walkable point to (x, z), `pad` m in from the walls. */
export function clampToNav(nav: Nav, x: number, z: number, pad = 0.28): [number, number] {
  let bx = x, bz = z, bd = Infinity
  for (const r of nav.rects) {
    const cx = Math.min(Math.max(x, r.x0 + pad), r.x1 - pad), cz = Math.min(Math.max(z, r.z0 + pad), r.z1 - pad)
    const d = (cx - x) ** 2 + (cz - z) ** 2
    if (d < bd) { bd = d; bx = cx; bz = cz }
  }
  return [bx, bz]
}
