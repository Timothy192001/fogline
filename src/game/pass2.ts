// Map pass 2 (Dec 15): the WW1 field pushed toward the concept renders (tools/terrain/concept.py).
//
// - Atmosphere (tuneAtmosphere): a cooler, lighter dusk-overcast haze. The fog, the sky's horizon and the ground
//   mist share one colour so the far field melts into the sky; a lavender-warm band sits on the horizon; a faint
//   warm rim light from the burning line edges the sandbags. The fog DENSITY (the gameplay part) is not touched.
// - Puddles (placePuddles): standing water in the craters and along the trench floor, one shader: a murky body,
//   the sky's horizon/zenith colours mirrored at grazing angles (fresnel), the burning line's glow and rain rings.
//   Crater water is found by scanning the ground height for hollows, and each puddle's outline is cut where the
//   water level meets the ground, so it never floats or sinks. One draw call.
// - Kit (placeKit2, public/eras/modern/scans/fl_pass2.glb, tools/terrain/kit2.py): concertina coils, screw pickets and
//   splintered stakes across no-man's-land, slumped sandbags and timber braces in the trench. All instanced, none
//   solid (gameplay is unchanged).
import { tileMatrices } from '../engine/tiles.ts'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { outsideHeight, T } from './map.ts'
import { WIRE } from './wire.ts'

type Tier = 'low' | 'medium' | 'high'

export const PASS2 = {
  /** The dusk haze: fog colour = sky horizon = mist. */
  fog: 0x3e4651,
  horizon: [0.235, 0.245, 0.285] as [number, number, number],
  mid: [0.09, 0.098, 0.125] as [number, number, number],
  zenith: [0.032, 0.038, 0.06] as [number, number, number],
  cloudLit: [0.27, 0.275, 0.32] as [number, number, number],
  mist: 0x7d8696,
  /** Warm rim from the burning line (no shadows). */
  rim: { color: 0xb86a40, intensity: 0.9 },
  /** Counts by tier. */
  coils: { low: 10, medium: 26, high: 44 } as Record<Tier, number>,
  pickets: { low: 24, medium: 60, high: 100 } as Record<Tier, number>,
  stakes: { low: 20, medium: 50, high: 90 } as Record<Tier, number>,
  slumps: { low: 6, medium: 14, high: 24 } as Record<Tier, number>,
  braces: { low: 0, medium: 12, high: 22 } as Record<Tier, number>,
  puddles: { low: 12, medium: 26, high: 44 } as Record<Tier, number>,
}

