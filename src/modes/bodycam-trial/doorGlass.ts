// Years of dirt on the glazed double doors. Metres. No three import, so node
// can test it. The panes are opaque black glass, so all a flashlight can find
// on them is what has settled there.

export const GLAZING = {
  across: 2, up: 3, // panes in a leaf, as asylum.ts sets its glazing bars
  // Metres. The side door's panes are a little squatter than the hall's.
  pane: [0.32, 0.36],
  bar: 0.014, // half a glazing bar
  /** Between one leaf's UVs and the next, or every door has the same dirt. */
  apart: 4,
} as const

const { across, up, pane, bar, apart } = GLAZING
const glsl = (n: number) => n.toFixed(4)
type Vec = readonly [number, number, number]

/** 0 to 1 over a leaf's glass, moved along by the leaf's number. That comes
 * from where its box starts in the sheet, not from the generator, whose order
 * the rest of the set depends on. */
export function glassUv(p: Vec, centre: Vec, size: Vec, first: number): [number, number] {
  return [(p[0] - centre[0]) / size[0] + 0.5 + apart * Math.floor(first / 24), (p[1] - centre[1]) / size[1] + 0.5]
}

export const glassHelpers = /* glsl */ `
  float paneHash(vec3 c) { return fract(sin(dot(c, vec3(12.99, 78.23, 37.72))) * 4375.85); }
`

/** Sets what the other asylum surfaces do: albedo, `rough`, `relief`, `flat_`. */
export const glassSurface = /* glsl */ `
  float leaf = floor((vMetres.x + 1.0) / ${glsl(apart)});
  const vec2 pane = vec2(${pane.map(glsl).join(', ')});
  vec2 grid = vec2(vMetres.x - leaf * ${glsl(apart)}, vMetres.y) * vec2(${glsl(across)}, ${glsl(up)});
  vec2 cell = clamp(floor(grid), vec2(0.0), vec2(${glsl(across - 1)}, ${glsl(up - 1)}));
  vec2 f = clamp(grid - cell, 0.0, 1.0);
  float own = paneHash(vec3(cell, leaf)), other = paneHash(vec3(cell.yx + 5.0, leaf));
  // Each pane weathers by itself. The jump is hidden behind the bars.
  vec2 s = grid * pane + vec2(own, other) * 3.7;

  float cloud = texture2D(decay, s * 0.31).r, fine = texture2D(decay, s * 1.7).g;
  float dust = (0.3 + 0.25 * own) * (0.55 + 0.6 * cloud + 0.25 * (fine - 0.5));
  // Condensation has run down and washed crooked tracks through it.
  float run = texture2D(decay, vec2(s.x * 1.3 + 0.012 * fine, s.y * 0.045)).b;
  dust *= 1.0 - 0.8 * smoothstep(0.48, 0.62, run) * (0.5 + 0.5 * cloud);
  // Dirt packs in against the putty, deepest along the bottom.
  vec2 edge = min(f, 1.0 - f) * pane - ${glsl(bar)};
  float reach = 0.02 + 0.06 * cloud * fine;
  float packed_ = max(exp(-max(min(edge.x, edge.y), 0.0) / reach), exp(-max(f.y * pane.y - ${glsl(bar)}, 0.0) / (2.0 * reach)));
  dust = mix(dust, 0.75, 0.7 * packed_);
  // Somebody once wiped a low pane with a sleeve to look through. The strokes
  // swing from the elbow, and the cloth left some behind.
  vec2 d = (f - vec2(0.5, 0.55)) * pane;
  float stroke = texture2D(decay, vec2(0.9 * length(d + vec2(0.05, 0.34)), 0.31 * leaf)).g;
  float wiped = step(cell.y, 0.5) * step(cell.x, 0.5) * step(abs(mod(leaf, 3.0) - 2.0), 0.5)
    * (1.0 - smoothstep(0.075, 0.125, length(d * vec2(0.85, 1.0)) + 0.06 * (cloud - 0.5) + 0.04 * (stroke - 0.5)));
  dust = clamp(mix(dust, 0.32 * stroke, wiped), 0.0, 1.0);

  diffuseColor.rgb *= mix(vec3(0.011, 0.013, 0.012), vec3(0.17, 0.158, 0.128), dust * dust);
  // Old drawn glass, never quite flat and never two panes puttied in square.
  vec2 relief = (vec2(own, other) - 0.5) * 0.035 + (vec2(texture2D(decay, s * 0.23).g, texture2D(decay, s * 0.23 + 0.4).b) - 0.5) * 0.03;
  float flat_ = 0.0;
  // The film is too sparse to take the shine off. If it did, the gloss would
  // draw a pale outline round every clean patch.
  float rough = 0.13 + 0.07 * dust;
`
