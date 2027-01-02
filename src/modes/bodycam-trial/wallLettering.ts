// Stencilled notices on the plaster. Metres, Y up. No three import, so node
// can test it. Drawn by wallLetteringPaint.ts, inside the wall's own shader.
import { HALL } from './asylum.ts'

export type Wall = 'left' | 'right' | 'far' | 'near'
export interface Notice {
  wall: Wall
  /** Middle of the notice: z on the side walls, x on the end walls. */
  at: number
  y: number
  lines: readonly string[]
  /** Height of a capital. */
  cap: number
}

/** `>` is an arrow to the reader's right. The paint peels where the wall says,
 * so these sit where most of each word has survived. */
export const NOTICES: readonly Notice[] = [
  { wall: 'far', at: 0.15, y: 3.1, lines: ['WARD 4'], cap: 0.22 },
  { wall: 'far', at: -1.6, y: 1.9, lines: ['NO PATIENTS', 'BEYOND', 'THIS POINT'], cap: 0.12 },
  { wall: 'left', at: -1.47, y: 1.9, lines: ['WARD 4', '>'], cap: 0.24 },
  { wall: 'right', at: -1.08, y: 1.95, lines: ['SILENCE'], cap: 0.34 },
  { wall: 'near', at: 0.2, y: 3.13, lines: ['WAY OUT'], cap: 0.21 },
]

export const LETTERING = {
  // Linear reflectance of the paint, and how much of it is left at best.
  ink: [0.016, 0.02, 0.017],
  strength: 0.9,
  // Rubbed thin where the noise is below the first, whole above the second.
  worn: [0.2, 0.52],
} as const

/** Stroke width, letter gap, space and line gap, as fractions of a capital. */
const WEIGHT = 0.17, GAP = 0.15, SPACE = 0.42, LEADING = 0.5
/** Clear edge around a notice, so neighbours in the atlas never bleed in. */
const MARGIN = 0.12

type Stroke = readonly (readonly [number, number])[]
interface Glyph { width: number; strokes: readonly Stroke[] }

