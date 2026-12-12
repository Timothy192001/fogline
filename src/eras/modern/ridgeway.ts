// Genre C2 (pure): Ridgeway's layout, fixed coordinates (reference/genre/RIDGEWAY_LAYOUT.md draws it).
// A 3 x 3 grid of 40 m cells with 10 m roads between: the Holdfast in the middle, six search blocks and two open lots
// around it, a ring road at the edge. x east, z south (three.js), metres, ground at y 0. North = -z.
import type { BlockId } from './outposts.ts'

/** Tim: the town plan. cell = block size; road = road width; size = whole map. */
export const TOWN = { cell: 40, road: 10, size: 160 }
/** Centre of grid cell i (-1, 0, 1) along one axis. */
export const cellCentre = (i: number): number => i * (TOWN.cell + TOWN.road)

export interface Block { id: BlockId | 'holdfast' | 'lot-nw' | 'lot-se'; name: string; gx: number; gz: number; search: boolean }
/** Which block sits in which cell (gx, gz from -1 to 1; north is gz -1). */
export const BLOCKS: Block[] = [
  { id: 'grocer', name: 'Grocer', gx: 0, gz: -1, search: true },
  { id: 'pharmacy', name: 'Pharmacy', gx: 1, gz: -1, search: true },
  { id: 'lot-nw', name: 'Car park', gx: -1, gz: -1, search: false },
  { id: 'hardware', name: 'Hardware', gx: -1, gz: 0, search: true },
  { id: 'holdfast', name: 'The Holdfast', gx: 0, gz: 0, search: false },
  { id: 'police', name: 'Police Post', gx: 1, gz: 0, search: true },
  { id: 'houses', name: 'Houses', gx: -1, gz: 1, search: true },
  { id: 'school', name: 'School', gx: 0, gz: 1, search: true },
  { id: 'lot-se', name: 'Playing field', gx: 1, gz: 1, search: false },
]

export interface Rect { x0: number; x1: number; z0: number; z1: number }
export function blockRect(b: { gx: number; gz: number }): Rect {
  const cx = cellCentre(b.gx), cz = cellCentre(b.gz), h = TOWN.cell / 2
  return { x0: cx - h, x1: cx + h, z0: cz - h, z1: cz + h }
}

/** The Holdfast: a 40 x 30 m fenced lot (the buildable yard) with the petrol station, shop (Command Desk) and car wash. */
export const HOLDFAST = {
  yard: { x0: -20, x1: 20, z0: -15, z1: 15 } as Rect,
  shop: { x: -12, z: -9, w: 12, d: 8 },
  forecourt: { x: 6, z: -8, w: 14, d: 10 },
  carwash: { x: 13, z: 9, w: 8, d: 6 },
  commandDesk: { x: -12, z: -9 },
  gate: { x: 0, z: 15 },
}

export type Side = 'N' | 'E' | 'S' | 'W'
/** Two swarm entries per side, on the roads between blocks, at the map edge. */
export function entries(): { side: Side; x: number; z: number }[] {
  const e = TOWN.size / 2 - 2, r = (TOWN.cell + TOWN.road) / 2
  return [
    { side: 'N', x: -r, z: -e }, { side: 'N', x: r, z: -e },
    { side: 'S', x: -r, z: e }, { side: 'S', x: r, z: e },
    { side: 'E', x: e, z: -r }, { side: 'E', x: e, z: r },
    { side: 'W', x: -e, z: -r }, { side: 'W', x: -e, z: r },
  ]
}

/** Which block (if any) a point is in. */
export function blockAt(x: number, z: number): Block | null {
  for (const b of BLOCKS) { const r = blockRect(b); if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return b }
  return null
}
/** Is the point on a road (between blocks, or the ring road)? */
export function onRoad(x: number, z: number): boolean {
  return Math.abs(x) <= TOWN.size / 2 && Math.abs(z) <= TOWN.size / 2 && !blockAt(x, z)
}

// ---- Blockout (C2): placeholder buildings until the CC0 kits arrive (tools/incoming/, rule R10) ----

/** One piece of the blockout. solid: a closed building (you walk around it); wall: one wall of a search building
 *  (its room is open inside); roof: seen, not stood under; fence: the yard's fence; pad: a flat ground patch. */
export interface Part { kind: 'solid' | 'wall' | 'roof' | 'fence' | 'pad'; x0: number; x1: number; z0: number; z1: number; h: number; color: number }

/** Tim: blockout look. Colours per block; wall thickness; door width; search room size. */
export const BLOCKOUT = {
  wall: 0.3, door: 2.2, roomW: 14, roomD: 10, roomH: 3.6, fenceH: 2.2,
  colors: { grocer: 0x8a7a62, pharmacy: 0x7e8a8a, hardware: 0x8a6e52, houses: 0x9a8a72, school: 0x8a6a5a, police: 0x5e6a7a, holdfast: 0xa09a8a, lot: 0x3e3e3a, field: 0x3e4a32 } as Record<string, number>,
}

