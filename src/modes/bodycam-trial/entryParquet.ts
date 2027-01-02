import { RIBS } from './asylum.ts'
import { mirrorRipple, mirrorSurface } from './puddles.ts'

// The sides land on whole tile lines just inside the feet of the posts.
// The two cross pieces run full width, with the side rails butted into them.
export const ENTRY = {
  halfWidth: 2, near: RIBS[0], far: RIBS[1], border: 0.15,
  width: 0.1, cells: 5,
} as const

const { halfWidth, near, far, border, width, cells } = ENTRY
const centre = (near + far) / 2, halfDepth = (near - far) / 2

/** Point sample of the shader layout. The two integer coordinates identify
 * the heel of a plank in the diagonal lattice, even across negative UVs. */
export function entryBoard(x: number, z: number) {
  const dx = halfWidth - Math.abs(x), dz = Math.min(near - z, z - far)
  if (dx < 0 || dz < 0) return { kind: 'tile' } as const
  if (dz < border) return { kind: 'cross', side: Math.sign(z - centre) } as const
  if (dx < border) return { kind: 'rail', side: Math.sign(x) } as const
  const i = Math.floor((z + x) * Math.SQRT1_2 / width)
  const j = Math.floor((z - x) * Math.SQRT1_2 / width)
  const period = cells * 2
  const lane = i - j - period * Math.floor((i - j) / period)
  return lane < cells
    ? { kind: 'right', i: i - lane, j } as const
    : { kind: 'left', i, j: j - (period - 1 - lane) } as const
}

