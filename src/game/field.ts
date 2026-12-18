// No-man's-land detail (Sound chat file): what years of shelling leave between the lines. Fallen men sunk in
// the mud and a few hung on the wire, rifles, helmets and kit, grave crosses, shattered stumps, empty shell
// cases and a dud, a smashed limber wagon, duckboard tracks laid out into
// the mud (broken in places), and a burnt-out rhomboid tank nosed into a shell hole.
// Everything is merged per material (7 meshes, so 7 draw calls) and handed back to map.ts, which adds them the
// same way as its own props. Nothing here is created while playing.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { bakeCorpses, type Corpse } from '../engine/corpses.ts'
import { RUIN, inRuin, ruinWalls, segBox } from './rules/ruin.ts'

/** Tuning. Positions are metres; no-man's-land is -z from the trench (front wall at z -1). */
export const FIELD = {
  /** Fallen men lying in the field / hung over the wire. */
  bodies: 16,
  onWire: 4,
  rifles: 22,
  helmets: 18,
  crosses: 9,
  stumps: 70,
  shells: 28,
  /** Clutter: corrugated iron sheets, sandbag piles, loose planks, ammunition boxes, stretchers. */
  sheets: 16,
  sandbags: 18,
  planks: 48,
  ammo: 9,
  stretchers: 3,
  /** Keep props this far from a wire line (m), and out of the area right in front of the parapet. */
  wireClear: 1.4,
  nearZ: -3.5,
  /** Field extent for scattering (x across, z out). */
  x: [-96, 96] as [number, number],
  z: [-6, -140] as [number, number], // the German parapet starts at z -148: nothing past -144
  tank: { x: 17, z: -41, yaw: 0.7 },
  wagon: { x: -11, z: -31, yaw: -0.4 },
  /** Drawn in squares this wide (m); small props not drawn past `far` (m); shadows only from squares reaching nearer than `shadowZ`. */
  tile: 40,
  /** Replace the stand-in capsule men with the real models baked into lying poses (corpses.ts) once loaded. */
  realDead: true,
  /** Seconds after the map is built before the bake starts. */
  deadDelay: 4,
  far: 75,
  shadowZ: -40,
  /** Duckboard tracks out from the trench: start x, and how far they wander. */
  tracks: [-62, -21, 24, 66], // the front ladders (map.ts T.over) and the lanes cut through the wire (WIRE.lanes)
}

export interface FieldMesh { geos: THREE.BufferGeometry[]; mat: THREE.Material; name: string; shadow: boolean; solid: boolean; centre?: THREE.Vector3; far?: number }
/** Where a fallen man lies (x, z on the ground, turned by yaw; hung: folded over the wire line just in front). */
export interface DeadSpot { x: number; z: number; yaw: number; hung: boolean }
export interface FieldBuild { meshes: FieldMesh[]; boxes: FieldBox[]; dead: DeadSpot[]; height: (x: number, z: number) => number }
export interface FieldBox { minX: number; maxX: number; minZ: number; maxZ: number; top: number }

/** Materials: map.ts's textured wood and bark (so planks look like the trench's); the rest are ours. */
export interface FieldMats { wood: THREE.Material; bark: THREE.Material }

const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3()
/** A local transform as a matrix (position, rotation XYZ, scale). */
function T(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1): THREE.Matrix4 {
  return new THREE.Matrix4().compose(v.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz)), s.set(sx, sy, sz))
}

/** Every geometry merged under one material must share attributes: non-indexed, uv, a tint colour. */
function prep(g: THREE.BufferGeometry, tint: number, k: number): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g
  if (!n.getAttribute('uv')) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.getAttribute('position').count * 2), 2))
  for (const a of Object.keys(n.attributes)) if (a !== 'position' && a !== 'normal' && a !== 'uv') n.deleteAttribute(a)
  const c = new THREE.Color(tint).multiplyScalar(k)
  const cnt = n.getAttribute('position').count
  const col = new Float32Array(cnt * 3)
  for (let i = 0; i < cnt; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b }
  n.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return n
}

/** How a material weathers: caked mud up to `mud` metres above the ground, rust patches and streaks (0..1),
 *  scorching from fire (0..1). */
export interface Weather { mud: number; rust: number; soot: number; grime?: number }

/** Weathering shader, all in world space so merged props need no UVs: cheap value noise gives rust blooms and
 *  streaks run down by the rain, soot blackens the upper parts of things that burned, and wet mud (darker, glossier)
 *  cakes everything up to a ragged line above the ground. */
function weathered(m: THREE.MeshStandardMaterial, w?: Weather): THREE.MeshStandardMaterial {
  if (!w) return m
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey.bind(m)
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r)
    sh.uniforms.wMud = { value: w.mud }; sh.uniforms.wRust = { value: w.rust }; sh.uniforms.wSoot = { value: w.soot }; sh.uniforms.wGrime = { value: w.grime ?? 0 }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float hag;\nvarying float vHag;\nvarying vec3 vWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHag = hag;\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float wMud; uniform float wRust; uniform float wSoot; uniform float wGrime;
varying float vHag; varying vec3 vWp;
float wh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float wn(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wh(i), wh(i + vec3(1,0,0)), f.x), mix(wh(i + vec3(0,1,0)), wh(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(wh(i + vec3(0,0,1)), wh(i + vec3(1,0,1)), f.x), mix(wh(i + vec3(0,1,1)), wh(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float wWet = 0.0; float wRustK = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float n1 = wn(vWp * 1.7), n2 = wn(vWp * 6.3 + 7.1);
  // rust: blooms where the paint has gone, and streaks run down from them
  float bloom = smoothstep(0.52, 0.75, n1 * 0.7 + n2 * 0.3);
  float streak = smoothstep(0.55, 0.85, wn(vec3(vWp.x * 9.0, vWp.y * 0.7, vWp.z * 9.0))) * smoothstep(0.35, 0.6, n1);
  float r = clamp(bloom + streak * 0.6, 0.0, 1.0) * wRust; wRustK = r;
  vec3 rustC = mix(vec3(0.12, 0.055, 0.028), vec3(0.21, 0.095, 0.04), n2);
  diffuseColor.rgb = mix(diffuseColor.rgb, rustC, r * 0.75);
  // soot: the upper body of what burned, patchy
  float s = smoothstep(0.6, 1.8, vHag) * smoothstep(0.3, 0.7, n1 + n2 * 0.3) * wSoot;
  diffuseColor.rgb *= 1.0 - s * 0.7;
  // grime: blotches of dried mud and dark wet patches soaked through cloth
  float gr = smoothstep(0.42, 0.78, n1 * 0.5 + n2 * 0.5) * wGrime;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 0.5, 0.42), gr);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.13, 0.095), smoothstep(0.8, 0.95, n2) * wGrime * 0.7);
  // caked mud up to a ragged line, splashes just above it
  float line = wMud * (0.6 + 0.8 * n1);
  float mud = 1.0 - smoothstep(line * 0.7, line, vHag);
  mud = max(mud, smoothstep(0.78, 0.9, n2) * (1.0 - smoothstep(line, line * 1.6 + 0.05, vHag)) * step(0.001, wMud));
  vec3 mudC = mix(vec3(0.035, 0.028, 0.02), vec3(0.075, 0.06, 0.042), n2);
  diffuseColor.rgb = mix(diffuseColor.rgb, mudC, mud * 0.92);
  wWet = mud * (0.6 + 0.4 * n1);
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.68, wWet);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= (1.0 - wWet) * (1.0 - wRustK);\nroughnessFactor = max(roughnessFactor, wRustK * 0.95);')
  }
  m.customProgramCacheKey = () => `${prevKey()}-weather-${w.mud}-${w.rust}-${w.soot}-${w.grime ?? 0}`
  return m
}