/** A search building: four walls with a door on the side facing the Holdfast, and a roof. */
export function room(cx: number, cz: number, w: number, d: number, h: number, door: Side, color: number): Part[] {
  const t = BLOCKOUT.wall, x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, g = BLOCKOUT.door / 2
  const out: Part[] = []
  const wallX = (z: number, side: Side) => side === door
    ? [{ kind: 'wall', x0, x1: cx - g, z0: z - t / 2, z1: z + t / 2, h, color }, { kind: 'wall', x0: cx + g, x1, z0: z - t / 2, z1: z + t / 2, h, color }]
    : [{ kind: 'wall', x0, x1, z0: z - t / 2, z1: z + t / 2, h, color }]
  const wallZ = (x: number, side: Side) => side === door
    ? [{ kind: 'wall', x0: x - t / 2, x1: x + t / 2, z0, z1: cz - g, h, color }, { kind: 'wall', x0: x - t / 2, x1: x + t / 2, z0: cz + g, z1, h, color }]
    : [{ kind: 'wall', x0: x - t / 2, x1: x + t / 2, z0, z1, h, color }]
  out.push(...(wallX(z0, 'N') as Part[]), ...(wallX(z1, 'S') as Part[]), ...(wallZ(x0, 'W') as Part[]), ...(wallZ(x1, 'E') as Part[]))
  out.push({ kind: 'roof', x0, x1, z0, z1, h: h + 0.2, color: 0x4a4440 })
  return out
}

/** The side of a block that faces the middle of town. */
export function towardCentre(b: { gx: number; gz: number }): Side {
  if (Math.abs(b.gx) >= Math.abs(b.gz)) return b.gx > 0 ? 'W' : 'E'
  return b.gz > 0 ? 'N' : 'S'
}

/** Every part of one block's blockout. */
export function blockParts(b: Block): Part[] {
  const r = blockRect(b), cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2
  const col = BLOCKOUT.colors[b.id] ?? BLOCKOUT.colors.lot
  const out: Part[] = []
  if (b.id === 'holdfast') {
    const y = HOLDFAST.yard, f = 0.15, H = BLOCKOUT.fenceH, g = 2
    out.push({ kind: 'pad', ...y, h: 0.02, color: 0x5a5852 })
    out.push({ kind: 'fence', x0: y.x0, x1: y.x1, z0: y.z0 - f, z1: y.z0 + f, h: H, color: 0x7a7a72 })
    out.push({ kind: 'fence', x0: y.x0 - f, x1: y.x0 + f, z0: y.z0, z1: y.z1, h: H, color: 0x7a7a72 })
    out.push({ kind: 'fence', x0: y.x1 - f, x1: y.x1 + f, z0: y.z0, z1: y.z1, h: H, color: 0x7a7a72 })
    out.push({ kind: 'fence', x0: y.x0, x1: HOLDFAST.gate.x - g, z0: y.z1 - f, z1: y.z1 + f, h: H, color: 0x7a7a72 })
    out.push({ kind: 'fence', x0: HOLDFAST.gate.x + g, x1: y.x1, z0: y.z1 - f, z1: y.z1 + f, h: H, color: 0x7a7a72 })
    const s = HOLDFAST.shop
    out.push(...room(s.x, s.z, s.w, s.d, 3.4, 'S', col))
    const fc = HOLDFAST.forecourt
    out.push({ kind: 'roof', x0: fc.x - fc.w / 2, x1: fc.x + fc.w / 2, z0: fc.z - fc.d / 2, z1: fc.z + fc.d / 2, h: 4.6, color: 0xc0c0b8 })
    for (const px of [-1, 1]) out.push({ kind: 'solid', x0: fc.x + px * 3 - 0.5, x1: fc.x + px * 3 + 0.5, z0: fc.z - 0.8, z1: fc.z + 0.8, h: 1.6, color: 0xb04030 })
    const cw = HOLDFAST.carwash
    out.push({ kind: 'solid', x0: cw.x - cw.w / 2, x1: cw.x + cw.w / 2, z0: cw.z - cw.d / 2, z1: cw.z - cw.d / 2 + 0.4, h: 3.2, color: 0x6a8aa0 })
    out.push({ kind: 'roof', x0: cw.x - cw.w / 2, x1: cw.x + cw.w / 2, z0: cw.z - cw.d / 2, z1: cw.z + cw.d / 2, h: 3.4, color: 0x6a8aa0 })
    return out
  }
  if (!b.search) { out.push({ kind: 'pad', ...r, h: 0.03, color: b.id === 'lot-se' ? BLOCKOUT.colors.field : BLOCKOUT.colors.lot }); return out }
  const door = towardCentre(b)
  // the search building sits on the side facing town; the rest of the block is closed buildings behind it
  const off = (TOWN.cell - BLOCKOUT.roomD) / 2 - 2
  const dx = door === 'E' ? off : door === 'W' ? -off : 0, dz = door === 'S' ? off : door === 'N' ? -off : 0
  const sideways = door === 'E' || door === 'W'
  out.push(...room(cx + dx, cz + dz, sideways ? BLOCKOUT.roomD : BLOCKOUT.roomW, sideways ? BLOCKOUT.roomW : BLOCKOUT.roomD, BLOCKOUT.roomH, door, col))
  if (b.id === 'houses') {
    // three more closed houses (the fourth house is the search building)
    for (const [hx, hz] of [[-10, -10], [10, -10], [-10, 10], [10, 10]]) {
      const x = cx + hx, z = cz + hz
      if (Math.hypot(x - (cx + dx), z - (cz + dz)) < 12) continue
      out.push({ kind: 'solid', x0: x - 4, x1: x + 4, z0: z - 4, z1: z + 4, h: 5.5, color: col })
    }
  } else {
    // a closed building behind, leaving a 4 m alley
    const bx = cx - dx * 0.9, bz = cz - dz * 0.9
    const w = sideways ? 14 : 30, d = sideways ? 30 : 14
    out.push({ kind: 'solid', x0: bx - w / 2, x1: bx + w / 2, z0: bz - d / 2, z1: bz + d / 2, h: b.id === 'school' ? 7 : 9, color: col })
  }
  return out
}

