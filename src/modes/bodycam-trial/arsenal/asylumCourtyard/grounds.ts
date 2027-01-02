import { Builder, generator, type Vec } from '../../asylum.ts'
import { beds, lamps, trees } from './layout.ts'

const pi = Math.PI

/** One bare crown, with a crooked leader, forked boughs and exposed roots.
 * Radius follows the branch order so twigs disappear gradually in the mist. */
export function treeModel() {
  const random = generator(765)
  const b = new Builder(random)
  function limb(start: Vec, yaw: number, up: number, length: number, r: number, depth: number) {
    const reach = length * Math.cos(up)
    const end: Vec = [start[0] + Math.cos(yaw) * reach, start[1] + length * Math.sin(up),
      start[2] + Math.sin(yaw) * reach]
    b.tube('wood', start, end, r, depth ? r * 0.69 : 0.003, depth > 1 ? 5 : 3, 0.94)
    if (!depth) return
    limb(end, yaw + random() - 0.45, up + 0.62 * random() - 0.22, length * 0.78, r * 0.72, depth - 1)
    limb(end, yaw + (random() > 0.5 ? 1 : -1) * (0.49 + random()), up + random() - 0.44,
      length * 0.63, r * 0.46, depth - 1)
  }
  let start: Vec = [0, 0.12, 0]
  for (let i = 0; i < 9; i++) {
    const end: Vec = [0.24 * Math.sin(i * 1.2), 1.25 + 0.72 * i, 0.22 * Math.cos(i * 1.7)]
    // Translate horizontal rings together so each segment shares the
    // previous crown of vertices even where the leader changes direction.
    const first = b.sheets.get('wood')?.position.length ?? 0
    b.tube('wood', [0, start[1], 0], [0, end[1], 0], i ? 0.257 - i * 0.027 : 0.39, 0.23 - i * 0.027, 9, 0.7)
    const positions = b.sheets.get('wood')!.position
    for (let j = first; j < positions.length; j += 6) {
      positions[j] += start[0]
      positions[j + 2] += start[2]
      positions[j + 3] += end[0]
      positions[j + 5] += end[2]
    }
    const a = i * 2.4
    b.tube('wood', [0, 0.83, 0], [0.78 * Math.cos(a), 0.25, 0.78 * Math.sin(a)], 0.14, 0.022, 5)
    if (i >= 2) limb(end, a, 0.14 + 0.65 * random(), 1.47 - i * 0.073, 0.15 - i * 0.013, 4)
    if (i >= 3) limb(end, a + pi, 0.53 + random(), 0.83, 0.072, 3)
    start = end
  }
  return b.sheets.get('wood')!
}

export function fenceModel() {
  const b = new Builder(generator(413))
  for (const y of [0.94, 2.07, 2.25]) b.box('iron', [0, y, 0], [2, 0.055, 0.064])
  for (let i = 0; i < 11; i++) {
    const x = (i - 5) * 2 / 11
    b.box('iron', [x, 1.54, 0], [0.034, 1.83, 0.034])
    b.tube('iron', [x, 2.36, 0], [x, 2.54, 0], 0.062, 0.002, 4, 1.45)
  }
  return b.sheets.get('iron')!
}

function gate(b: Builder) {
  for (const s of [-1, 1]) {
    const x = s * 2.55
    b.box('wall', [x, 1.81, -21.5], [0.72, 3.62, 0.72], 0.048)
    for (const y of [0.2, 2.04, 3.43, 3.62]) {
      b.box('wall', [x, y, -21.5], [0.88, y < 1 ? 0.38 : 0.16, 0.88], 0.023, 0.8)
    }
    b.tube('iron', [x, 3.7, -21.5], [x, 4.19, -21.5], 0.28, 0.04, 8)
    for (const dx of [0.06, 2.12]) b.box('iron', [s * dx, 1.55, -21.54], [0.11, 3.08, 0.16], 0.01)
    for (const y of [0.25, 0.74, 2.21]) b.box('iron', [s * 1.08, y, -21.54], [2.15, 0.1, 0.12])
    b.box('iron', [s * 1.08, 0.49, -21.54], [2, 0.45, 0.045], 0.01, 0.57)
    let prev = 3.4
    for (let i = 1; i <= 14; i++) {
      const dx = 0.153 * i, top = 3.05 + 0.35 * Math.cos(pi * dx / 2.14)
      b.tube('iron', [s * (dx - 0.153), prev, -21.54], [s * dx, top, -21.54], 0.048, 0.048, 6)
      prev = top
      b.box('iron', [s * dx, top / 2 + 0.11, -21.54], [0.044, top - 0.02, 0.044], 0, 1.34)
      b.tube('iron', [s * dx, top + 0.1, -21.54], [s * dx, top + 0.36, -21.54], 0.078, 0.001, 4, 1.74)
      if (i % 2) b.place([s * dx, 2.41, -21.54], 0, () =>
        b.box('iron', [0, 0, 0], [0.174, 0.174, 0.057], 0.012, 1.8), pi / 4)
    }
    b.tube('iron', [s * 0.04, 3.4, -21.54], [0, 3.97, -21.54], 0.083, 0.003, 4, 2)
  }
  // Double wrap of chain. Alternate the link planes, with a shallow sag.
  for (const sign of [-1, 1]) {
    for (let i = -7; i <= 7; i++) {
      const x = i * 0.046
      b.place([x, 1.23 + sign * x * 0.51 + x * x, -21.408 + 0.024 * sign], i % 2 ? 1.05 : 0, () => {
        for (const s of [-1, 1]) {
          b.box('iron', [0, s * 0.018, 0], [0.076, 0.014, 0.014], 0, 2)
          b.box('iron', [s * 0.036, 0, 0], [0.014, 0.038, 0.014], 0, 2)
        }
      }, sign * 0.51)
    }
  }
  for (const x of [-0.05, 0.05]) b.box('iron', [x, 1.168, -21.343], [0.023, 0.13, 0.03], 0.006, 2.7)
  b.box('iron', [0, 1.23, -21.343], [0.112, 0.025, 0.03], 0.008, 2.7)
  b.box('paper', [0, 1.064, -21.343], [0.181, 0.149, 0.075], 0.014, 1.43)
  b.box('glass', [0, 1.063, -21.3], [0.024, 0.054, 0.018])
}

