import { shutterScale } from './postfx.ts'

// Motion blur for bodies that move themselves. The shutter pass in postfx.ts
// follows the camera only, which left a charging zombie razor sharp.
// Metres and seconds. No three import, so node can test it.
export const LIMB_SMEAR = {
  /** Shorter streaks than this, in pixels, are not worth a draw. */
  least: 1,
  /** No part of a body moves faster than this. It was put somewhere else, or
   * was out of the picture, and has no path to streak along. */
  fastest: 16,
  /** How far behind the drawn picture a streak may lie before it is hidden. */
  behind: 0.06,
  /** A picture this much further off than the streak is not the limb itself. */
  thick: 0.2,
  /** The motion picture's size next to the real one. */
  scale: 0.5,
} as const

/** Longest streak in pixels that a body's joints could leave, or 0 if it was
 * still or did not get here by moving. Both lists are x, y, z in the world. */
export function limbPixels(now: ArrayLike<number>, was: ArrayLike<number>, eye: ArrayLike<number>,
  dt: number, height: number, fov: number): number {
  if (dt <= 0 || now.length !== was.length) return 0
  const focal = height / (2 * Math.tan(fov * Math.PI / 360))
  let longest = 0
  for (let i = 0; i < now.length; i += 3) {
    const moved = Math.hypot(now[i] - was[i], now[i + 1] - was[i + 1], now[i + 2] - was[i + 2])
    if (moved > LIMB_SMEAR.fastest * dt) return 0
    // The flesh reaches some way past the joint, towards the lens.
    const away = Math.max(0.15, Math.hypot(now[i] - eye[0], now[i + 1] - eye[1], now[i + 2] - eye[2]) - 0.1)
    longest = Math.max(longest, moved / away)
  }
  const pixels = longest * focal * shutterScale(dt)
  return pixels < LIMB_SMEAR.least ? 0 : pixels
}

// Draw each body stretched along its own path, so the picture covers all the
// ground the limb crossed and not only where it ended up. Points facing the way
// they are going lead by half an exposure and the rest trail by half.
export const motionVertex = /* glsl */ `
  attribute vec4 skinIndex, skinWeight;
  uniform highp sampler2D bonesNow, bonesWas;
  uniform mat4 bind;
  uniform float exposed;
  varying vec2 vStreak;
  varying float vMetres;

  mat4 bone(highp sampler2D bones, float index) {
    int size = textureSize(bones, 0).x, j = int(index) * 4;
    int x = j % size, y = j / size;
    return mat4(texelFetch(bones, ivec2(x, y), 0), texelFetch(bones, ivec2(x + 1, y), 0),
      texelFetch(bones, ivec2(x + 2, y), 0), texelFetch(bones, ivec2(x + 3, y), 0));
  }
  mat4 pose(highp sampler2D bones) {
    return skinWeight.x * bone(bones, skinIndex.x) + skinWeight.y * bone(bones, skinIndex.y)
      + skinWeight.z * bone(bones, skinIndex.z) + skinWeight.w * bone(bones, skinIndex.w);
  }

  void main() {
    vec4 rest = bind * vec4(position, 1.0);
    mat4 current = pose(bonesNow);
    vec3 now = (current * rest).xyz, was = (pose(bonesWas) * rest).xyz;
    vec3 path = (now - was) * exposed;
    vec3 facing = mat3(current) * (mat3(bind) * normal);
    // Both ends of the exposure, about where the picture shows it.
    mat4 lens = projectionMatrix * viewMatrix;
    vec4 to = lens * vec4(now + 0.5 * path, 1.0), from = lens * vec4(now - 0.5 * path, 1.0);
    vStreak = 0.5 * (to.xy / max(to.w, 0.05) - from.xy / max(from.w, 0.05));
    gl_Position = dot(facing, path) > 0.0 ? to : from;
    vMetres = gl_Position.w;
  }
`

/** Red and green hold the streak in texture coordinates. Blue marks where a
 * body passed, and alpha where the picture shows it. */
export const motionFragment = /* glsl */ `
  uniform sampler2D tDepth;
  uniform vec2 clip, texel;
  varying vec2 vStreak;
  varying float vMetres;
  void main() {
    float depth = texture2D(tDepth, gl_FragCoord.xy * texel).r;
    float metres = clip.x * clip.y / (clip.y - (clip.y - clip.x) * depth);
    if (vMetres > metres + ${LIMB_SMEAR.behind}) discard; // something is in front
    gl_FragColor = vec4(vStreak, 1.0, step(metres - vMetres, ${LIMB_SMEAR.thick}));
  }
`
