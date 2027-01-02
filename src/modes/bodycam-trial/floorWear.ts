// Which floor tiles have come up, and which have lost a corner. Metres, on the
// same half-metre grid the tiles are drawn on. No three import, so node can
// test it.
import { generator } from './asylum.ts'

export const FLOOR_WEAR = {
  /** Metres along one side of a tile. */
  tile: 0.5,
  /** Cells covered by the map: the whole slab, side room and far wing too. */
  left: -10, far: -39, columns: 16, rows: 50,
  /** Share of sound tiles with a corner off, in the open and beside a hole. */
  snapped: 0.2,
  beside: 0.65,
  /** Metres a break runs along each side from its corner. */
  break: [0.1, 0.28],
} as const

/** Where the floor has come up. Mostly along the walls, where the wet gets in.
 * The way down the middle loses only a tile or two at a time. */
export const LIFTED = [
  { x: -1.55, z: -2.3, radius: 0.72 },
  { x: 0.3, z: -3.7, radius: 0.3 },
  { x: 1.45, z: -5, radius: 0.85 },
  { x: -0.8, z: -6.8, radius: 0.5 },
  { x: 1.75, z: 1.9, radius: 0.7 },
  { x: -1.3, z: 3.3, radius: 0.62 },
  { x: -3.4, z: -3.9, radius: 0.8 },
  { x: 0.7, z: -10.4, radius: 0.95 },
  { x: -1.1, z: -13.8, radius: 0.85 },
] as const

export interface Tile {
  gone: boolean
  /** The corner that has snapped off: bit 0 is the +X side, bit 1 the +Z. */
  corner: number
  /** Metres it runs along each side, 0 for a whole tile. */
  reach: number
}

const W = FLOOR_WEAR
const inside = (i: number, j: number) => i >= 0 && j >= 0 && i < W.columns && j < W.rows

/** Row by row from the far left. The same seed always lifts the same tiles. */
export function floorTiles(seed = 0x711e): Tile[] {
  const random = generator(seed)
  const gone = Array.from({ length: W.columns * W.rows }, (_, n) => {
    const x = (n % W.columns + W.left + 0.5) * W.tile
    const z = (Math.floor(n / W.columns) + W.far + 0.5) * W.tile
    const ragged = 0.75 + 0.5 * random()
    return LIFTED.some(p => Math.hypot(x - p.x, z - p.z) < p.radius * ragged)
  })
  const open = (i: number, j: number) => inside(i, j) && gone[j * W.columns + i]
  return gone.map((lost, n) => {
    const i = n % W.columns, j = Math.floor(n / W.columns)
    // Draw every number whatever the outcome, so one tile can't move the rest.
    const chance = random(), size = random(), any = Math.floor(random() * 4)
    if (lost) return { gone: true, corner: 0, reach: 0 }
    // With a hole alongside, the corner that has lost its support goes first.
    const loose = [0, 1, 2, 3].filter(c => open(i + (c & 1 ? 1 : -1), j) || open(i, j + (c & 2 ? 1 : -1)))
    const snapped = chance < (loose.length ? W.beside : W.snapped)
    return {
      gone: false,
      corner: loose.length ? loose[any % loose.length] : any,
      reach: snapped ? W.break[0] + (W.break[1] - W.break[0]) * size : 0,
    }
  })
}

/** One texel a tile: gone, corner, reach (255 is a whole side), and which
 * neighbours are gone too (+X 1, -X 2, +Z 4, -Z 8). */
export function wearMap(tiles = floorTiles()): Uint8Array<ArrayBuffer> {
  const pixels = new Uint8Array(tiles.length * 4)
  const open = (i: number, j: number) => inside(i, j) && tiles[j * W.columns + i].gone ? 1 : 0
  tiles.forEach((tile, n) => {
    const i = n % W.columns, j = Math.floor(n / W.columns)
    pixels.set([
      tile.gone ? 255 : 0, tile.corner, Math.round(255 * tile.reach / W.tile),
      open(i + 1, j) + 2 * open(i - 1, j) + 4 * open(i, j + 1) + 8 * open(i, j - 1),
    ], n * 4)
  })
  return pixels
}