/** Brickwork, one metre square: 4 bricks across, 14 courses, each course offset half a brick, grey mortar.
 *  Near white, so the vertex tint gives each piece of wall its own red. */
function brickTexture(): THREE.Texture {
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#7a766e'
  g.fillRect(0, 0, 256, 256)
  let s = 11
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  const ch = 256 / 14
  for (let row = 0; row < 14; row++) {
    for (let k = -1; k < 5; k++) {
      const x = k * 64 + (row % 2) * 32
      const v = 165 + Math.floor(r() * 60)
      g.fillStyle = `rgb(${v},${Math.floor(v * (0.9 + r() * 0.08))},${Math.floor(v * (0.84 + r() * 0.1))})`
      g.fillRect(x + 2, row * ch + 2, 60, ch - 3)
    }
  }
  const t = new THREE.CanvasTexture(c)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

export function buildField(rnd: () => number, height: (x: number, z: number) => number, wireZ: number[], mats: FieldMats): FieldBuild {
  const L = {
    cloth: [] as THREE.BufferGeometry[], skin: [] as THREE.BufferGeometry[], leather: [] as THREE.BufferGeometry[],
    iron: [] as THREE.BufferGeometry[], rust: [] as THREE.BufferGeometry[], brass: [] as THREE.BufferGeometry[],
    wood: [] as THREE.BufferGeometry[], bark: [] as THREE.BufferGeometry[], stone: [] as THREE.BufferGeometry[],
  }
  const boxes: FieldBox[] = []
  /** The stand-in men (capsules), drawn until the real baked bodies (corpses.ts) have loaded, and where they lie. */
  const D = { cloth: [] as THREE.BufferGeometry[], skin: [] as THREE.BufferGeometry[], leather: [] as THREE.BufferGeometry[], iron: [] as THREE.BufferGeometry[] }
  const dead: DeadSpot[] = []
  const vary = () => 0.8 + rnd() * 0.4
  /** Put geometry `g` into list `to`, transformed by world matrix W (and local L), tinted. */
  const put = (to: THREE.BufferGeometry[], g: THREE.BufferGeometry, W: THREE.Matrix4, Lm?: THREE.Matrix4, tint = 0xffffff, k = vary()) => {
    const x = g.clone()
    if (Lm) x.applyMatrix4(Lm)
    x.applyMatrix4(W)
    to.push(prep(x, tint, k))
  }
  const nearWire = (z: number) => wireZ.some((w) => Math.abs(z - w) < FIELD.wireClear)
  /** A random spot in the field, clear of the wire belts. */
  const spot = (z0 = FIELD.z[0], z1 = FIELD.z[1]): [number, number] => {
    for (let i = 0; i < 20; i++) {
      const x = FIELD.x[0] + rnd() * (FIELD.x[1] - FIELD.x[0]), z = z0 + rnd() * (z1 - z0)
      if (!nearWire(z) && z < FIELD.nearZ && !inRuin(x, z, 2.5)) return [x, z]
    }
    return [0, -30]
  }
  /** World matrix for something lying on the ground at (x, z), yawed, sunk a little into the mud. */
  const onGround = (x: number, z: number, yaw: number, sink = 0.04, tiltX = 0, tiltZ = 0) => T(x, height(x, z) - sink, z, tiltX, yaw, tiltZ)

  // ---------------------------------------------------------------- shared shapes
  const capsule = (r: number, len: number) => new THREE.CapsuleGeometry(r, len, 2, 6).rotateX(Math.PI / 2) // along z
  const torso = capsule(0.16, 0.32)
    const head = new THREE.SphereGeometry(0.105, 8, 6)
  const helmet = new THREE.SphereGeometry(0.16, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1)
  const brim = new THREE.CylinderGeometry(0.2, 0.2, 0.012, 12)
  const boot = new THREE.BoxGeometry(0.11, 0.1, 0.27)
  const hand = new THREE.SphereGeometry(0.05, 6, 4)

  // ---------------------------------------------------------------- the fallen
  /** One limb segment from joint matrix J: turned by (rx, ry), a capsule of length len along local +z.
   *  Returns the joint matrix at its far end. */
  const seg = (to: THREE.BufferGeometry[], W: THREE.Matrix4, J: THREE.Matrix4, rx: number, ry: number, len: number, r: number, tint: number): THREE.Matrix4 => {
    const turn = new THREE.Matrix4().multiplyMatrices(J, T(0, 0, 0, rx, ry, 0))
    put(to, capsule(r, len), W, new THREE.Matrix4().multiplyMatrices(turn, T(0, 0, len / 2)), tint)
    return new THREE.Matrix4().multiplyMatrices(turn, T(0, 0, len))
  }
  const SKIN = 0x3e3a32 // grey, mud-smeared
  /** A man lying where he fell: torso along local z (head at -z), arms and legs bent at random. */
  const body = (W: THREE.Matrix4, hang = 0) => {
    const tint = rnd() < 0.5 ? 0x3a3628 : 0x2e2b22 // khaki, soaked and caked in mud
    put(D.cloth, torso, W, T(0, 0.12, 0, 0, 0, 0, 1.3, 0.72, 1.05), tint)
    put(D.cloth, new THREE.BoxGeometry(0.4, 0.06, 0.08), W, T(0, 0.13, 0.17), 0x3a3326) // belt
    // greatcoat skirt to the knees, collar turned up, webbing crossed over the chest and back
    put(D.cloth, new THREE.CylinderGeometry(0.2, 0.27, 0.42, 9).rotateX(Math.PI / 2), W, T(0, 0.1, 0.38, 0, 0, 0, 1.05, 0.5, 1), tint)
    put(D.cloth, new THREE.CylinderGeometry(0.1, 0.12, 0.08, 8).rotateX(Math.PI / 2), W, T(0, 0.13, -0.3, 0, 0, 0, 1.2, 0.85, 1), tint, 0.85)
    const strap = new THREE.BoxGeometry(0.05, 0.014, 0.52)
    for (const y of [0.235, 0.005]) for (const sx of [-1, 1]) put(D.leather, strap, W, T(sx * 0.07, y, -0.02, 0, sx * 0.42, 0), 0x3d3626, 0.9)
    // ammunition pouches either side of the buckle, the water bottle and entrenching tool at the hip
    for (const sx of [-1, 1]) put(D.leather, new THREE.BoxGeometry(0.14, 0.09, 0.1), W, T(sx * 0.12, rnd() < 0.5 ? 0.21 : 0.04, 0.12), 0x3a3424, 0.9)
    put(D.cloth, capsule(0.055, 0.08).rotateX(Math.PI / 2), W, T(0.24, 0.1, 0.22), 0x2f3326)
    put(D.leather, new THREE.BoxGeometry(0.06, 0.05, 0.24), W, T(-0.24, 0.12, 0.26), 0x3a3424)
    // head (face in the mud or turned up), helmet on or knocked off beside him
    const hz = -0.4, hx = (rnd() - 0.5) * 0.06
    put(D.skin, head, W, T(hx, 0.11, hz, 0, 0, 0, 1, 1.05, 1.1), SKIN)
    const tilt = -0.4 - rnd() * 0.5, roll = (rnd() - 0.5) * 0.6
    if (rnd() < 0.65) {
      put(D.iron, helmet, W, T(hx, 0.16, hz - 0.02, tilt, 0, roll), 0x3e3e33)
      put(D.iron, brim, W, T(hx, 0.14, hz - 0.02, tilt, 0, roll), 0x3e3e33)
    } else {
      const a = rnd() * 6.28, d = 0.35 + rnd() * 0.5
      put(D.iron, helmet, W, T(Math.cos(a) * d, 0.03, hz + Math.sin(a) * d, Math.PI * (rnd() < 0.5 ? 1 : 0)), 0x3e3e33)
      put(D.iron, brim, W, T(Math.cos(a) * d, 0.02, hz + Math.sin(a) * d), 0x3e3e33)
    }
    // arms: upper arm from the shoulder (flung out, under him, reaching), forearm bent at the elbow
    for (const sx of [-1, 1]) {
      const sh = T(sx * 0.22, 0.13, -0.24)
      const out = hang ? 0.15 * sx : sx * (0.6 + rnd() * 1.6) * (rnd() < 0.25 ? -0.4 : 1)
      const e = seg(D.cloth, W, sh, hang ? 1.35 : (rnd() - 0.5) * 0.3, Math.PI + out, 0.27, 0.058, tint)
      const w = seg(D.cloth, W, e, hang ? 0.2 : (rnd() - 0.5) * 0.4, sx * (rnd() * 1.4 - 0.2), 0.25, 0.05, tint)
      put(D.skin, hand, W, new THREE.Matrix4().multiplyMatrices(w, T(0, 0, 0.04, 0, 0, 0, 1, 0.6, 1.3)), SKIN)
    }
    // legs: thigh from the hip, shin bent at the knee, a boot with puttees
    for (const sx of [-1, 1]) {
      const hip = T(sx * 0.1, 0.1, 0.24)
      const k = seg(D.cloth, W, hip, hang ? -1.35 : (rnd() - 0.5) * 0.15, sx * (0.05 + rnd() * 0.45), 0.4, 0.078, tint)
      const bend = rnd() < 0.5 ? rnd() * 1.3 : 0
      const f = seg(D.cloth, W, k, hang ? 0.3 : (rnd() < 0.5 ? -bend : 0), sx * bend * 0.3, 0.38, 0.062, 0x34301f)
      put(D.leather, boot, W, new THREE.Matrix4().multiplyMatrices(f, T(0, -0.02, 0.08, 0.35, 0, 0)), 0x231c15)
    }
    // a pack still on his back, sometimes, and a rolled groundsheet
    if (rnd() < 0.5) put(D.cloth, new THREE.SphereGeometry(0.16, 8, 5).scale(1, 0.45, 0.95), W, T(0, 0.22, -0.06, 0, 0, (rnd() - 0.5) * 0.4), 0x35321f)
    if (rnd() < 0.4) put(D.cloth, capsule(0.06, 0.34).rotateY(Math.PI / 2), W, T(0, 0.27, 0.15), 0x2e2b22)
  }
  for (let i = 0; i < FIELD.bodies; i++) {
    const [x, z] = spot(-8, -95)
    const yaw = rnd() * 6.28
    // face down or on the back: flip the whole man (the shapes are nearly symmetric top and bottom)
    body(onGround(x, z, yaw, 0.14, 0, rnd() < 0.3 ? 0.25 : 0))
    dead.push({ x, z, yaw, hung: false })
  }
  // hung over the wire: bent over a strand at the hips, head and arms down the far side
  for (let i = 0; i < FIELD.onWire && wireZ.length; i++) {
    const wz = wireZ[i % wireZ.length], x = FIELD.x[0] + 8 + rnd() * (FIELD.x[1] - FIELD.x[0] - 16)
    const flip = rnd() < 0.5
    body(new THREE.Matrix4().multiplyMatrices(T(x, height(x, wz) + 0.62, wz), T(0, 0, 0, 1.05, flip ? Math.PI : 0, (rnd() - 0.5) * 0.3)), 1)
    dead.push({ x, z: wz + (flip ? -0.28 : 0.28), yaw: flip ? Math.PI : 0, hung: true })
  }

  // ---------------------------------------------------------------- kit: rifles, helmets, shell cases, a dud
  const stock = new THREE.BoxGeometry(0.045, 0.07, 0.72)
  const barrel = new THREE.CylinderGeometry(0.009, 0.011, 0.62, 6).rotateX(Math.PI / 2)
  for (let i = 0; i < FIELD.rifles; i++) {
    const [x, z] = spot(-5, -105)
    const W = onGround(x, z, rnd() * 6.28, 0.01, 0, Math.PI / 2 * (rnd() < 0.5 ? 1 : 0.1))
    put(L.wood, stock, W, T(0, 0.04, 0.18), 0xa08a6a)
    put(L.iron, barrel, W, T(0, 0.06, -0.42), 0x3a3a3a)
    // some stuck bayonet-first in the mud as a grave marker, with a helmet on the butt
    if (i < 3) {
      const W2 = onGround(x + 1.5, z, rnd() * 6.28, 0.25, Math.PI / 2 - 0.12, 0)
      put(L.wood, stock, W2, T(0, 0, 0.18), 0xa08a6a)
      put(L.iron, barrel, W2, T(0, 0.02, -0.42), 0x3a3a3a)
      const top = new THREE.Matrix4().multiplyMatrices(W2, T(0, 0.03, 0.6, -Math.PI / 2))
      put(L.iron, helmet, top, T(0, 0.02, 0), 0x4a4a3c)
      put(L.iron, brim, top, undefined, 0x4a4a3c)
    }
  }
  for (let i = 0; i < FIELD.helmets; i++) {
    const [x, z] = spot(-4, -115)
    const W = onGround(x, z, rnd() * 6.28, 0.02, rnd() < 0.3 ? Math.PI : (rnd() - 0.5) * 0.6)
    put(L.iron, helmet, W, undefined, 0x4a4a3c)
    put(L.iron, brim, W, undefined, 0x4a4a3c)
  }
  const caseG = new THREE.CylinderGeometry(0.042, 0.045, 0.36, 10)
  const dud = new THREE.CylinderGeometry(0.075, 0.075, 0.42, 10)
  const nose = new THREE.ConeGeometry(0.075, 0.2, 10)
  for (let i = 0; i < FIELD.shells; i++) {
    const [x, z] = spot(-10, -130)
    const W = onGround(x, z, rnd() * 6.28, 0.02, Math.PI / 2, 0)
    if (i < 2) {
      // an unexploded shell half-buried nose-down at an angle
      const D = onGround(x, z, rnd() * 6.28, 0.2, 0.5, 0)
      put(L.rust, dud, D, T(0, 0.12, 0), 0x37302a)
      put(L.rust, nose, D, T(0, -0.19, 0, Math.PI), 0x37302a)
    } else put(L.brass, caseG, W, T(0, 0.04, 0), 0x8a6a35, 0.6 + rnd() * 0.5)
  }

  // ---------------------------------------------------------------- crosses over shallow graves
  const upright = new THREE.BoxGeometry(0.07, 1.0, 0.04)
  const arm = new THREE.BoxGeometry(0.46, 0.07, 0.04)
  {
    const cx = -46, cz = -16
    for (let i = 0; i < FIELD.crosses; i++) {
      const x = cx + (i % 3) * 1.6 + (rnd() - 0.5) * 0.4, z = cz - Math.floor(i / 3) * 2.2 + (rnd() - 0.5) * 0.4
      const W = onGround(x, z, (rnd() - 0.5) * 0.3, 0.25, (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.25)
      put(L.wood, upright, W, T(0, 0.5, 0), 0xa89478)
      put(L.wood, arm, W, T(0, 0.72, 0.01), 0xa89478)
    }
  }

  // ---------------------------------------------------------------- shattered stumps
  for (let i = 0; i < FIELD.stumps; i++) {
    const [x, z] = spot(-12, -140)
    const r = 0.12 + rnd() * 0.25, h = 0.4 + rnd() * 1.6
    const g = new THREE.CylinderGeometry(r * 0.85, r * 1.15, h, 8, 2)
    const p = g.getAttribute('position') as THREE.BufferAttribute
    // splintered top: the top ring torn jagged
    for (let k = 0; k < p.count; k++) if (p.getY(k) > h / 2 - 1e-4) p.setY(k, p.getY(k) + (rnd() - 0.3) * r * 2.2)
    g.computeVertexNormals()
    put(L.bark, g, onGround(x, z, rnd() * 6.28, 0.1, (rnd() - 0.5) * 0.25, (rnd() - 0.5) * 0.25), T(0, h / 2, 0), 0xffffff)
  }

  // ---------------------------------------------------------------- the ruined farm (Step 25; rules/ruin.ts)
  // A walled compound of shelled brick: two farmhouse rooms and a barn, one door (wired shut until a sapper
  // is paid), a cellar hatch, charred roof beams and the barn's broken frame. Bricks share the field's stone
  // mesh (with a brick texture laid on in world space), timber the posts mesh, roof iron the hulk mesh: no
  // new draw calls. The tops are broken in steps; nothing is lower than 1.5 m except where the shells bit
  // into the breaches, and the collision is higher still, so only the zombies clamber in that way.
  {
    const R = RUIN
    const brickT = () => [0x5c3a2c, 0x66402f, 0x523428, 0x6e4a36, 0x4a3a32, 0x77584a][Math.floor(rnd() * 6)] // old Flemish farm brick, sooty
    /** Brick-textured: transformed to the world, then u/v from world position (1 texture tile per metre). */
    const putB = (g: THREE.BufferGeometry, W: THREE.Matrix4, tint = brickT(), k = 0.7 + rnd() * 0.35) => {
      let x = g.clone().applyMatrix4(W)
      x = x.index ? x.toNonIndexed() : x
      const p = x.getAttribute('position'), n = x.getAttribute('normal'), uv = new Float32Array(p.count * 2)
      for (let i = 0; i < p.count; i++) {
        const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i))
        uv[i * 2] = ay > 0.7 ? p.getX(i) : ax > 0.7 ? p.getZ(i) : p.getX(i)
        uv[i * 2 + 1] = ay > 0.7 ? p.getZ(i) : p.getY(i)
      }
      x.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
      L.stone.push(prep(x, tint, k))
    }
    const unit = new THREE.BoxGeometry(1, 1, 1)
    const floorY = height((R.x0 + R.x1) / 2, (R.z0 + R.z1) / 2)
    const nearBreach = (x: number, z: number) => R.breaches.some((b) => Math.hypot((b.out[0] + b.in[0]) / 2 - x, (b.out[1] + b.in[1]) / 2 - z) < 1.1)
    // the walls: pieces 0.4-1.4 m long, each broken off at its own height (in whole courses of 7.2 cm)
    for (const sg of ruinWalls()) {
      const alongX = sg.z0 === sg.z1
      const len = alongX ? Math.abs(sg.x1 - sg.x0) : Math.abs(sg.z1 - sg.z0)
      const outer = sg.x0 === R.x0 && sg.x1 === R.x0 || sg.z0 === R.z0 && sg.z1 === R.z0
      let t = 0
      while (t < len - 0.05) {
        const l = Math.min(len - t, 0.4 + rnd() * 1.0)
        const m = t + l / 2
        const cx = alongX ? Math.min(sg.x0, sg.x1) + m : sg.x0, cz = alongX ? sg.z0 : Math.min(sg.z0, sg.z1) + m
        const breach = nearBreach(cx, cz)
        let h = breach ? 1.5 + rnd() * 0.15 : 1.75 + rnd() * (outer ? 1.6 : 1.0)
        if (!breach && rnd() < 0.12) h += 0.8 // a taller stump
        h = Math.round(h / 0.072) * 0.072
        putB(unit, T(cx, floorY - 0.2 + (h + 0.2) / 2, cz, 0, 0, 0, alongX ? l + 0.02 : R.wallT, h + 0.2, alongX ? R.wallT : l + 0.02))
        t += l
      }
      boxes.push(segBox(sg, floorY + R.wallTop))
    }
    // the door's posts and a lintel stone fallen across the threshold
    for (const dx of [-1, 1]) putB(unit, T(R.door.x + dx * (R.door.w / 2 + 0.12), floorY + 1.1, R.z1, 0, 0, 0, 0.5, 2.6, 0.5), 0x9a8a78)
    putB(unit, T(R.door.x + 0.4, floorY + 0.12, R.z1 + 0.6, 0.1, 0.5, 0.05, 1.6, 0.26, 0.3), 0x9a8a78)
    // a chimney stack still standing at the farmhouse's back corner, the tallest thing out here
    putB(unit, T(R.x0 + 0.65, floorY + 2.6, R.z0 + 0.65, 0, 0, 0, 0.95, 5.6, 0.95))
    putB(unit, T(R.x0 + 0.65, floorY + 5.45, R.z0 + 0.65, 0, 0.2, 0.06, 0.6, 0.2, 0.6), 0x5a4a40)
    boxes.push({ minX: R.x0, maxX: R.x0 + 1.15, minZ: R.z0, maxZ: R.z0 + 1.15, top: floorY + 5.5 })
    // rubble heaped at the foot of the walls, thickest at the breaches, and spilled across the floors
    const heap = (x: number, z: number, n: number, spread: number) => {
      for (let i = 0; i < n; i++) {
        const a = rnd() * 6.28, d = rnd() * spread
        const s = 0.25 + rnd() * 0.45
        putB(unit, T(x + Math.cos(a) * d, floorY + s * 0.2 + rnd() * 0.15 * (1 - d / spread), z + Math.sin(a) * d, rnd() * 3, rnd() * 3, rnd() * 3, s, s * 0.6, s * 0.8))
      }
    }
    for (const b of R.breaches) { heap(b.out[0], b.out[1], 9, 1.3); heap(b.in[0], b.in[1], 7, 1.1) }
    for (let i = 0; i < 10; i++) heap(R.x0 + 1 + rnd() * (R.x1 - R.x0 - 2), R.z0 + 1 + rnd() * (R.z1 - R.z0 - 2), 3, 0.8)
    // charred roof beams of the farmhouse: two still spanning it, one fallen with its end in the floor
    const beam = new THREE.BoxGeometry(1, 0.2, 0.22)
    put(L.wood, beam, T(-38, floorY + 2.35, -62.6, 0, 0, 0.04, 8.4, 1, 1), undefined, 0x2a221c, 0.7)
    put(L.wood, beam, T(-31, floorY + 2.2, -58.2, 0, 0.02, -0.05, 6.4, 1, 1), undefined, 0x2a221c, 0.7)
    put(L.wood, beam, T(-37.2, floorY + 1.1, -58.6, 0, 0.35, 0.36, 6.2, 1, 1), undefined, 0x241d18, 0.65)
    // the barn: what's left of its timber frame (posts, some snapped), a tie beam, and the roof come down as a
    // slope of corrugated iron leaning from the back wall onto the floor
    const post = new THREE.BoxGeometry(0.22, 1, 0.22)
    for (const [px, pz, ph] of [[-27.6, -65.6, 4.2], [-20.4, -65.6, 2.6], [-27.6, -55.4, 3.8], [-20.4, -55.4, 4.1], [-24, -65.6, 4.4]] as [number, number, number][]) {
      put(L.wood, post, T(px, floorY + ph / 2, pz, 0, 0, 0, 1, ph, 1), undefined, 0x4a3e32)
    }
    put(L.wood, beam, T(-24, floorY + 4.1, -65.55, 0, 0, 0.03, 7.4, 1, 1), undefined, 0x4a3e32)
    put(L.wood, beam, T(-25.8, floorY + 3.7, -55.45, 0, 0, -0.18, 4, 1, 1), undefined, 0x4a3e32)
    const sheet = new THREE.BoxGeometry(1.9, 0.02, 0.8)
    for (let i = 0; i < 7; i++) {
      const x = -26.9 + i * 0.95 + (rnd() - 0.5) * 0.3
      if (i === 4) continue // a hole where the light (and the rain) comes in
      put(L.rust, sheet, T(x, floorY + 2.35, -63.3 + (rnd() - 0.5) * 0.4, 0.62 + (rnd() - 0.5) * 0.12, Math.PI / 2 + (rnd() - 0.5) * 0.15, 0, 2.4, 1, 1.4), undefined, 0x5a4a3e)
    }
    // the cellar hatch: a timber frame in the floor, two boards, an iron ring
    {
      const [hx, hz] = R.slots.hatch
      const W = T(hx, floorY + 0.03, hz, 0, 0.1, 0)
      for (const [ox, oz, sx, sz] of [[0, -0.62, 1.4, 0.14], [0, 0.62, 1.4, 0.14], [-0.63, 0, 0.14, 1.38], [0.63, 0, 0.14, 1.38]]) put(L.wood, unit, W, T(ox, 0.03, oz, 0, 0, 0, sx, 0.1, sz), 0x3e3428)
      for (const ox of [-0.28, 0.28]) put(L.wood, unit, W, T(ox, 0.02, 0, 0, 0, 0, 0.54, 0.05, 1.12), 0x5a4c3c)
      put(L.iron, new THREE.TorusGeometry(0.07, 0.012, 4, 10).rotateX(Math.PI / 2), W, T(0.18, 0.06, 0.1), 0x2a2622)
    }
  }

  // ---------------------------------------------------------------- a smashed limber wagon
  {
    const { x: wx, z: wz, yaw } = FIELD.wagon
    const W = T(wx, height(wx, wz) - 0.42, wz, 0, yaw) // sunk to the hubs
    const rim = new THREE.TorusGeometry(0.66, 0.045, 5, 20)
    const spoke = new THREE.BoxGeometry(0.035, 0.62, 0.035)
    const hub = new THREE.CylinderGeometry(0.1, 0.1, 0.2, 8).rotateZ(Math.PI / 2)
    const wheel = (M: THREE.Matrix4) => {
      put(L.wood, rim, M, T(0, 0, 0, 0, Math.PI / 2), 0x6a5c48)
      put(L.iron, hub, M, undefined, 0x2e2a26)
      for (let k = 0; k < 12; k++) if (k !== 4 && k !== 9) put(L.wood, spoke, M, T(0, Math.cos(k * 0.5236) * 0.33, Math.sin(k * 0.5236) * 0.33, k * 0.5236), 0x6a5c48)
    }
    // one wheel still on its axle, the bed tipped onto that side; the other wheel lies flat in the mud
    wheel(new THREE.Matrix4().multiplyMatrices(W, T(-0.75, 0.6, 0, 0, 0, 0.12)))
    wheel(new THREE.Matrix4().multiplyMatrices(W, T(1.9, 0.06, 1.2, 0, 0, Math.PI / 2 - 0.08)))
    put(L.wood, new THREE.BoxGeometry(1.5, 0.5, 1.1), W, T(0.3, 0.3, 0, 0, 0.1, -0.55), 0x5e5040)
    put(L.wood, new THREE.BoxGeometry(1.42, 0.04, 1.02), W, T(0.46, 0.58, 0, 0, 0.1, -0.55), 0x4e4236) // lid, split
    put(L.iron, new THREE.CylinderGeometry(0.04, 0.04, 2.1, 6).rotateZ(Math.PI / 2), W, T(0.2, 0.62, 0, 0, 0, 0.12), 0x2e2a26) // axle
    put(L.wood, new THREE.BoxGeometry(0.08, 0.08, 2.8), W, T(-0.3, 0.12, -1.8, 0.05, 0.25, 0), 0x6a5c48) // the pole, snapped
    boxes.push({ minX: wx - 1.3, maxX: wx + 1.3, minZ: wz - 1, maxZ: wz + 1, top: height(wx, wz) + 0.9 })
  }

  // ---------------------------------------------------------------- clutter: what gets thrown about out there
  {
    // corrugated iron (revetting and dugout roofs, blown out here): a thin box rippled across its width, bent
    const sheet = new THREE.BoxGeometry(1.8, 0.012, 0.75, 6, 1, 18)
    const sp = sheet.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < sp.count; i++) sp.setY(i, sp.getY(i) + Math.sin(sp.getZ(i) * Math.PI * 2 / 0.076) * 0.018)
    for (let i = 0; i < FIELD.sheets; i++) {
      const [x, z] = spot(-5, -115)
      const g = sheet.clone(), p = g.getAttribute('position') as THREE.BufferAttribute
      const bend = (rnd() - 0.5) * 0.8, twist = (rnd() - 0.5) * 0.5
      for (let k = 0; k < p.count; k++) { const u = p.getX(k) / 0.9; p.setY(k, p.getY(k) + bend * u * u * 0.5 + twist * u * p.getZ(k)) }
      g.computeVertexNormals()
      const lean = rnd() < 0.3 // propped against something, or flat in the mud
      put(L.iron, g, onGround(x, z, rnd() * 6.28, lean ? -0.25 : -0.02, lean ? 0.5 + rnd() * 0.4 : (rnd() - 0.5) * 0.1, (rnd() - 0.5) * 0.2), undefined, 0x5a564e)
    }
    // sandbags: the remains of a post, slumped, some burst flat
    const bag = new THREE.SphereGeometry(0.5, 7, 4).scale(0.62, 0.17, 0.33)
    for (let i = 0; i < FIELD.sandbags; i++) {
      const [x, z] = spot(-6, -115)
      // a slumped wall: a row two or three courses high, tumbled at one end, a few bags flung off
      const n = 4 + Math.floor(rnd() * 5), yaw = rnd() * 6.28, R = onGround(x, z, yaw, 0.06)
      for (let k = 0; k < n; k++) for (let c = 0; c < (k < n - 2 ? 2 + (rnd() < 0.4 ? 1 : 0) : 1); c++) {
        const burst = rnd() < 0.2, fall = k >= n - 2
        put(L.cloth, bag, R, T(k * 0.58 + (c % 2) * 0.29 + (fall ? rnd() * 0.5 : 0), 0.08 + c * 0.15 - (fall ? 0.05 : 0), (rnd() - 0.5) * 0.08 + (fall ? (rnd() - 0.5) * 0.9 : 0),
          (rnd() - 0.5) * 0.15, (rnd() - 0.5) * (fall ? 1.5 : 0.15), (rnd() - 0.5) * 0.12, burst ? 1.15 : 1, burst ? 0.55 : 1, burst ? 1.15 : 1), rnd() < 0.5 ? 0x5a4c38 : 0x4e4231)
      }
    }
    // planks and broken timbers
    for (let i = 0; i < FIELD.planks; i++) {
      const [x, z] = spot(-4, -125)
      const len = 0.6 + rnd() * 1.8
      put(L.wood, new THREE.BoxGeometry(0.2 + rnd() * 0.08, 0.035, len), onGround(x, z, rnd() * 6.28, 0.01, (rnd() - 0.5) * 0.25, (rnd() - 0.5) * 0.2), undefined, 0x6a5c48)
    }
    // small-arms ammunition boxes, lids off, one spilled
    const box = new THREE.BoxGeometry(0.45, 0.2, 0.24), lid = new THREE.BoxGeometry(0.47, 0.03, 0.26)
    for (let i = 0; i < FIELD.ammo; i++) {
      const [x, z] = spot(-5, -85)
      const W = onGround(x, z, rnd() * 6.28, 0.05, 0, rnd() < 0.3 ? Math.PI / 2 : 0)
      put(L.wood, box, W, T(0, 0.1, 0), 0x5e5038)
      put(L.wood, lid, W, T(0.1 + rnd() * 0.3, 0.02, 0.32, 0, rnd(), 0.2), 0x5e5038)
    }
    // stretchers dropped where the bearers were hit: two poles and the canvas between, sagging into the mud
    for (let i = 0; i < FIELD.stretchers; i++) {
      const [x, z] = spot(-8, -60)
      const W = onGround(x, z, rnd() * 6.28, 0.02, (rnd() - 0.5) * 0.1, 0)
      for (const sx of [-0.28, 0.28]) put(L.wood, new THREE.CylinderGeometry(0.022, 0.022, 2.3, 6).rotateX(Math.PI / 2), W, T(sx, 0.05, 0), 0x6a5a42)
      put(L.cloth, new THREE.BoxGeometry(0.54, 0.01, 1.8), W, T(0, 0.03, 0), 0x5c5642)
      for (const sz of [-0.8, 0.8]) put(L.iron, new THREE.BoxGeometry(0.6, 0.02, 0.025), W, T(0, 0.02, sz), 0x2a2622)
    }
  }

  // ---------------------------------------------------------------- the tank: rhomboid hull, nosed into a crater
  {
    const { x: tx, z: tz, yaw } = FIELD.tank
    const W = T(tx, height(tx, tz) - 0.55, tz, 0, yaw, 0.13) // nose down, sunk to the tracks
    // side frame outline (x along the length, y up): the long rhomboid of the track run
    const out: [number, number][] = [[-3.9, 1.2], [-3.3, 0.25], [-2.6, 0], [2.4, 0], [3.4, 0.5], [4.1, 1.45], [3.6, 2.3], [2.8, 2.45], [-3.3, 2.45], [-3.9, 1.9]]
    const shape = new THREE.Shape(out.map(([x, y]) => new THREE.Vector2(x, y)))
    const frame = new THREE.ExtrudeGeometry(shape, { depth: 0.62, bevelEnabled: false })
    for (const sz of [-1, 1]) put(L.rust, frame, W, T(0, 0, sz > 0 ? 1.05 : -1.67), 0x2c2723)
    // track plates round the outline, outside each frame (some missing, the run broken)
    const plate = new THREE.BoxGeometry(0.46, 0.06, 0.7)
    for (const sz of [-1, 1]) {
      for (let k = 0; k < out.length; k++) {
        const [ax, ay] = out[k], [bx, by] = out[(k + 1) % out.length]
        const len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.floor(len / 0.5))
        const ang = Math.atan2(by - ay, bx - ax)
        for (let j = 0; j < n; j++) {
          if (sz > 0 && k === 2 && j > 4 && j < 7) continue // the thrown track
          const t = (j + 0.5) / n
          put(L.iron, plate, W, T(ax + (bx - ax) * t + Math.sin(ang) * 0.04, ay + (by - ay) * t - Math.cos(ang) * 0.04, sz * 1.36, 0, 0, ang), 0x3a3029)
        }
      }
    }
    // hull between the frames, the cab on top at the front, sponsons with their guns, an exhaust
    put(L.rust, new THREE.BoxGeometry(6.4, 1.5, 2.1), W, T(-0.1, 1.45, 0), 0x302a25)
    put(L.rust, new THREE.BoxGeometry(1.5, 0.75, 1.3), W, T(2.3, 2.6, 0), 0x302a25)
    for (const sz of [-1, 1]) {
      put(L.rust, new THREE.BoxGeometry(1.7, 1.0, 0.7), W, T(0.2, 1.25, sz * 2.0), 0x2c2723)
      const gun = new THREE.CylinderGeometry(0.06, 0.07, 1.3, 8).rotateZ(Math.PI / 2)
      put(L.iron, gun, W, T(0.9, 1.35, sz * 2.25, 0, sz * 0.35, 0), 0x2a2622)
    }
    put(L.iron, new THREE.CylinderGeometry(0.09, 0.09, 1.0, 8), W, T(-2.6, 2.6, 0.5, 0, 0, 0.2), 0x2a2622)
    // a burst-open hatch hanging off the cab
    put(L.rust, new THREE.BoxGeometry(0.6, 0.04, 0.5), W, T(2.4, 3.05, 0.75, 1.1, 0, 0), 0x302a25)
    // rivet rows round each frame's outer face, and along the sponsons
    const rivet = new THREE.CylinderGeometry(0.026, 0.03, 0.03, 6).rotateX(Math.PI / 2)
    for (const sz of [-1, 1]) {
      const fz = sz * 1.68
      for (let k = 0; k < out.length; k++) {
        const [ax, ay] = out[k], [bx, by] = out[(k + 1) % out.length]
        const len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(len / 0.32))
        const nx = -(by - ay) / len, ny = (bx - ax) / len // inward normal of an anticlockwise outline
        for (let j = 0; j < n; j++) {
          const t = j / n
          put(L.iron, rivet, W, T(ax + (bx - ax) * t + nx * 0.13, ay + (by - ay) * t + ny * 0.13, fz), 0x2e2924, 1)
        }
      }
      for (let j = 0; j < 6; j++) for (const ry of [0.82, 1.68]) put(L.iron, rivet, W, T(-0.55 + j * 0.3, ry, sz * 2.36), 0x2e2924, 1)
      // vision slits in the sponson front, and the cab's
      put(L.iron, new THREE.BoxGeometry(0.02, 0.05, 0.3), W, T(1.06, 1.5, sz * 2.0), 0x070606, 1)
    }
    for (const sz of [-0.35, 0, 0.35]) put(L.iron, new THREE.BoxGeometry(0.02, 0.05, 0.22), W, T(3.06, 2.75, sz), 0x070606, 1)
    // the cooling louvres on the roof behind the cab
    for (let j = 0; j < 7; j++) put(L.rust, new THREE.BoxGeometry(0.1, 0.04, 1.1), W, T(-1.6 + j * 0.22, 2.24, 0, 0, 0, 0.5), 0x2a2420)
    // unditching rails along the roof, the timber beam chained across them at the back (one rail bent up)
    for (const sz of [-0.8, 0.8]) put(L.rust, new THREE.BoxGeometry(5.6, 0.12, 0.1), W, T(-0.9, 2.55, sz, 0, 0, sz > 0 ? 0 : 0.04), 0x2c2723)
    for (let j = 0; j < 5; j++) for (const sz of [-0.8, 0.8]) put(L.rust, new THREE.BoxGeometry(0.08, 0.32, 0.08), W, T(-3.3 + j * 1.3, 2.36, sz), 0x2c2723)
    put(L.wood, new THREE.BoxGeometry(0.32, 0.3, 2.5), W, T(-3.1, 2.78, 0, 0, 0.06, 0), 0x3e342a, 0.8)
    for (const sz of [-0.8, 0.8]) put(L.iron, new THREE.TorusGeometry(0.19, 0.018, 4, 10), W, T(-3.1, 2.78, sz, 0, Math.PI / 2, 0), 0x2a2622)
    // the plates of the thrown track, lying in the mud beside it
    for (let j = 0; j < 7; j++) {
      const lx = -1.5 + j * 0.5 + (rnd() - 0.5) * 0.2, lz = 2.2 + rnd() * 0.5 + j * 0.06
      const wp = new THREE.Vector3(lx, 0, lz).applyMatrix4(W)
      put(L.iron, plate, onGround(wp.x, wp.z, yaw + (rnd() - 0.5) * 0.5, 0.02, (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.2), undefined, 0x3a3029)
    }
    const bb = new THREE.Box3().setFromPoints([[-3.9, 0, -2.4], [4.1, 0, -2.4], [-3.9, 0, 2.4], [4.1, 0, 2.4]].map(([x, y, z]) => new THREE.Vector3(x, y, z).applyMatrix4(W)))
    boxes.push({ minX: bb.min.x + 0.4, maxX: bb.max.x - 0.4, minZ: bb.min.z + 0.4, maxZ: bb.max.z - 0.4, top: height(tx, tz) + 2.4 })
  }

  // ---------------------------------------------------------------- duckboard tracks laid out into the mud
  {
    const runner = new THREE.BoxGeometry(0.06, 0.07, 1.25)
    const slat = new THREE.BoxGeometry(0.62, 0.03, 0.09)
    for (const sx of FIELD.tracks) {
      let x = sx, z = -2.6, dir = (rnd() - 0.5) * 0.2
      for (let k = 0; k < 34; k++) {
        dir += (rnd() - 0.5) * 0.25
        dir = THREE.MathUtils.clamp(dir - (x - sx) * 0.08, -0.35, 0.35) // wander, but keep to the lane through the wire
        const nx = x + Math.sin(dir) * 1.2, nz = z - Math.cos(dir) * 1.2
        const cx = (x + nx) / 2, cz = (z + nz) / 2
        x = nx; z = nz
                if (rnd() < 0.12) continue // blown away
        const h0 = height(cx + Math.sin(dir) * 0.6, cz - Math.cos(dir) * 0.6), h1 = height(cx - Math.sin(dir) * 0.6, cz + Math.cos(dir) * 0.6)
        const broken = rnd() < 0.2
        const W = T(cx, (h0 + h1) / 2 + 0.02 - (broken ? 0.1 : 0), cz, Math.atan2(h0 - h1, 1.2), -dir + (broken ? (rnd() - 0.5) * 0.8 : 0), broken ? (rnd() - 0.5) * 0.4 : 0)
        for (const rx of [-0.25, 0.25]) put(L.wood, runner, W, T(rx, 0, 0), 0x6a5c48)
        for (let j = 0; j < 9; j++) if (!broken || rnd() < 0.6) put(L.wood, slat, W, T((rnd() - 0.5) * 0.03, 0.05, -0.56 + j * 0.14, 0, (rnd() - 0.5) * 0.06, 0), 0x7a6a52)
      }
    }
  }

  // ---------------------------------------------------------------- materials and meshes
  // every vertex learns how high it stands above the mud, for the caked-mud line in the weathering shader
  for (const list of [L.cloth, L.leather, L.skin, L.iron, L.brass, L.rust, L.stone, D.cloth, D.leather, D.skin, D.iron]) for (const g of list) {
    const p = g.getAttribute('position'), h = new Float32Array(p.count)
    for (let i = 0; i < p.count; i++) h[i] = p.getY(i) - height(p.getX(i), p.getZ(i))
    g.setAttribute('hag', new THREE.BufferAttribute(h, 1))
  }
  const std = (color: number, roughness: number, metalness = 0, w?: Weather) => weathered(new THREE.MeshStandardMaterial({ color, roughness, metalness, vertexColors: true }), w)
  const meshes: FieldMesh[] = [
    { geos: [...L.cloth, ...L.leather.map((g) => g)], mat: std(0xffffff, 1, 0, { mud: 0.12, rust: 0, soot: 0, grime: 1 }), name: 'field-bodies', shadow: false, solid: true },
    { geos: L.skin, mat: std(0xffffff, 0.85, 0, { mud: 0.1, rust: 0, soot: 0, grime: 0.8 }), name: 'field-bodies-skin', shadow: false, solid: true },
    { geos: [...L.iron, ...L.brass], mat: std(0xffffff, 0.6, 0.5, { mud: 0.12, rust: 0.55, soot: 0 }), name: 'field-iron', shadow: false, solid: true },
    { geos: L.rust, mat: std(0xffffff, 0.92, 0.25, { mud: 0.9, rust: 1, soot: 1 }), name: 'field-iron-hulk', shadow: true, solid: true },
    { geos: L.stone, mat: Object.assign(std(0xffffff, 1, 0, { mud: 0.5, rust: 0, soot: 0.35 }), { map: brickTexture() }), name: 'field-stone', shadow: true, solid: true },
    { geos: L.wood, mat: mats.wood, name: 'field-posts', shadow: false, solid: true },
    { geos: L.bark, mat: mats.bark, name: 'field-trees', shadow: true, solid: true },
    { geos: [...D.cloth, ...D.leather], mat: std(0xffffff, 1, 0, { mud: 0.12, rust: 0, soot: 0, grime: 1 }), name: 'field-dead', shadow: false, solid: false },
    { geos: D.skin, mat: std(0xffffff, 0.85, 0, { mud: 0.1, rust: 0, soot: 0, grime: 0.8 }), name: 'field-dead-skin', shadow: false, solid: false },
    { geos: D.iron, mat: std(0xffffff, 0.6, 0.5, { mud: 0.12, rust: 0.55, soot: 0 }), name: 'field-dead-iron', shadow: false, solid: false },
  ]
  // cut into FIELD.tile-metre squares: the camera skips squares out of view, small props aren't drawn beyond
  // FIELD.far (the fog has them by then), and only squares near the trench cast shadows (the moon's shadow map
  // is drawn tight round the player, so far casters would only cost)
  const out: FieldMesh[] = []
  const small = ['field-bodies', 'field-iron', 'field-posts'] // many small things: tiled, dropped when far
  for (const m of meshes) {
    if (!m.geos.length) continue
    // the few big things (the tank, the wall, the stumps, the heads and hands) stay one mesh each; they're
    // mostly well out, so they cast no shadow
    if (!small.includes(m.name)) { out.push({ ...m, shadow: false }); continue }
    const bins = new Map<string, THREE.BufferGeometry[]>()
    for (const g of m.geos) {
      g.computeBoundingBox()
      const bb = g.boundingBox!
      const k = `${Math.floor((bb.min.x + bb.max.x) / 2 / FIELD.tile)},${Math.floor((bb.min.z + bb.max.z) / 2 / FIELD.tile)}`
      if (!bins.has(k)) bins.set(k, [])
      bins.get(k)!.push(g)
    }
    for (const [k, geos] of bins) {
      const [ix, iz] = k.split(',').map(Number)
      const centre = new THREE.Vector3((ix + 0.5) * FIELD.tile, 0, (iz + 0.5) * FIELD.tile)
      for (const g of geos) g.translate(-centre.x, 0, -centre.z)
      out.push({ ...m, geos, centre, shadow: m.shadow && (iz + 1) * FIELD.tile > FIELD.shadowZ, far: FIELD.far })
    }
  }
  return { meshes: out, boxes, dead, height }
}