// Centre lines of the strokes, baseline 0 to capital 1. The gaps in closed
// letters are the bridges that hold the middle of a cut stencil in place.
const stem = (x: number): Stroke => [[x, 0], [x, 1]]
const bowl: Stroke = [[0.24, 0.915], [0.43, 0.915], [0.535, 0.81], [0.535, 0.57], [0.43, 0.465], [0.24, 0.465]]
export const GLYPHS: Readonly<Record<string, Glyph>> = {
  A: { width: 0.7, strokes: [[[0.06, -0.1], [0.35, 0.96], [0.64, -0.1]], [[0.2, 0.28], [0.4, 0.28]]] },
  B: {
    width: 0.62, strokes: [stem(0.085),
      [[0.24, 0.915], [0.41, 0.915], [0.51, 0.82], [0.51, 0.64], [0.42, 0.55], [0.24, 0.55]],
      [[0.42, 0.5], [0.535, 0.39], [0.535, 0.19], [0.43, 0.085], [0.24, 0.085]]],
  },
  C: { width: 0.62, strokes: [[[0.535, 0.68], [0.535, 0.8], [0.42, 0.915], [0.2, 0.915], [0.085, 0.8], [0.085, 0.2], [0.2, 0.085], [0.42, 0.085], [0.535, 0.2], [0.535, 0.32]]] },
  D: { width: 0.62, strokes: [stem(0.085), [[0.24, 0.915], [0.41, 0.915], [0.535, 0.79], [0.535, 0.21], [0.41, 0.085], [0.24, 0.085]]] },
  E: { width: 0.52, strokes: [stem(0.085), ...[0.085, 0.5, 0.915].map((y): Stroke => [[0.085, y], [y === 0.5 ? 0.46 : 0.52, y]])] },
  H: { width: 0.62, strokes: [stem(0.085), stem(0.535), [[0.085, 0.5], [0.535, 0.5]]] },
  I: { width: 0.17, strokes: [stem(0.085)] },
  L: { width: 0.5, strokes: [stem(0.085), [[0.085, 0.085], [0.5, 0.085]]] },
  N: { width: 0.64, strokes: [stem(0.085), stem(0.555), [[0.085, 1], [0.555, 0]]] },
  O: {
    width: 0.62, strokes: [
      [[0.27, 0.915], [0.2, 0.915], [0.085, 0.8], [0.085, 0.2], [0.2, 0.085], [0.27, 0.085]],
      [[0.35, 0.915], [0.42, 0.915], [0.535, 0.8], [0.535, 0.2], [0.42, 0.085], [0.35, 0.085]]],
  },
  P: { width: 0.62, strokes: [stem(0.085), bowl] },
  R: { width: 0.62, strokes: [stem(0.085), bowl, [[0.33, 0.4], [0.57, -0.1]]] },
  S: { width: 0.6, strokes: [[[0.515, 0.7], [0.515, 0.8], [0.4, 0.915], [0.2, 0.915], [0.085, 0.8], [0.085, 0.65], [0.2, 0.54], [0.4, 0.46], [0.515, 0.35], [0.515, 0.2], [0.4, 0.085], [0.2, 0.085], [0.085, 0.2], [0.085, 0.3]]] },
  T: { width: 0.58, strokes: [stem(0.29), [[0, 0.915], [0.58, 0.915]]] },
  U: { width: 0.62, strokes: [[[0.085, 1], [0.085, 0.2], [0.2, 0.085], [0.42, 0.085], [0.535, 0.2], [0.535, 1]]] },
  W: { width: 0.94, strokes: [[[0.07, 1.1], [0.25, 0.04], [0.47, 0.92], [0.69, 0.04], [0.87, 1.1]]] },
  Y: { width: 0.66, strokes: [[[0.04, 1.1], [0.33, 0.48], [0.62, 1.1]], [[0.33, 0], [0.33, 0.5]]] },
  4: { width: 0.64, strokes: [stem(0.46), [[0.33, 1.1], [0.08, 0.3]], [[0.03, 0.27], [0.64, 0.27]]] },
  '>': { width: 1.7, strokes: [[[0, 0.5], [1.55, 0.5]], [[1.28, 0.89], [1.6, 0.5], [1.28, 0.11]]] },
}

const advance = (text: string) => [...text].reduce((x, c, i) =>
  x + (c === ' ' ? SPACE : GLYPHS[c].width) + (i ? GAP : 0), 0)

export interface Placed { glyph: Glyph; x: number; y: number }

/** Letters in metres from the bottom left of the notice, lines centred. */
export function setNotice({ lines, cap }: Pick<Notice, 'lines' | 'cap'>) {
  const width = cap * (Math.max(...lines.map(advance)) + 2 * MARGIN)
  const height = cap * (lines.length + (lines.length - 1) * LEADING + 2 * MARGIN)
  const letters: Placed[] = []
  lines.forEach((line, row) => {
    let x = width / 2 - cap * advance(line) / 2
    const y = height - cap * (MARGIN + 1 + row * (1 + LEADING))
    for (const c of line) {
      if (c !== ' ') letters.push({ glyph: GLYPHS[c], x, y })
      x += cap * ((c === ' ' ? SPACE : GLYPHS[c].width) + GAP)
    }
  })
  return { width, height, letters, stroke: cap * WEIGHT }
}

/** The way each wall runs from left to right for someone reading it, along z
 * or x, where its face is, and the way that faces: into the hall. */
export const WALLS: Record<Wall, { axis: 'x' | 'z'; face: number; right: 1 | -1; into: 1 | -1 }> = {
  left: { axis: 'x', face: -HALL.wall, right: -1, into: 1 },
  right: { axis: 'x', face: HALL.wall, right: 1, into: -1 },
  far: { axis: 'z', face: HALL.far, right: 1, into: 1 },
  near: { axis: 'z', face: HALL.near, right: -1, into: -1 },
}

/** Rectangle in reading space: metres to the reader's right, and up. */
export function noticeRect(notice: Notice) {
  const { width, height } = setNotice(notice)
  return { left: WALLS[notice.wall].right * notice.at - width / 2, bottom: notice.y - height / 2, width, height }
}