export const wearPars = /* glsl */ `
  uniform sampler2D floorWear;
`

/** Once the tile knows its joints, dirt and cracks. Sets `lost` (0..1, bare
 * mortar), `lip` (the edge you see across the hole) and `biscuit` (the pale
 * body of a tile, showing along a break). */
export const wearField = /* glsl */ `
  vec4 state = floor(texelFetch(floorWear, ivec2(cell) - ivec2(${W.left}, ${W.far}), 0) * 255.0 + 0.5);
  float pixel = max(px.x, px.y);
  float depth = -1.0; // metres in from the edge of the hole
  vec2 drop = vec2(0.0); // the way that edge faces
  if (state.r > 0.5) {
    ivec4 beyond = ivec4(state.a) >> ivec4(0, 1, 2, 3) & 1;
    vec4 edge = vec4(1.0 - f.x, f.x, 1.0 - f.y, f.y) * ${W.tile.toFixed(2)} + vec4(beyond);
    depth = min(min(edge.x, edge.y), min(edge.z, edge.w));
    drop = depth == edge.x ? vec2(-1.0, 0.0) : depth == edge.y ? vec2(1.0, 0.0)
      : depth == edge.z ? vec2(0.0, -1.0) : vec2(0.0, 1.0);
    depth += 0.001;
  } else if (state.b > 0.5) {
    vec2 way = vec2(mod(state.g, 2.0), floor(state.g * 0.5)) * 2.0 - 1.0;
    vec2 corner = (0.5 - way * (f - 0.5)) * ${W.tile.toFixed(2)};
    float ragged = 0.09 * (texture2D(decay, p * 0.8 + h).r - 0.5) + 0.03 * (fine - 0.5);
    depth = (state.b / 255.0 * ${W.tile.toFixed(2)} - corner.x - corner.y) * 0.7071 + ragged;
    drop = way * 0.7071;
  }
  float lost = smoothstep(-0.5 * pixel, 0.5 * pixel, depth);
  float lip = lost * (1.0 - smoothstep(0.005, 0.009 + pixel, depth));
  float biscuit = state.r > 0.5 ? 0.0 : (1.0 - lost) * smoothstep(-0.011 - pixel, -0.003, depth) * near;
  joint *= 1.0 - lost;
  crack *= 1.0 - lost;
  // Dirt works out from the joints, and boots drag it down the hall.
  float gather = 1.0 - smoothstep(0.0, 0.03 + 0.12 * fine, min(side.x, side.y));
  float trail = texture2D(decay, vec2(p.x * 0.9, p.y * 0.07) + 0.27).g;
  float trod = smoothstep(0.42, 0.8, trail) * (1.0 - smoothstep(0.5, 1.5, abs(p.x)));
  dirt = max(clamp(dirt + 0.4 * gather + 0.3 * trod * (0.5 + fine), 0.0, 1.0), lost);
`

/** Over the glaze, before the water darkens it. */
export const wearTone = /* glsl */ `
  float bedGrain = texture2D(decay, p * 2.7).r;
  vec3 bed = vec3(0.058, 0.047, 0.034) * grit * (0.35 + 1.1 * bedGrain);
  // The rim shades the mortar beside it.
  bed *= mix(0.12, 1.0, smoothstep(0.004, 0.045, depth));
  tone = mix(tone, bed, lost);
  tone = mix(tone, vec3(0.2, 0.17, 0.13), 0.8 * lip * near);
  tone = mix(tone, vec3(0.26, 0.215, 0.16) * grit, 0.85 * biscuit);
`

/** After the tile's own slope, before the water flattens it. */
export const wearRelief = /* glsl */ `
  // Combed mortar: the ridges the tile was pressed into, worn away in places.
  float comb = lost * smoothstep(0.4, 0.62, bedGrain) * (1.0 - smoothstep(0.002, 0.006, pixel));
  relief = mix(relief, vec2(0.33, 0.12) * comb * sin((p.x + 0.36 * p.y) * 300.0), lost);
  relief += drop * 1.1 * lip * near;
`