/** The whole town. */
export function townParts(): Part[] { return BLOCKS.flatMap(blockParts) }

/** The search room of a block (the inside of its walls), or null for the Holdfast and open lots. */
export function searchRoom(b: Block): Rect | null {
  if (!b.search) return null
  const roof = blockParts(b).find((p) => p.kind === 'roof')
  if (!roof) return null
  const t = BLOCKOUT.wall
  return { x0: roof.x0 + t, x1: roof.x1 - t, z0: roof.z0 + t, z1: roof.z1 - t }
}

/** Where `n` containers stand in a block's search room: along the walls, 0.7 m in, never in front of the door. */
export function containerSpots(b: Block, n: number): { x: number; z: number; yaw: number }[] {
  const r = searchRoom(b)
  if (!r || n <= 0) return []
  const door = towardCentre(b), inset = 0.7
  // walk the walls clockwise, skipping the door wall's middle 4 m
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2
  const cand: { x: number; z: number; yaw: number }[] = []
  const step = 2.2
  for (let x = r.x0 + 1.2; x <= r.x1 - 1.2; x += step) { cand.push({ x, z: r.z0 + inset, yaw: 0 }); cand.push({ x, z: r.z1 - inset, yaw: Math.PI }) }
  for (let z = r.z0 + 2.7; z <= r.z1 - 2.7; z += step) { cand.push({ x: r.x0 + inset, z, yaw: Math.PI / 2 }); cand.push({ x: r.x1 - inset, z, yaw: -Math.PI / 2 }) }
  const clear = cand.filter((p) => {
    const nearDoor = door === 'N' ? p.z < cz && Math.abs(p.x - cx) < 2.5 : door === 'S' ? p.z > cz && Math.abs(p.x - cx) < 2.5 : door === 'W' ? p.x < cx && Math.abs(p.z - cz) < 2.5 : p.x > cx && Math.abs(p.z - cz) < 2.5
    return !nearDoor
  })
  // spread them out: take every k-th
  const out: { x: number; z: number; yaw: number }[] = []
  const k = clear.length / n
  for (let i = 0; i < n && i * k < clear.length; i++) out.push(clear[Math.floor(i * k)])
  return out
}

const SOLID = (p: Part) => p.kind === 'solid' || p.kind === 'wall' || p.kind === 'fence'
let solidCache: Part[] | null = null
/** Inside (or within `pad` of) a building or wall. */
export function blockedAt(x: number, z: number, pad = 0): boolean {
  solidCache ??= townParts().filter(SOLID)
  return solidCache.some((p) => x > p.x0 - pad && x < p.x1 + pad && z > p.z0 - pad && z < p.z1 + pad)
}

/** The open ground of a block furthest from its buildings (a nest grows here; an outpost's flag stands here). */
export function openSpot(b: Block): { x: number; z: number } {
  const r = blockRect(b), parts = blockParts(b).filter(SOLID)
  let best = { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 }, bestD = -1
  for (let x = r.x0 + 4; x <= r.x1 - 4; x += 2) for (let z = r.z0 + 4; z <= r.z1 - 4; z += 2) {
    let d = 99
    for (const p of parts) d = Math.min(d, Math.hypot(Math.max(p.x0 - x, 0, x - p.x1), Math.max(p.z0 - z, 0, z - p.z1)))
    if (d > bestD + 1e-9) { bestD = d; best = { x, z } }
  }
  return best
}