const finish = /* glsl */ `
  // Top face UVs are (world X, world Z) in metres. Take derivatives before
  // branching, rotating or folding them at any of the cuts.
  vec2 oakDx = dFdx(p), oakDy = dFdy(p);
  vec2 bay = p - vec2(0.0, ${centre.toFixed(3)});
  vec2 margin = vec2(${halfWidth.toFixed(2)}, ${halfDepth.toFixed(3)}) - abs(bay);
  float oakReturn = 1.0, oakSpecular = 1.0;
  if (min(margin.x, margin.y) >= 0.0) {
    const float trim = ${border};
    const float pitch = ${width};
    const float count = ${cells.toFixed(1)};
    const float c = 0.70710678118;
    mat2 axes = mat2(c, c, -c, c);
    vec2 local, size, id;
    bool frame = min(margin.x, margin.y) < trim;
    if (frame) {
      bool across = margin.y < trim;
      axes = across ? mat2(1.0) : mat2(0.0, 1.0, 1.0, 0.0);
      float run = across ? ${halfWidth.toFixed(2)} : ${halfDepth.toFixed(3)} - trim;
      local = vec2((bay * axes).x + run, across ? margin.y : margin.x);
      size = vec2(2.0 * run, trim);
      id = 43.0 * (across ? vec2(0.0, sign(bay.y)) : vec2(sign(bay.x), 0.0));
      axes[1] *= -sign((bay * axes).y);
    } else {
      // Along U the lane increases, along V it decreases. The heel
      // alternates between lanes 0 and 9, making a true end-to-side joint.
      vec2 grid = (p * axes) / pitch;
      vec2 cellUV = floor(grid);
      float lane = mod(cellUV.x - cellUV.y, 2.0 * count);
      bool right = lane < count;
      id = cellUV - (right ? vec2(lane, 0.0) : vec2(0.0, 2.0 * count - 1.0 - lane));
      local = (grid - id) * pitch;
      if (!right) {
        axes = mat2(axes[1], axes[0]);
        local = local.yx;
      }
      size = vec2(count, 1.0) * pitch;
    }

    vec2 du = oakDx * axes, dv = oakDy * axes;
    vec2 footprint = abs(du) + abs(dv) + 0.0001;
    float resolve = 1.0 - smoothstep(0.022, 0.085, max(footprint.x, footprint.y));
    vec2 seed = vec2(tileHash(id), tileHash(id + 37.0));
    // Reuse the hall's mipmapped decay scan. Supply gradients explicitly:
    // crossing to a different plank mustn't change the mip on either side.
    vec2 scale = vec2(0.42, 3.2);
    vec3 fibre = textureGrad(decay, seed + scale * local, scale * du, scale * dv).rgb;
    vec2 pores = vec2(1.5, 11.0);
    float ray = textureGrad(decay, seed + pores * local + vec2(0.0, 0.16 * fibre.r),
                            pores * du, pores * dv).g;
    float grain = (fibre.r - 0.5) + 0.6 * (ray - 0.5);
    float wear = smoothstep(0.47, 0.82, 0.45 * cloud + 0.35 * fine + 0.2 * fibre.b + 0.18 * grain);

    // Distances to the two closest edges, including the sawn ends against
    // the frame. Keep each slope in the floor's tangent basis.
    vec2 dist = min(local, size - local);
    mat2 outward = mat2(axes[0] * sign(local.x - 0.5 * size.x),
                        axes[1] * sign(local.y - 0.5 * size.y));
    if (!frame) {
      bool sideCut = margin.x < margin.y;
      float cut = min(margin.x, margin.y) - trim;
      if (cut < dist.x) {
        dist.x = cut;
        outward[0] = sideCut ? vec2(sign(bay.x), 0.0) : vec2(0.0, sign(bay.y));
        footprint.x = dot(abs(outward[0]), px);
      }
    }
    // Box-filter the black gaps. As the footprint widens the coverage
    // drops in proportion, then the entire relief fades to the mean finish.
    float splinter = smoothstep(0.57, 0.78, 0.65 * fine + 0.35 * ray);
    float gap = (frame ? 0.004 : 0.0034) + 0.003 * (fine - 0.5) + 0.0035 * splinter;
    vec2 coverage = clamp((gap - dist) / footprint + 0.5, vec2(0.0), min(vec2(1.0), 2.0 * gap / footprint));
    float seam = max(coverage.x, coverage.y) * resolve;
    vec2 bevel = 1.0 - smoothstep(vec2(gap), vec2(gap + 0.007), dist);
    bevel *= 1.0 - smoothstep(vec2(0.003), vec2(0.025), footprint);
    vec2 slope = outward * bevel * (0.10 + 0.12 * fibre.b) * (1.0 - water);
    slope += axes * vec2(0.035 * (seed.x - 0.5),
                         0.06 * (seed.y - 0.5) + 0.055 * grain + 0.018 * (local.y / size.y - 0.5));
    relief = slope * resolve * (1.0 - 0.82 * water);
    flat_ = 0.88 + 0.12 * water;

    float stain = (0.62 * (seed.x - 0.5) + 0.86 * grain) * resolve;
    vec3 oak = mix(vec3(0.088, 0.051, 0.029), vec3(0.145, 0.114, 0.086), wear);
    oak *= max(0.22, 1.0 + stain) * (frame ? 0.68 : 1.0) * mix(1.0, grit, 0.28);
    float grime = 0.47 * dirt + 0.22 * splinter;
    tone = mix(oak * (1.0 - grime), vec3(0.004, 0.003, 0.002), seam);
    tone *= 1.0 - 0.5 * water;
    float polish = resolve * (seed.y - 0.5);
    float dry = 0.33 + 0.25 * dirt + 0.21 * wear + 0.22 * polish;
    rough = mix(dry, 0.11 + 0.035 * polish, water);
    // Filter the highlight itself. Interpolating from glass to matte
    // roughness across a subpixel gap creates a row of bright pinpoints.
    oakSpecular = 1.0 - 0.97 * seam;
    // Feed the existing dry reflection its new joints. Wet reflection
    // passes over the same water field, with less return from the recess.
    joint = seam;
    crack = 0.0;
    oakReturn = (1.0 - 0.94 * seam) * (1.0 - 0.32 * wear - 0.36 * polish);
  }
`

/** Finish the slab after the tile patch, before the footfalls. Keep the
 * original projection, ring slope, water mask and mirror sampling intact. */
export function inlayFragment(source: string) {
  const tint = 'diffuseColor.rgb *= tone;'
  if (!source.includes(tint) || !source.includes(mirrorRipple) || !source.includes(mirrorSurface)
      || source.includes('float oakReturn')) return source
  return source
    .replace(tint, '')
    .replace(mirrorRipple, `${finish}\n  ${tint}\n${mirrorRipple}`)
    .replace('#include <lights_fragment_end>', /* glsl */ `
      #include <lights_fragment_end>
      reflectedLight.directSpecular *= oakSpecular;
      reflectedLight.indirectSpecular *= oakSpecular;
    `)
    .replace(mirrorSurface, /* glsl */ `
      vec3 beforeMirror = totalEmissiveRadiance;
      ${mirrorSurface}
      totalEmissiveRadiance = mix(beforeMirror, totalEmissiveRadiance, oakReturn);
    `)
}
