// How the jacket sleeve is put together: a turned hem with two rows of
// stitching, the strap that closes the cuff, the seam up the arm and the hard
// creases of a stiff cloth. The sleeve fills a corner of every frame, and with
// only a weave on it, it looked like a balloon. All of it is worked out per
// pixel in millimetres on the cloth, so it costs no texture and never swims.
// No three import, so node can test it.
export const TAILORING = {
  /** Height of the turned hem, and how far it stands off the sleeve. */
  hem: 27,
  lift: 0.8,
  /** Rows of stitching, up from the edge of the hem. */
  rows: [2.6, 24],
  /** The strap: centre and half size, around the wrist and up the sleeve.
   * Zero is the thumb side, which faces the lens, and negative is the palm. */
  strap: { at: [-38, 13.3], half: [27, 7.6], corner: 3, lift: 1, inset: 2 },
  /** The seam up the arm: where round the sleeve, and the width folded under. */
  seam: { at: -4, width: 6.5, lift: 0.7 },
  /** One stitch: thread on top, then the gap where it dives. */
  stitch: { pitch: 2.7, length: 1.9, thick: 0.5 },
  /** Hard creases: height, and their spacing around and along the arm. */
  crease: { height: 5, around: 46, along: 21 },
  /** The wrist's bend pulls the cloth out to about this many times its length
   * just where the hem ends. Thread there is drawn thinner to match. */
  stretch: 2.4,
} as const

/** Radius the cloth is measured at, in millimetres. Matches sleeveGrain(). */
export const CLOTH_RADIUS = 45

const f = (n: number) => n.toFixed(4)

export const tailoringHead = /* glsl */ `
  // 0 to 1 as d passes zero, over twice the width. Its slope goes in y.
  vec2 clothStep(float d, float width) {
    float t = clamp(0.5 + 0.5 * d / width, 0.0, 1.0);
    return vec2(t * t * (3.0 - 2.0 * t), 3.0 * t * (1.0 - t) / width);
  }
  // Signed distance to the strap, and the way out of it.
  vec3 clothStrap(vec2 p) {
    vec2 q = abs(p) - vec2(${f(TAILORING.strap.half[0] - TAILORING.strap.corner)}, ${f(TAILORING.strap.half[1] - TAILORING.strap.corner)});
    vec2 way = q.x > 0.0 && q.y > 0.0 ? normalize(q) : q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - ${f(TAILORING.strap.corner)};
    return vec3(d, way * sign(p));
  }
  // x: thread, y: the needle holes and the dent the thread pulls in.
  vec2 clothStitch(float off, float along, float pixel) {
    float dash = abs(fract(along / ${f(TAILORING.stitch.pitch)}) - 0.5) * ${f(TAILORING.stitch.pitch)};
    float soft = max(0.25, 0.7 * pixel);
    float line = 1.0 - smoothstep(${f(TAILORING.stitch.thick / 2)}, ${f(TAILORING.stitch.thick / 2)} + soft, abs(off));
    float on = 1.0 - smoothstep(${f(TAILORING.stitch.length / 2)} - 0.5 * soft, ${f(TAILORING.stitch.length / 2)} + 0.5 * soft, dash);
    float fade = 1.0 - smoothstep(0.6, 1.5, pixel);
    return vec2(line * on, exp(-off * off / 1.6) * (1.0 - line * on)) * fade;
  }
`

/** Goes inside clothColour, after `shade`, `clothSlope`, `broad` and `mid`. */
export function tailoringColour(): string {
  const { hem, lift, rows, strap, seam, crease, stretch: pulled } = TAILORING
  return /* glsl */ `
    float strapped = 0.0;
    #ifdef USE_CLOTH_GRAIN
    {
      float angle = atan(vCloth.y, vCloth.x);
      vec2 at = vec2(angle * ${f(CLOTH_RADIUS)}, vCloth.z);
      float px = length(fwidth(vCloth));
      vec2 slope = vec2(0.0); // around, up
      vec2 thread = vec2(0.0);

      // Stiff cloth breaks into sharp ridges with slack between them. They run
      // mostly round the arm, so stretch the noise that way and lean it.
      vec3 stretch = vec3(vec2(1.0 / ${f(crease.around)}), 1.0 / ${f(crease.along)});
      vec4 n = clothNoise(vCloth * stretch + vec3(0.0, 0.0, 0.9 * broad.x + 0.012 * vCloth.x) + 3.0);
      float ridge = 1.0 - abs(2.0 * n.x - 1.0);
      float body = smoothstep(${f(hem - 2)}, ${f(hem + 12)}, at.y);
      clothSlope -= body * ${f(crease.height)} * 6.0 * ridge * ridge * sign(n.x - 0.5) * n.yzw * stretch;
      shade *= 1.0 + body * (0.5 * ridge * ridge * ridge - 0.22);

      // The seam up the arm: one side folded over the other and sewn twice.
      float s = at.x - ${f(seam.at)};
      vec2 fold = clothStep(s, max(0.5, px));
      float above = step(${f(hem)}, at.y);
      slope.x += above * ${f(seam.lift)} * fold.y;
      shade *= 1.0 - above * 0.5 * exp(-abs(s + 0.8) / 1.1);
      thread += above * (clothStitch(s - 1.6, at.y, px) + clothStitch(s - ${f(seam.width)}, at.y + 1.7, px));

      // The hem is turned back over the sleeve, and puckers along its stitches.
      vec2 turned = clothStep(${f(hem)} - at.y, max(0.6, px));
      slope.y -= ${f(lift)} * turned.y;
      shade *= 1.0 - 0.72 * (1.0 - turned.x) * exp(-max(0.0, at.y - ${f(hem)}) / 3.2);
      float pucker = exp(-abs(at.y - ${f(rows[1])}) / 5.0) + 0.7 * exp(-abs(at.y - ${f(rows[0])}) / 4.0);
      slope.x += 0.3 * pucker * sin(at.x * 0.83 + 5.0 * mid.x);
      thread += clothStitch(at.y - ${f(rows[0])}, at.x, px) + clothStitch(${f(pulled)} * (at.y - ${f(rows[1])}), at.x + 1.3, px);
      // Rubbed pale along the very edge.
      shade *= 1.0 + 0.7 * exp(-at.y / 1.1) * mid.x;

      // The strap lies over the hem, sewn round its own edge.
      vec2 q = at - vec2(${f(strap.at[0])}, ${f(strap.at[1])});
      vec3 box = clothStrap(q);
      vec2 over = clothStep(-box.x, max(1.1, px));
      strapped = over.x;
      slope = mix(slope, vec2(0.0), strapped) - ${f(strap.lift)} * over.y * box.yz;
      shade *= 1.0 - 0.72 * (1.0 - strapped) * exp(-max(0.0, box.x) / 2.0);
      bool end = abs(box.y) > abs(box.z);
      float tight = end || q.y < 0.0 ? 1.0 : ${f(pulled)};
      vec2 sewn = clothStitch(tight * (box.x + ${f(strap.inset)}), end ? q.y : q.x, px);
      sewn += clothStitch(q.x - ${f(-strap.half[0] + 16)}, q.y, px) * step(box.x, ${f(-strap.inset)});
      thread = mix(thread, sewn, strapped);

      clothSlope = mix(clothSlope, 0.35 * clothSlope, strapped);
      clothSlope += slope.x * vec3(-sin(angle), cos(angle), 0.0) + vec3(0.0, 0.0, slope.y);
      shade *= 1.0 + 0.85 * min(thread.x, 1.0) - 0.4 * min(thread.y, 1.0);
      shade *= mix(1.12, 0.5, strapped);
    }
    #endif`
}
