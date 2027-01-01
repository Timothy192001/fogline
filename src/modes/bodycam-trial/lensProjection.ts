// Camera and postfx can each run alone. Share only the current camera's
// projection, never a renderer or a frame texture.
export const chestLenses = new WeakMap<object, { barrel: number; applied: boolean }>()

// Precompute the pixel aspect correction once for all three colour channels.
// The squared radius is measured in pixels relative to the half-diagonal.
export function lensWeights(out: Float32Array, width: number, height: number, barrel: number) {
  const k = barrel / (width * width + height * height)
  out[0] = k * width * width
  out[1] = k * height * height
  out[2] = 1 - barrel
}

// Inverse of barrelNdc, shared with the direct-render fallback.
export const lensProjection = /* glsl */ `
  uniform vec3 lens;
  vec2 sourceUV(vec2 uv) {
    vec2 p = 2.0 * uv - 1.0;
    return 0.5 + 0.5 * p * (lens.z / (1.0 - dot(p * p, lens.xy)));
  }
`
