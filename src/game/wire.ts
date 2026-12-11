// Barbed wire for no-man's-land, built once with the map (map.ts calls buildWire).
//
// What a WW1 wire belt looked like: rows of iron screw pickets and wooden posts, four or five strands
// strung between them sagging under their own weight, and concertina coils (loops of wire about a metre
// across, clipped so neighbouring loops lean opposite ways) run along the front. Shelling leaves bays
// crushed flat, coils torn open, strands snapped and hanging, and gaps blown clean through.
//
// Wire is a few millimetres thick: as real tubes it would cost far too many triangles, so each piece is a
// flat ribbon turned to face the trench (the way it is always seen), 2 triangles a piece. Barbs (small
// crossed twists every ~25 cm) are real geometry only on the line nearest the trench; further out the
// ribbons are a little wider, so the wire still reads at 20 m instead of breaking up into specks.
// Everything goes into one merged mesh (one draw call), plus the pickets and posts (map.ts merges those
// with its iron and wood). Wire is not solid: bullets pass through it.
import * as THREE from 'three'

export interface WireLine { z: number; gaps: [number, number][] }

/** Tuning. */
export const WIRE = {
  /** Ribbon width (m) on the nearest line; further lines are wider by `widen` per line. */
  width: 0.008, widen: 0.5,
  /** Concertina loop radius (m), loops per metre, segments per loop. */
  coilR: 0.42, loopsPerM: 2.7, loopSegs: 12,
  /** Share of bays with a coil, and of those, crushed or torn open by shelling. */
  coilChance: 0.62, crushed: 0.25,
  /** Strands per bay and the chance one is snapped and hanging. */
  strands: 4, snapped: 0.12,
  /** Barb spacing along the strands of the nearest line (m). */
  barbEvery: 0.26,
  /** Picket spacing (m) and the share that are wooden posts. */
  bay: 2.6, wood: 0.35,
  /** Lanes cut through every line for our own patrols (x), zig-zagging a little line to line, and their width. */
  /** The strands are drawn in pieces this long (m) along the line, so what's out of view isn't drawn. */
  chunk: 42,
  lanes: [-62, -21, 24, 66], laneW: 3.6, // at the front ladders (map.ts T.over)
  /** Walking into wire: how deep the belt is either side of its line (m), how much it slows you at its
   *  heart, how often it rattles while you push through (s), and the damage every `cutEvery` s of pushing. */
  belt: 0.85, slow: 0.78, rattle: 0.45, cut: 3, cutEvery: 1.1,
}

/** Colour of the wire: dark rusted iron. */
export function wireMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: 0x3b3029, roughness: 0.55, metalness: 0.55, side: THREE.DoubleSide })
}

/**
 * Build the wire. rnd: the map's seeded random; height(x, z): the ground there; lines: z of each line
 * (nearest the trench first); x range. Returns the gaps per line (for the zombies), the wire mesh
 * geometry, and picket / post geometries for map.ts to merge with its iron and wood.
 */