export function grounds(b: Builder, glow: Builder) {
  const random = generator(617)
  gate(b)
  for (const s of [-1, 1]) {
    b.box('wall', [6.75 * s, 0.36, -21.56], [8.5, 0.72, 0.45])
    b.box('wall', [6.75 * s, 0.72, -21.56], [8.5, 0.12, 0.55], 0.025, 0.6)
    b.box('wall', [10.77 * s, 1.73, -12.5], [0.42, 3.46, 18.9])
    b.box('wall', [10.77 * s, 3.48, -12.5], [0.46, 0.16, 18.9], 0.02, 0.5)
    for (let i = 1; i <= 4; i++) {
      b.box('wall', [s * (2.55 + 2 * i), 1.37, -21.56], [0.44, 2.74, 0.52])
      b.box('wall', [s * (2.55 + 2 * i), 2.77, -21.56], [0.57, 0.16, 0.65], 0.02)
    }
  }
  for (const [x, z, w, d] of beds) {
    b.box('wood', [x, 0.15, z], [w, 0.3, d], 0, 0.53)
    for (const s of [-1, 1]) {
      b.box('wall', [x + s * (w / 2 - 0.09), 0.2, z], [0.18, 0.4, d], 0.022, 0.67)
      b.box('wall', [x, 0.2, z + s * (d / 2 - 0.09)], [w - 0.36, 0.4, 0.18], 0.022, 0.69)
    }
    // Coarse abandoned garden grass in irregular clumps.
    for (let i = 0; i < w * d * 3.2; i++) {
      const px = x + (random() - 0.5) * (w - 0.38), pz = z + (random() - 0.5) * (d - 0.38)
      for (let j = 0; j < 6; j++) {
        b.tube('paper', [px, 0.29, pz], [px + random() * 0.43 - 0.22, 0.4 + random() * 0.48, pz + random() * 0.43 - 0.22],
          0.024, 0.001, 3, 0.06 + random() * 0.32)
      }
    }
  }
  for (const [x, z] of trees) {
    for (let j = 0; j < 42; j++) {
      const dx = random() * 5 - 2.5, dz = random() * 5 - 2.5
      if (Math.abs(x + dx) > 10.5 || z + dz > -3.7) continue
      b.place([x + dx, 0.013, z + dz], random() * pi, () =>
        b.box('wood', [0, 0, 0], [0.08 + random() * 0.15, 0.014, 0.054], 0, 0.5 + random() * 3), random() * 0.09)
    }
  }
  for (const [x, y, z] of lamps.slice(0, 4)) {
    const dir = z < -20 ? 1 : -1
    b.box('iron', [x, y + 0.26, z - dir * 0.15], [0.05, 0.05, 0.4])
    glow.box('paper', [x, y, z], [0.18, 0.36, 0.18])
    for (const s of [-1, 1]) {
      b.box('iron', [x, y + 0.18 * s, z], [0.27, 0.05, 0.27], 0.008)
      for (const t of [-1, 1]) b.box('iron', [x + 0.093 * s, y, z + 0.093 * t], [0.022, 0.37, 0.022])
    }
    b.tube('iron', [x, y + 0.2, z], [x, y + 0.33, z], 0.211, 0.032, 4)
  }
}