const base = (): string => (import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? './'

function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Fog, sky and light for the WW1 night (not in Settings > Daylight). Returns the extra light. */
export function tuneAtmosphere(scene: THREE.Scene, sky: THREE.ShaderMaterial, hemi: THREE.HemisphereLight, sun: THREE.DirectionalLight, tier: Tier): THREE.DirectionalLight {
  const P = PASS2
  const fog = scene.fog as THREE.FogExp2
  fog.color.setHex(P.fog)
  if (scene.background instanceof THREE.Color) scene.background.copy(fog.color)
  const u = sky.uniforms
  u.uHorizon.value.setRGB(...P.horizon, THREE.SRGBColorSpace)
  u.uMid.value.setRGB(...P.mid, THREE.SRGBColorSpace)
  u.uZenith.value.setRGB(...P.zenith, THREE.SRGBColorSpace)
  u.uCloudLit.value.setRGB(...P.cloudLit, THREE.SRGBColorSpace)
  u.uFog.value.copy(fog.color)
  // layered horizon: a lavender-warm band under the haze, a dark far ridge of ground-hugging smoke above it
  sky.fragmentShader = sky.fragmentShader.replace('// haze/fog toward the horizon and below it', `
        float band = exp(-d.y * 14.0);
        float bandN = 0.6 + 0.4 * noise(vec2(atan(d.z, d.x) * 5.0, uTime * 0.01));
        col += vec3(0.16, 0.1, 0.12) * band * bandN * (0.5 + uBurn.y);
        col *= 1.0 - 0.28 * smoothstep(0.0, 0.05, d.y) * (1.0 - smoothstep(0.05, 0.12, d.y)) * fbm3(vec2(atan(d.z, d.x) * 9.0, 3.0));
        // haze/fog toward the horizon and below it`)
  sky.needsUpdate = true
  hemi.groundColor.setHex(0x34291f)
  const rim = new THREE.DirectionalLight(P.rim.color, P.rim.intensity)
  rim.position.set(30, 18, -90)
  rim.name = 'burn-rim'
  scene.add(rim)
  if (tier === 'high') { sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 3 }
  return rim
}

// ------------------------------------------------------------------ puddles
function puddleMaterial(sky: THREE.ShaderMaterial, uTime: { value: number }, uFlash: { value: number }, mask: boolean): THREE.ShaderMaterial {
  const su = sky.uniforms
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      uHorizon: { value: su.uHorizon.value }, uZenith: { value: su.uZenith.value }, uBurn: { value: su.uBurn.value },
      uTime, uFlash, uWet: { value: 1 },
    }]),
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      attribute float aR;
      varying vec3 vW; varying float vR;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz; vR = aR;
        vec4 mvPosition = viewMatrix * w;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform vec3 uHorizon, uZenith, uBurn; uniform float uTime, uFlash;
      varying vec3 vW; varying float vR;
      float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(h2(i), h2(i + vec2(1, 0)), u.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), u.x), u.y); }
      // rain rings: one expanding ring per cell, at a random phase
      float rings(vec2 p) {
        vec2 c = floor(p), f = fract(p) - 0.5;
        float ph = fract(uTime * 0.7 + h2(c) * 7.0);
        float d = length(f - (vec2(h2(c + 3.1), h2(c + 8.7)) - 0.5) * 0.5);
        return sin((d - ph * 0.5) * 38.0) * smoothstep(0.5, 0.0, ph) * smoothstep(0.5, 0.0, d);
      }
      void main() {
        vec3 V = normalize(cameraPosition - vW);
        vec2 q = vW.xz;
        float rg = rings(q * 2.2) * 0.5 + rings(q * 3.7 + 5.0) * 0.3;
        vec2 slope = vec2(n2(q * 3.0 + uTime * 0.2) - 0.5, n2(q * 3.0 + 9.0 - uTime * 0.17) - 0.5) * 0.06 + vec2(rg, rg * 0.7) * 0.035;
        vec3 N = normalize(vec3(slope.x, 1.0, slope.y));
        vec3 R = reflect(-V, N);
        float fr = pow(1.0 - clamp(dot(V, N), 0.0, 1.0), 3.0);
        fr = clamp(0.06 + 0.94 * fr, 0.0, 1.0);
        // the sky in the water: horizon colour low, zenith high, the burning line's glow, the guns' flash
        vec3 sky = mix(uHorizon, uZenith, smoothstep(0.0, 0.7, R.y)) * 0.85;
        float burn = pow(max(dot(normalize(R.xz + 1e-4), normalize(uBurn.xz)), 0.0), 4.0) * (1.0 - smoothstep(0.0, 0.5, R.y));
        sky += vec3(0.55, 0.22, 0.08) * burn * uBurn.y * 1.6 + vec3(1.0, 0.7, 0.4) * uFlash * 0.8;
        vec3 body = vec3(0.028, 0.03, 0.03) + vec3(0.018, 0.014, 0.01) * n2(q * 1.3);
        vec3 col = mix(body, sky, fr);
        col += vec3(0.5, 0.55, 0.6) * max(rg, 0.0) * 0.05;
        float a = ${mask ? 'smoothstep(0.52, 0.7, n2(q * 0.55) * 0.6 + n2(q * 1.9) * 0.4) * 0.92' : '(1.0 - smoothstep(0.55, 1.0, vR)) * 0.9'};
        gl_FragColor = vec4(col, a);
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

/** Standing water: scan the field for hollows and fill each to a level; swap the old crater and trench water. */
export function placePuddles(scene: THREE.Scene, sky: THREE.ShaderMaterial, tier: Tier, uTime: { value: number }, uFlash: { value: number }): THREE.Mesh[] {
  const out: THREE.Mesh[] = []
  // hide the old flat crater pools; the shader water replaces them
  scene.traverse((o) => { if (o.name === 'crater-water') o.visible = false })
  const pos: number[] = [], rad: number[] = [], idx: number[] = []
  const cands: { x: number; z: number; depth: number }[] = []
  const ring = (x: number, z: number, r: number) => {
    let s = 0
    for (let k = 0; k < 8; k++) s += outsideHeight(x + Math.cos(k * 0.785) * r, z + Math.sin(k * 0.785) * r)
    return s / 8
  }
  for (let x = -92; x <= 92; x += 2) for (let z = -8; z >= -118; z -= 2) {
    if (T.wire.some((w) => Math.abs(z - w) < 0.9)) continue
    const h = outsideHeight(x, z)
    const depth = ring(x, z, 2.4) - h
    if (depth < 0.28) continue
    // local minimum of the 3x3 neighbourhood
    let low = true
    for (let i = -1; i <= 1 && low; i++) for (let j = -1; j <= 1; j++) if ((i || j) && outsideHeight(x + i * 2, z + j * 2) < h) { low = false; break }
    if (low) cands.push({ x, z, depth })
  }
  cands.sort((a, b) => b.depth - a.depth)
  const take: typeof cands = []
  for (const c of cands) {
    if (take.length >= PASS2.puddles[tier]) break
    if (take.some((t) => Math.hypot(t.x - c.x, t.z - c.z) < 5)) continue
    take.push(c)
  }
  const N = 18
  for (const c of take) {
    const h0 = outsideHeight(c.x, c.z)
    const lvl = h0 + Math.min(0.22, c.depth * 0.45)
    const centre = pos.length / 3
    pos.push(c.x, lvl + 0.012, c.z); rad.push(0)
    for (let k = 0; k < N; k++) {
      const a = (k / N) * Math.PI * 2
      let r = 0.2
      while (r < 5 && outsideHeight(c.x + Math.cos(a) * r, c.z + Math.sin(a) * r) < lvl) r += 0.12
      r = Math.max(0.3, r - 0.06)
      pos.push(c.x + Math.cos(a) * r, lvl + 0.012, c.z + Math.sin(a) * r); rad.push(1)
    }
    for (let k = 0; k < N; k++) idx.push(centre, centre + 1 + k, centre + 1 + ((k + 1) % N))
  }
  if (take.length) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('aR', new THREE.Float32BufferAttribute(rad, 1))
    g.setIndex(idx)
    g.computeBoundingSphere()
    const m = new THREE.Mesh(g, puddleMaterial(sky, uTime, uFlash, false))
    m.name = 'puddles'; m.renderOrder = 1; m.frustumCulled = true
    scene.add(m); out.push(m)
  }
  // the trench floor's water (between the slats): patchy, mirrored
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || mesh.name || out.includes(mesh)) return
    const mat = mesh.material as THREE.MeshStandardMaterial
    if (!mat?.isMeshStandardMaterial || mat.roughness > 0.05 || mat.metalness !== 0) return
    const bb = mesh.geometry.boundingBox ?? (mesh.geometry.computeBoundingBox(), mesh.geometry.boundingBox!)
    if (Math.abs(bb.min.y - (T.floor + 0.035)) > 0.01 || bb.max.x - bb.min.x < 150) return
    const aR = new Float32Array(mesh.geometry.getAttribute('position').count)
    mesh.geometry.setAttribute('aR', new THREE.BufferAttribute(aR, 1))
    mesh.material = puddleMaterial(sky, uTime, uFlash, true)
    mesh.renderOrder = 1
  })
  return out
}