export function buildWire(rnd: () => number, height: (x: number, z: number) => number, lines: number[], x0 = -104, x1 = 104): {
  wire: WireLine[]; geometry: THREE.BufferGeometry; chunks: THREE.BufferGeometry[]; pickets: THREE.BufferGeometry[]; posts: THREE.BufferGeometry[]
} {
  const W = WIRE
  const pos: number[] = []
  const nor: number[] = []
  const wire: WireLine[] = []
  const pickets: THREE.BufferGeometry[] = []
  const posts: THREE.BufferGeometry[] = []
  const a = new THREE.Vector3(), b = new THREE.Vector3(), t = new THREE.Vector3(), w = new THREE.Vector3()
  const VIEW = new THREE.Vector3(0, 0, 1) // seen from the trench (+z)
  let width = W.width

  /** One ribbon piece from p to q, its width across the line of sight. */
  const seg = (p: THREE.Vector3, q: THREE.Vector3, wd = width) => {
    t.subVectors(q, p)
    w.crossVectors(t, VIEW)
    if (w.lengthSq() < 1e-10) w.set(0, 1, 0)
    w.normalize().multiplyScalar(wd / 2)
    const n = t.clone().cross(w).normalize()
    const v = [p.x - w.x, p.y - w.y, p.z - w.z, p.x + w.x, p.y + w.y, p.z + w.z, q.x + w.x, q.y + w.y, q.z + w.z, q.x - w.x, q.y - w.y, q.z - w.z]
    for (const i of [0, 1, 2, 0, 2, 3]) {
      pos.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2])
      nor.push(n.x, n.y, n.z)
    }
  }
  /** A polyline. */
  const run = (pts: THREE.Vector3[]) => { for (let i = 1; i < pts.length; i++) seg(pts[i - 1], pts[i]) }
  /** A barb: two short crossed spikes twisted round the strand at p. */
  const barb = (p: THREE.Vector3, dir: THREE.Vector3) => {
    const s = 0.022
    for (let k = 0; k < 2; k++) {
      const ang = k * Math.PI / 2 + rnd() * 0.6
      const off = new THREE.Vector3(0, Math.cos(ang), Math.sin(ang)).multiplyScalar(s)
      off.addScaledVector(dir, (rnd() - 0.5) * s)
      seg(a.copy(p).sub(off), b.copy(p).add(off), width * 0.8)
    }
  }

  lines.forEach((wz, li) => {
    width = W.width * (1 + li * W.widen)
    const gaps: [number, number][] = []
    // two or three gaps blown through each line (where zombies come through faster)
    for (let g = 0; g < 2 + Math.floor(rnd() * 2); g++) { const gx = -50 + rnd() * 100; gaps.push([gx - 1.5, gx + 1.5]) }
    // the patrol lanes, cut clean (each line's gap a little to the side of the last: a zig-zag)
    for (const lx of W.lanes) { const gx = lx + (li % 2 ? 1.2 : -1.2); gaps.push([gx - W.laneW / 2, gx + W.laneW / 2]) }
    wire.push({ z: wz, gaps })
    const inGap = (x: number) => gaps.some(([g0, g1]) => x > g0 && x < g1)
    let prev: THREE.Vector3[] | null = null
    for (let x = x0; x <= x1; x += W.bay) {
      const z = wz + (rnd() - 0.5) * 0.6
      if (inGap(x)) { prev = null; continue }
      const y0 = height(x, z)
      // ---- the picket: an iron screw picket, or a wooden post; some knocked askew
      const wood = rnd() < W.wood
      const h = (wood ? 1.0 : 1.15) + rnd() * 0.3
      const lean = (rnd() - 0.5) * (rnd() < 0.15 ? 0.9 : 0.25)
      const pk = wood ? new THREE.BoxGeometry(0.075, h, 0.075) : new THREE.CylinderGeometry(0.016, 0.02, h, 6)
      pk.translate(0, h / 2 - 0.12, 0)
      pk.rotateZ(lean)
      pk.rotateY(rnd() * 3)
      pk.translate(x, y0, z)
      ;(wood ? posts : pickets).push(pk)
      const top = [0.2, 0.48, 0.76, h - 0.2].slice(0, W.strands).map((yy) => new THREE.Vector3(x - Math.sin(lean) * yy, y0 + yy * Math.cos(lean), z))
      // ---- strands from the last picket: sagging, some snapped and hanging down
      if (prev) for (let k = 0; k < top.length; k++) {
        const p0 = prev[k], p1 = top[k]
        const sagD = 0.05 + rnd() * 0.08
        const snap = rnd() < W.snapped ? 0.3 + rnd() * 0.4 : -1
        const pts: THREE.Vector3[] = []
        const n = 6
        for (let s = 0; s <= n; s++) {
          const u = s / n
          const p = new THREE.Vector3().lerpVectors(p0, p1, u)
          p.y -= Math.sin(u * Math.PI) * sagD
          p.z += (rnd() - 0.5) * 0.03
          if (snap > 0 && u > snap) {
            // past the break the end hangs from the far picket toward the mud
            const hang = (u - snap) / (1 - snap)
            p.y = Math.max(height(p.x, p.z) + 0.02, p.y - (1 - hang) * 0.9)
          }
          pts.push(p)
        }
        if (snap > 0) { run(pts.slice(0, Math.ceil(snap * n) + 1)); run(pts.slice(Math.ceil(snap * n) + 1)) } else run(pts)
        // barbs on the nearest line only
        if (li === 0 && k >= 1) {
          const dir = t.subVectors(p1, p0).normalize().clone()
          const L = p0.distanceTo(p1)
          for (let d = rnd() * W.barbEvery; d < L; d += W.barbEvery) {
            const u = d / L
            const i = Math.min(n - 1, Math.floor(u * n))
            const f = u * n - i
            barb(a.lerpVectors(pts[i], pts[i + 1], f).clone(), dir)
          }
        }
      }
      // ---- a concertina coil along the bay in front of the pickets
      if (rnd() < W.coilChance) {
        const crushed = rnd() < W.crushed
        const torn = crushed && rnd() < 0.5 ? x + rnd() * W.bay : Infinity
        const r = W.coilR * (0.85 + rnd() * 0.3)
        const loops = Math.round(W.bay * W.loopsPerM)
        const cz = z - 0.55
        for (let l = 0; l < loops; l++) {
          const lx = x + (l + 0.5) * (W.bay / loops)
          if (lx > torn && lx < torn + 0.8) continue // blown open here
          const ry = r * (crushed ? 0.45 + rnd() * 0.25 : 0.9 + rnd() * 0.15)
          const rz = r * (0.9 + rnd() * 0.2)
          const gy = height(lx, cz) + ry * 0.92
          // neighbouring loops lean hard opposite ways (that is how the coil is clipped), so seen from
          // the front they cross into a tangle instead of a row of rings
          const tiltL = (l % 2 ? 1 : -1) * (0.45 + rnd() * 0.3)
          const twist = (rnd() - 0.5) * 0.5
          const pts: THREE.Vector3[] = []
          const ph = rnd() * 6.28
          for (let s = 0; s <= W.loopSegs; s++) {
            const ang = ph + (s / W.loopSegs) * Math.PI * 2
            const wob = 1 + (rnd() - 0.5) * 0.22
            const yy = Math.sin(ang) * ry * wob, zz = Math.cos(ang) * rz * wob
            pts.push(new THREE.Vector3(lx + yy * Math.sin(twist) + zz * Math.sin(tiltL), gy + yy, cz + zz * Math.cos(tiltL)))
          }
          if (pts.length) pts[pts.length - 1].copy(pts[0]).add(t.set((rnd() - 0.5) * 0.05, 0, 0))
          // the loop's lowest part sits in the mud, not under it
          for (const p of pts) p.y = Math.max(p.y, height(p.x, p.z) + 0.015)
          run(pts)
          // the coil's loops are clipped to their neighbours along the top and bottom
          if (l > 0 && !crushed) {
            const top = new THREE.Vector3(lx - W.bay / loops, gy + ry * 0.95, cz)
            seg(top, new THREE.Vector3(lx, gy + ry * 0.95, cz))
          }
        }
      }
      prev = top
    }
  })

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  geometry.computeBoundingSphere()
  // the same strands cut into WIRE.chunk-metre pieces along x, so the camera skips the ones behind or beside it
  const nb = Math.max(1, Math.ceil((x1 - x0) / W.chunk))
  const cp: number[][] = Array.from({ length: nb }, () => []), cn: number[][] = Array.from({ length: nb }, () => [])
  for (let i = 0; i < pos.length; i += 9) {
    const b = Math.min(nb - 1, Math.max(0, Math.floor((pos[i] - x0) / W.chunk)))
    for (let k = 0; k < 9; k++) { cp[b].push(pos[i + k]); cn[b].push(nor[i + k]) }
  }
  const chunks = cp.filter((x) => x.length).map((x) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(x, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(cn[cp.indexOf(x)], 3))
    g.computeBoundingSphere()
    return g
  })
  return { wire, geometry, chunks, pickets, posts }
}