/** Put the field into the scene through map.ts's add() (merge, shadows, solids): each tile at its centre, the
 *  small-prop tiles inside an LOD that drops them beyond their `far` distance. */
export function placeField(f: FieldBuild, scene: THREE.Scene, add: (geos: THREE.BufferGeometry[], mat: THREE.Material, name: string, shadow: boolean, solid: boolean) => THREE.Mesh | null): void {
  const standIns: THREE.Mesh[] = []
  for (const x of f.meshes) {
    const m = add(x.geos, x.mat, x.name, x.shadow, x.solid)
    if (m && x.name.startsWith('field-dead')) standIns.push(m)
    if (!m || !x.centre) continue
    if (!x.far) { m.position.copy(x.centre); m.updateMatrixWorld(); continue }
    scene.remove(m)
    const lod = new THREE.LOD()
    lod.name = x.name + '-lod'
    lod.position.copy(x.centre)
    lod.addLevel(m, 0)
    lod.addLevel(new THREE.Object3D(), x.far)
    scene.add(lod)
    lod.updateMatrixWorld(true)
  }
  // the real men, baked from the soldier and zombie models, replace the stand-ins once they've loaded
  // a few seconds after loading (the bake loads the far models and takes a second or two), not during it
  // The direct Swarm launch already has this soldier in memory. Reuse all five poses
  // without fetching seven more character rigs and their LODs for scenery.
  const compact = import.meta.env.MODE === 'swarm' || new URLSearchParams(location.search).has('swarm')
  if (FIELD.realDead) setTimeout(() => void bakeCorpses(compact ? { models: ['soldier_1'], perModel: 5 } : {}).then((cs) => {
    if (!cs.length) return
    placeCorpses(cs, f, scene)
    for (const m of standIns) { scene.remove(m); m.geometry.dispose() }
  }).catch(() => { /* keep the stand-ins */ }), FIELD.deadDelay * 1000)
}