// ------------------------------------------------------------------ the kit
export async function placeKit2(scene: THREE.Scene, tier: Tier, alive: () => boolean = () => true): Promise<THREE.InstancedMesh[]> {
  let g: { scene: THREE.Group }
  try { g = await new GLTFLoader().loadAsync(`${base()}eras/modern/scans/fl_pass2.glb`) } catch (e) { console.warn('pass2 kit', e); return [] }
  if (!alive()) return []
  g.scene.updateMatrixWorld(true)
  const kinds = new Map<string, { geo: THREE.BufferGeometry; mat: THREE.Material }[]>()
  for (const node of g.scene.children) {
    const list: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = []
    node.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const geo = m.geometry.clone().applyMatrix4(m.matrixWorld)
      for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'uv'].includes(k)) geo.deleteAttribute(k)
      list.push({ geo, mat: m.material as THREE.Material })
    })
    kinds.set(node.name, list)
  }
  const r = mulberry(1915)
  const poses = new Map<string, THREE.Matrix4[]>()
  const put = (kind: string, x: number, y: number, z: number, yaw: number, s: number, tx = 0, tz = 0) => {
    const l = poses.get(kind) ?? []
    l.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(tx, yaw, tz, 'YXZ')), new THREE.Vector3(s, s, s)))
    poses.set(kind, l)
  }
  const inLane = (x: number) => WIRE.lanes.some((l) => Math.abs(l - x) < WIRE.laneW * 0.5 + 1.2)
  const slope = (x: number, z: number) => [(outsideHeight(x, z + 0.8) - outsideHeight(x, z - 0.8)) / 1.6, -(outsideHeight(x + 0.8, z) - outsideHeight(x - 0.8, z)) / 1.6]
  // coils: along and just in front of the wire lines, and a few lying loose in the open
  for (let i = 0, n = 0; i < 500 && n < PASS2.coils[tier]; i++) {
    const near = r() < 0.7
    const z = near ? T.wire[Math.floor(r() * T.wire.length)] + (r() - 0.5) * 3.4 : -28 - r() * 80
    const x = -95 + r() * 190
    if (inLane(x)) continue
    const [tx, tz] = slope(x, z)
    put('p2_coil', x, outsideHeight(x, z) - 0.03, z, near ? (r() - 0.5) * 0.5 : r() * 6.3, 0.85 + r() * 0.5, tx * 0.5, tz * 0.5); n++
  }
  // screw pickets (some leaning) and splintered stakes in loose rows out in the field
  for (let i = 0, n = 0; i < 600 && n < PASS2.pickets[tier]; i++) {
    const z = -26 - r() * 95, x = -100 + r() * 200
    if (T.wire.some((w) => Math.abs(z - w) < 1.4) || (z > -30 && inLane(x))) continue
    put('p2_picket', x, outsideHeight(x, z) - 0.1, z, r() * 6.3, 0.9 + r() * 0.3, (r() - 0.5) * 0.4, (r() - 0.5) * 0.4); n++
  }
  for (let i = 0, n = 0; i < 600 && n < PASS2.stakes[tier]; i++) {
    const z = -9 - r() * 110, x = -105 + r() * 210
    if (T.wire.some((w) => Math.abs(z - w) < 1.0) || (z > -30 && inLane(x))) continue
    put('p2_stake', x, outsideHeight(x, z) - 0.15, z, r() * 6.3, 0.9 + r() * 0.5, (r() - 0.5) * 0.5, (r() - 0.5) * 0.5); n++
  }
  // trench: slumped sandbags at the foot of the back wall, timber braces up it (clear of ladders and dugout doors)
  const free = (x: number) => ![...T.ladders, ...T.dugouts].some((l) => Math.abs(l - x) < 3.2) && Math.abs(x) < 96
  for (let i = 0, n = 0; i < 300 && n < PASS2.slumps[tier]; i++) {
    const x = -96 + r() * 192
    if (!free(x)) continue
    put('p2_slump', x, T.duck, T.back - 0.34, Math.PI * 0.5 + (r() - 0.5) * 0.3, 0.8 + r() * 0.3); n++
  }
  for (let i = 0, n = 0; i < 300 && n < PASS2.braces[tier]; i++) {
    const x = -96 + r() * 192
    if (!free(x) || [...poses.get('p2_brace') ?? []].some((m) => Math.abs(m.elements[12] - x) < 6)) continue
    put('p2_brace', x, T.duck, T.back - 0.07, 0, 1); n++
  }
  const out: THREE.InstancedMesh[] = []
  for (const [kind, list] of poses) {
    const pieces = kinds.get(kind) ?? []
    // (the colour tweak runs once per piece, as it always has: pieces share their material, so this is part of
    // the look)
    for (const { mat } of pieces) {
      const sm = mat as THREE.MeshStandardMaterial
      sm.envMapIntensity = 0.3
      if (kind === 'p2_coil' || kind === 'p2_picket') sm.color.multiplyScalar(1.4)
      else sm.color.multiply(new THREE.Color(0x9a9088))
    }
    // the pieces of one kind that share a material are merged: one draw for them, not one each
    const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>()
    for (const { geo, mat } of pieces) byMat.set(mat, [...(byMat.get(mat) ?? []), geo])
    const parts: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = []
    for (const [mat, geos] of byMat) {
      const one = geos.length > 1 ? mergeGeometries(geos, false) : geos[0]
      if (one) parts.push({ geo: one, mat })
      else for (const geo of geos) parts.push({ geo, mat })
    }
    for (const { geo, mat } of parts) {
      // the coils (the heavy ones) in 60 m squares, so the ones off to the sides and behind aren't drawn; the
      // light kinds stay one draw each (more pieces would cost more draws than they save)
      for (const part of kind === 'p2_coil' ? tileMatrices(list, 60) : [list]) {
        const im = new THREE.InstancedMesh(geo, mat, part.length)
        part.forEach((m, i) => im.setMatrixAt(i, m))
        im.instanceMatrix.needsUpdate = true
        im.name = kind
        im.castShadow = false
        im.receiveShadow = kind === 'p2_slump' || kind === 'p2_brace'
        im.computeBoundingSphere()
        scene.add(im); out.push(im)
      }
    }
  }
  return out
}