/**
 * The player against the wire: inside a belt (not in a gap) you are slowed, the wire rattles as you push
 * through, and it cuts you now and then. game.ts calls update() each frame and applies `slow` to the
 * player's speed and `hurt` (damage, usually 0) to their health.
 */
export class WireSnag {
  private rattleT = 0
  private cutT = 0
  /** How deep in wire (0..1) the last update found the player. */
  depth = 0
  constructor(private lines: WireLine[], private play: (name: string, volume: number) => void) {}

  /** How deep (0..1) the point is inside a wire belt: 0 clear of it or in a gap, 1 at the heart of the coils. */
  at(x: number, z: number): number {
    let k = 0
    for (const l of this.lines) {
      const d = Math.abs(z - l.z)
      if (d > WIRE.belt) continue
      if (l.gaps.some(([g0, g1]) => x > g0 + 0.25 && x < g1 - 0.25)) continue
      k = Math.max(k, 1 - d / WIRE.belt)
    }
    return Math.min(1, k * 1.6)
  }

  update(dt: number, x: number, z: number, speed: number): { slow: number; hurt: number } {
    const k = (this.depth = this.at(x, z))
    if (k <= 0) { this.cutT = 0; return { slow: 1, hurt: 0 } }
    let hurt = 0
    if (speed > 0.25) {
      this.rattleT -= dt
      if (this.rattleT <= 0) { this.rattleT = WIRE.rattle * (0.7 + Math.random() * 0.6); this.play('wire', 0.5 + 0.4 * k) }
      this.cutT += dt * k
      if (this.cutT > WIRE.cutEvery) { this.cutT = 0; hurt = WIRE.cut }
    }
    return { slow: 1 - WIRE.slow * k, hurt }
  }
}
