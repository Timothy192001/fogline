// Rust and old black paint for the ward's ironwork: bedsteads, pipes,
// radiators and brackets. Clean iron at one even roughness mirrors a chest
// lamp straight back, so a dark bed frame filmed as a bright white lattice.
// No three import, so node can test it.

export const IRON_RUST = {
  /** Roughness of what paint is left, and of the rust. */
  paint: 0.74,
  rust: 0.95,
  /** Of the painted iron. Rust is not a metal. */
  metalness: 0.35,
  /** Multiplies the iron's own colour, so each part keeps its tint. */
  paintTone: [0.55, 0.57, 0.58],
  rustTone: [0.6, 0.43, 0.24],
} as const

const R = IRON_RUST
const rgb = (tone: readonly number[]) => `vec3(${tone.map(v => v.toFixed(3)).join(', ')})`

/** Share of the light sent straight back up the beam from a face square to it.
 * Three's GGX lobe plus Lambert, for one channel of a colour. */
export function returned(albedo: number, roughness: number, metalness: number): number {
  const f0 = 0.04 + (albedo - 0.04) * metalness
  return albedo * (1 - metalness) / Math.PI + f0 / (4 * Math.PI * roughness ** 4)
}

/** Adds to the chunks and leaves the includes in place, since the generator by
 * the ward doors builds its own finish on this material's compile step. Only a
 * material that defines IRON_RUST gets any of it. Bars have no useful UVs, so
 * read the noise by position and give every bar a pattern of its own. */
export function rustIron(shader: { vertexShader: string; fragmentShader: string }): void {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', /* glsl */ `#include <common>
      #ifdef IRON_RUST
        varying vec3 vIron;
      #endif`)
    .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      #ifdef IRON_RUST
        vIron = position;
      #endif`)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', /* glsl */ `#include <common>
      #ifdef IRON_RUST
        varying vec3 vIron;
        uniform sampler2D ironDecay;
      #endif`)
    .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
      #ifdef IRON_RUST
        vec2 ironAt = vIron.xy + vIron.z * vec2(0.61, 0.37);
        vec3 ironPits = texture2D(ironDecay, ironAt * 1.9).rgb;
        float ironDamp = texture2D(ironDecay, ironAt * 0.45 + 0.29).g;
        float ironRust = smoothstep(0.4, 0.58, 0.6 * ironPits.r + 0.4 * ironDamp);
        diffuseColor.rgb *= mix(${rgb(R.paintTone)}, ${rgb(R.rustTone)}, ironRust) * (0.55 + 0.9 * ironPits.b);
      #endif`)
    .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
      #ifdef IRON_RUST
        roughnessFactor = mix(${R.paint.toFixed(3)}, ${R.rust.toFixed(3)}, ironRust);
      #endif`)
    .replace('#include <metalnessmap_fragment>', /* glsl */ `#include <metalnessmap_fragment>
      #ifdef IRON_RUST
        metalnessFactor *= 1.0 - ironRust;
      #endif`)
}