/** Lay the baked bodies where the stand-ins lay: sunk into the mud, merged per material in FIELD.tile squares,
 *  each in an LOD (dropped past FIELD.far + 15), with the mud and grime shader on their own materials. */
function placeCorpses(cs: Corpse[], f: FieldBuild, scene: THREE.Scene): void {
  const lying = cs.filter((c) => c.pose !== 'hung'), hung = cs.filter((c) => c.pose === 'hung')
  // one material for every body: each vertex takes its colour from the model's own texture where its uv
  // points (sampled once from a small copy), so a whole tile of dead men is one draw call
  const mat = weathered(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), { mud: 0.12, rust: 0, soot: 0, grime: 0.9 })
  const pix = new Map<THREE.Texture, ImageData | null>()
  const sample = (tex: THREE.Texture | null, u: number, v: number, out: THREE.Color): boolean => {
    if (!tex || !tex.image) return false
    let d = pix.get(tex)
    if (d === undefined) {
      d = null
      try {
        const img = tex.image as CanvasImageSource & { width: number; height: number }
        const w = Math.min(256, img.width), h = Math.min(256, img.height)
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h
        const cx = cv.getContext('2d', { willReadFrequently: true })!
        cx.drawImage(img, 0, 0, w, h)
        d = cx.getImageData(0, 0, w, h)
      } catch { d = null }
      pix.set(tex, d)
    }
    if (!d) return false
    u = u - Math.floor(u); v = v - Math.floor(v)
    if (tex.flipY) v = 1 - v
    const x = Math.min(d.width - 1, Math.floor(u * d.width)), y = Math.min(d.height - 1, Math.floor(v * d.height))
    const i = (y * d.width + x) * 4
    out.setRGB(d.data[i] / 255, d.data[i + 1] / 255, d.data[i + 2] / 255, THREE.SRGBColorSpace)
    return true
  }
  const col = new THREE.Color(), base = new THREE.Color()
  const tiles = new Map<string, { centre: THREE.Vector3; by: Map<THREE.Material, THREE.BufferGeometry[]> }>()
  let li = 0, hi = 0
  for (const d of f.dead) {
    const c = d.hung ? (hung.length ? hung[hi++ % hung.length] : null) : (lying.length ? lying[li++ % lying.length] : null)
    if (!c) continue
    const y = f.height(d.x, d.z)
    // lying: tilt to the slope of the ground under him and sink him in; hung: feet in the mud before the wire
    const sx = f.height(d.x + 0.6, d.z) - f.height(d.x - 0.6, d.z), sz = f.height(d.x, d.z + 0.9) - f.height(d.x, d.z - 0.9)
    const W = d.hung ? T(d.x, y - 0.1, d.z, 0, d.yaw, 0) : T(d.x, y - 0.07, d.z, -Math.atan2(sz, 1.8), d.yaw, Math.atan2(sx, 1.2))
    const ix = Math.floor(d.x / FIELD.tile), iz = Math.floor(d.z / FIELD.tile), key = `${ix},${iz}`
    let t = tiles.get(key)
    if (!t) tiles.set(key, (t = { centre: new THREE.Vector3((ix + 0.5) * FIELD.tile, 0, (iz + 0.5) * FIELD.tile), by: new Map() }))
    for (const p of c.parts) {
      const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone()
      for (const a of Object.keys(g.attributes)) if (a !== 'position' && a !== 'normal' && a !== 'uv') g.deleteAttribute(a)
      if (!g.getAttribute('uv')) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2))
      if (!g.getAttribute('normal')) g.computeVertexNormals()
      g.applyMatrix4(W)
      const pa = g.getAttribute('position'), h = new Float32Array(pa.count)
      for (let i = 0; i < pa.count; i++) h[i] = pa.getY(i) - f.height(pa.getX(i), pa.getZ(i))
      g.setAttribute('hag', new THREE.BufferAttribute(h, 1))
      g.translate(-t.centre.x, 0, -t.centre.z)
      // colours from the texture (or the plain colour), darkened as if soaked; skin goes grey
      const sm = p.mat as THREE.MeshStandardMaterial
      base.copy(sm.color ?? col.set(0xffffff))
      const skin = /skin/i.test(sm.name)
      const uv = g.getAttribute('uv'), C = new Float32Array(pa.count * 3)
      for (let i = 0; i < pa.count; i++) {
        if (!sample(sm.map ?? null, uv.getX(i), uv.getY(i), col)) col.setRGB(1, 1, 1)
        col.multiply(base).multiplyScalar(skin ? 0.42 : 0.7)
        if (skin) col.lerp(new THREE.Color(0.06, 0.065, 0.055), 0.35)
        C[i * 3] = col.r; C[i * 3 + 1] = col.g; C[i * 3 + 2] = col.b
      }
      g.setAttribute('color', new THREE.BufferAttribute(C, 3))
      if (!t.by.has(mat)) t.by.set(mat, [])
      t.by.get(mat)!.push(g)
    }
  }
  for (const t of tiles.values()) {
    const lod = new THREE.LOD()
    lod.name = 'field-fallen-lod'
    lod.position.copy(t.centre)
    const grp = new THREE.Group()
    for (const [m, geos] of t.by) {
      const merged = mergeGeometries(geos, false)
      if (!merged) continue
      const mesh = new THREE.Mesh(merged, m)
      mesh.name = 'field-fallen'
      mesh.receiveShadow = true
      grp.add(mesh)
    }
    lod.addLevel(grp, 0)
    lod.addLevel(new THREE.Object3D(), FIELD.far + 15)
    scene.add(lod)
    lod.updateMatrixWorld(true)
  }
}
