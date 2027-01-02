// The floor shader reads repeating RGBA decay noise in metre-space UVs.
// Sample the same texel centres, including across the wrap at negative UVs.
interface Noise { data: Uint8Array; width: number; height: number }

export function tileWater({ data, width, height }: Noise, x: number, z: number) {
  function channel(u: number, v: number, c: number) {
    const px = (u - Math.floor(u)) * width - 0.5, py = (v - Math.floor(v)) * height - 0.5
    const i = Math.floor(px), j = Math.floor(py)
    const row = (y: number) => {
      const start = (y + height) % height * width
      const a = data[4 * (start + (i + width) % width) + c]
      const b = data[4 * (start + (i + 1) % width) + c]
      return a + (b - a) * (px - i)
    }
    return (row(j) * (1 - py + j) + row(j + 1) * (py - j)) / 255
  }
  const fine = channel(x * 1.3, z * 1.3, 1)
  const depth = channel(x * 0.13 + 0.41, z * 0.13 + 0.41, 2) + 0.1 * (fine - 0.5)
  const t = Math.min(1, Math.max(0, (depth - 0.57) / (0.68 - 0.57)))
  return t * t * (3 - 2 * t)
}

interface Point { x: number; y: number; z: number }

/** A crown for steep shots, a forward fan for grazing ones. Speeds in m/s.
 * At most 0.58 s airborne, so four bursts cover the 150 ms fire interval. */
export function throwDrop(at: Point, way: Point, random: () => number) {
  const angle = 2 * Math.PI * random()
  const spread = 0.35 + random()
  const carry = 0.45 + random()
  return {
    x: at.x, y: at.y, z: at.z, floor: at.y,
    vx: spread * Math.cos(angle) + carry * way.x,
    vz: spread * Math.sin(angle) + carry * way.z,
    vy: (0.85 + 1.95 * random()) * (0.72 - 0.28 * way.y),
    radius: 0.004 + 0.005 * random(),
  }
}

/** Stop on first contact. Water leaves no resting particles on the tiles. */
export function fallDrop(drop: ReturnType<typeof throwDrop>, dt: number) {
  drop.x += drop.vx * dt
  drop.z += drop.vz * dt
  drop.y += (drop.vy - 4.9 * dt) * dt
  drop.vy -= 9.8 * dt
  return drop.y > drop.floor || drop.vy > 0
}
