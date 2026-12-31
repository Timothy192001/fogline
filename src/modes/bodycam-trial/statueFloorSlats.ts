import { decayNoise, generator, type Sheet } from './asylum.ts'

const width = 0.68, length = 1.04, rail = 0.032, cap = 0.044
const half = width / 2, end = length / 2, shoulder = end - cap

// Across the aisle from the shelf brackets. Keep the long grain parallel
// to the dado, with the broken end facing the corridor entrance.
export function gratePosition({ x, y, z }: { x: number; y: number; z: number }) {
  if (y === 0 && Math.abs(x - 1.945) < 0.01 && Math.abs(z + 4.55) < 0.01) {
    return { x: x - 0.87, z: z + 0.92 }
  }
}

// Centre, width, sideways drift from one end to the other, and stain.
// The first and last openings are a little tighter against the rails.
const slats = [
  [-0.249, 0.059,  0.004, 0.85],
  [-0.149, 0.064, -0.003, 1.06],
  [-0.047, 0.054,  0.008, 0.72],
  [ 0.053, 0.061, -0.005, 1.12],
  [ 0.151, 0.056, -0.002, 0.91],
  [ 0.251, 0.063,  0.003, 0.75],
] as const

export const tileSize = 256
const lane = 25

/** A single sheet, in draw order from the bottom of the slots up.
 * The outer two vertices of each section roll over into the recess.
 * All dimensions, including the crown, fit under the 3 mm boot patches. */
export function buildFloorSlats(): Sheet {
  const sheet: Sheet = { position: [], normal: [], color: [], uv: [], index: [] }
  const { position, normal, color, uv, index } = sheet
  const random = generator(8302)
  const inside = half - rail
  for (const z of [-shoulder, shoulder]) {
    for (const x of [-inside, inside]) {
      position.push(x, 0.0004, z)
      normal.push(0, 1, 0)
      color.push(0.022, 0.026, 0.031)
      uv.push(0.5 + x, 0.5 + z)
    }
  }
  index.push(0, 2, 1, 1, 2, 3)

  function board(slot: number, centre: number, breadth: number, drift: number, stain: number) {
    const cross = slot >= 8
    const run = cross ? half : shoulder - (slot < 6 ? 0.002 : 0)
    const height = 0.0021 + random() * 0.0006
    const bevel = 0.0035
    // Start the last crosspiece with a torn diagonal, including a splinter
    // left proud of the cut. The missing wedge exposes the original floor.
    const sections = slot === 9
      ? [[0, 0.033], [0.027, 0.022], [0.045, 0.024], [0.053, 0.012], [0.086, 0]]
      : [[0, 0], [0.034, 0]]
    sections.push([run * 0.68, 0], [run * 1.23, 0], [2 * run - 0.034, 0], [2 * run, 0])
    for (const [distance, chip] of sections) {
      const along = distance - run, middle = centre + drift * along / (2 * run)
      const wear = slot < 6 ? 0.003 * random() : 0
      const left = middle - breadth / 2 + chip + wear
      const right = middle + breadth / 2 - wear * 0.5
      const tint = stain * (distance === 0 || distance === 2 * run ? 0.54 : 0.9 + random() * 0.2)
      const row = position.length / 3
      for (const [across, slope] of [[left, -1], [left + bevel, 0], [right - bevel, 0], [right, 1]]) {
        const y = slope ? 0.0006 : height
        if (cross) {
          position.push(along, y, -across)
          normal.push(0, slope ? 0.8 : 1, -0.6 * slope)
        } else {
          position.push(across, y, along)
          normal.push(0.6 * slope, slope ? 0.8 : 1, 0)
        }
        const u = 0.5 + (across - middle) / breadth
        uv.push((slot * lane + 3 + u * 19) / tileSize, distance / (2 * run))
        const value = tint * (chip && across === left + bevel ? 1.95 : slope ? 0.38 : 1)
        color.push(value, value, value)
      }
      if (distance > 0) {
        for (let i = row; i < row + 3; i++) index.push(i - 4, i, i - 3, i - 3, i, i + 1)
      }
    }
  }
  slats.forEach(([x, w, drift, stain], i) => board(i, x, w, drift, stain))
  for (const side of [-1, 1]) {
    board(side < 0 ? 6 : 7, side * (half - rail / 2), rail, 0, 0.74)
    board(side < 0 ? 8 : 9, -side * (end - cap / 2), cap, 0, 0.89)
  }
  return sheet
}

/** Ten cuts of grey-brown timber. Bake the worn fibres and iron stains
 * into the mip chain so no extra geometry shimmers in the reverse view. */
export function wornTimber() {
  const pixels = decayNoise(tileSize), random = generator(127)
  const fibres = Float32Array.from({ length: tileSize }, random)
  for (let y = 0; y < tileSize; y++) {
    for (let x = 0; x < tileSize; x++) {
      const p = 4 * (y * tileSize + x)
      const cloud = pixels[p] / 255, pits = pixels[p + 1] / 255
      const u = x % lane - 12
      const grain = fibres[Math.floor(x + 1 + 4 * cloud + 0.7 * Math.sin(y * 0.058)) % tileSize]
      const worn = Math.max(0, Math.min(1, (cloud - 0.45) * 2.6 + Math.abs(u) * 0.043))
      const d = Math.hypot(u + Math.sin(x - u + y * 0.01) * 1.5, (Math.min(y, 255 - y) - 7) * 1.3)
      const rust = d < 2 ? 0.1 : d < 5 ? 0.43 + 0.5 * pits : 1
      const value = (0.23 + grain * 0.54 + pits * 0.72 + 0.26 * random()) * rust
      pixels[p] = (13 + 19 * worn) * value
      pixels[p + 1] = (7 + 16 * worn) * value
      pixels[p + 2] = (4 + 13 * worn) * value
    }
  }
  return pixels
}
