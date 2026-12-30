// A small wide lens only focuses sharply near its middle. Towards the edge the
// picture goes soft, more so along the ray from the centre than across it, and
// the colours land a little apart. No three import, so node can test it.
export const LENS_EDGE = {
  // Radius in the drawn frame: 0 in the middle and 1 in a corner. The chest
  // lens squeezes the frame afterwards, so the middle of either side of the
  // finished picture sits near 0.54, and little past that is ever lit.
  start: 0.19,
  full: 0.6,
  // Widest blur, from its middle to its rim, as a fraction of picture height.
  blur: 0.0065,
  // Blur across the ray, as a fraction of the blur along it.
  across: 0.55,
}

/** How far a point of light spreads along the ray, in pixels. */
export function edgeBlur(radius: number, height: number, config = LENS_EDGE): number {
  const t = Math.min(1, Math.max(0, (radius - config.start) / (config.full - config.start)))
  return height * config.blur * t * t * (3 - 2 * t)
}

/** Fewer reads where fill rate is short. */
export const edgeTaps = (quality: string) => quality === 'low' ? 6 : 12

/** Points over a unit disc as [along, across, weight], heaviest near the middle.
 * They come in opposite pairs, so take an even `count` and the blur never
 * shifts the picture. Weights add up to 1, and `spread` is their mean along². */
export function edgeKernel(count: number) {
  const raw = Array.from({ length: count / 2 }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / (count / 2)), a = i * 2.399963
    return [r * Math.cos(a), r * Math.sin(a), Math.exp(-1.5 * r * r)]
  }).flatMap(([x, y, w]) => [[x, y, w], [-x, -y, w]])
  const total = raw.reduce((sum, [, , w]) => sum + w, 0)
  const taps = raw.map(([x, y, w]) => [x, y, w / total] as const)
  return { taps, spread: taps.reduce((sum, [x, , w]) => sum + w * x * x, 0) }
}

/** Reach of the samples along the ray, and how strongly red leans inward and
 * blue outward over them. The lean puts each colour's centre exactly `fringe`
 * pixels from green's, spread along the ray instead of as three copies. */
export function edgeSpread(blur: number, fringe: number, spread: number) {
  const reach = Math.max(blur, fringe / spread)
  return { reach, lean: reach > 0 ? fringe / (reach * spread) : 0 }
}

const float = (v: number) => v.toFixed(6)

/** GLSL for the above. Call with the tap count from edgeTaps. `ray` is the unit
 * direction out from the middle and `fringe` is in pixels. */
export function edgeShader(count: number): string {
  const { taps, spread } = edgeKernel(count)
  return /* glsl */ `
  uniform vec4 lensEdge; // start, full, blur, across
  vec3 throughLens(sampler2D picture, vec2 at, vec2 ray, float radius, float fringe, vec2 size) {
    float blur = size.y * lensEdge.z * smoothstep(lensEdge.x, lensEdge.y, radius);
    float reach = max(blur, fringe / ${float(spread)});
    // Most of the beam falls here. One read, as sharp as it was drawn.
    if (reach < 0.25) return texture2D(picture, at).rgb;
    float lean = fringe / (reach * ${float(spread)});
    vec2 along = ray * reach / size, across = vec2(-ray.y, ray.x) * blur * lensEdge.w / size;
    vec3 sum = vec3(0.0);
    ${taps.map(([x, y, w]) => `sum += ${float(w)} * vec3(1.0 - lean * ${float(x)}, 1.0, 1.0 + lean * ${float(x)})
      * texture2D(picture, at + ${float(x)} * along + ${float(y)} * across).rgb;`).join('\n    ')}
    return sum;
  }
`
}
