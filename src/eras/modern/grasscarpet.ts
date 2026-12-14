// Night look: a carpet of long grass round you. The wood's own tufts (townplants.ts) are spread over 60,000 m², a
// tuft every few metres; this layer is thick (several a square metre) but only within `radius` of you: each tuft has
// a place in a square tile that is wrapped round you as you move, so the same few thousand tufts are always the
// ones nearest you. They shrink away towards the edge of the tile, so you never see where it ends. Grass only grows
// where grass belongs: out in the wood, and on the playing field. One draw call.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Tracker } from '../../genre/track.ts'
import { TERRAIN_GLSL } from './terrain.ts'

/** Tim: the grass carpet. count per quality tier (Low: none), radius in m, tuft size in m. */
export const GRASS_CARPET = {
  count: { low: 0, medium: 5200, high: 11000 } as Record<string, number>,
  radius: 15,
  /** The inner share of the radius where tufts are full size; they shrink to nothing at the edge. */
  full: 0.55,
  tuft: { w: 0.62, h: 0.75 },
  wind: 0.16,
  /** Step 1: in the wood, grass only in patches: noise above patch[0]..patch[1] (0–1), noise cells 1/patchScale m. */
  patch: [0.4, 0.75], patchScale: 0.08,
  /** ...past a full verge this many m deep at the wood's edge. */
  verge: 4,
}

/** Long thin blades on a card (alpha). */
function blades(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 128; c.height = 128
  const g = c.getContext('2d')!
  let s = 31
  const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647 }
  g.fillStyle = '#fff'
  for (let i = 0; i < 70; i++) {
    const x = 6 + r() * 116, h = 50 + r() * 78, lean = (r() - 0.5) * 46, w = 1.2 + r() * 1.8
    g.beginPath(); g.moveTo(x - w, 128); g.quadraticCurveTo(x + lean * 0.25, 128 - h * 0.55, x + lean, 128 - h); g.quadraticCurveTo(x + lean * 0.25 + w * 0.3, 128 - h * 0.55, x + w, 128); g.fill()
  }
  const t = new THREE.CanvasTexture(c)
  t.anisotropy = 4
  return t
}

function tuftGeo(w: number, h: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  for (let i = 0; i < 3; i++) { const g = new THREE.PlaneGeometry(w, h, 1, 1); g.translate(0, h / 2, 0); g.rotateY(i * Math.PI / 3 + 0.3); parts.push(g) }
  const g = mergeGeometries(parts, false)!
  for (const p of parts) p.dispose()
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0)
  const p = g.attributes.position, col = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) { const k = p.getY(i) / h; col[i * 3] = 0.08 + 0.24 * k; col[i * 3 + 1] = 0.13 + 0.36 * k; col[i * 3 + 2] = 0.06 + 0.11 * k } // dark roots, lit green-gold tips
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}

export class GrassCarpet {
  private readonly mesh: THREE.InstancedMesh | null = null
  private readonly u = { uCenter: { value: new THREE.Vector2() }, uT: { value: 0 } }

  /** `field` = the playing field (x0, z0, x1, z1); grass also grows anywhere further than `town` from the middle. */
  constructor(t: Tracker, root: THREE.Object3D, tier: string, town: number, field: { x0: number; z0: number; x1: number; z1: number }) {
    const G = GRASS_CARPET, n = G.count[tier] ?? 0
    if (!n) return
    let s = 77
    const r = (): number => { s = (s * 16807) % 2147483647; return s / 2147483647 }
    const mat = t.track(new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x8c9a72, roughness: 0.9, side: THREE.DoubleSide, alphaMap: t.track(blades()), alphaTest: 0.45, alphaToCoverage: true }))
    const R = G.radius.toFixed(2), F = (G.radius * G.full).toFixed(2)
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u)
      sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
        uniform vec2 uCenter; uniform float uT;
        vec2 carpetShift; float carpetLift;
        ${TERRAIN_GLSL}
        float carpetHash(vec2 q) { return fract(sin(dot(q, vec2(127.1, 311.7))) * 43758.5453); }
        float carpetNoise(vec2 q) {
          vec2 i = floor(q), f = fract(q); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(carpetHash(i), carpetHash(i + vec2(1.0, 0.0)), f.x), mix(carpetHash(i + vec2(0.0, 1.0)), carpetHash(i + vec2(1.0, 1.0)), f.x), f.y);
        }`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        {
          vec2 ip = instanceMatrix[3].xz;
          // the tuft's place in the tile, wrapped round the player
          vec2 p = uCenter + mod(ip - uCenter + ${R}, 2.0 * ${R}) - ${R};
          carpetShift = p - ip; carpetLift = terrainAt(p) - 0.05; // on the hills (terrain.ts)
          vec2 a = abs(p);
          // step 1: in the wood the grass grows in patches (glades), with bare leaf litter, ferns and rocks between;
          // a full verge along the wood's edge. A tuft is either there or not (no shrunken stubs at a patch's edge)
          float m = max(a.x, a.y);
          float patchy = smoothstep(${G.patch[0].toFixed(2)}, ${G.patch[1].toFixed(2)}, carpetNoise(p * ${G.patchScale.toFixed(3)}));
          float grows = step(${(town + 0.5).toFixed(2)}, m) * step(carpetHash(ip * 1.7), mix(1.0, patchy, smoothstep(${(town + G.verge).toFixed(2)}, ${(town + G.verge + 8).toFixed(2)}, m)))
            + step(${field.x0.toFixed(2)}, p.x) * step(p.x, ${field.x1.toFixed(2)}) * step(${field.z0.toFixed(2)}, p.y) * step(p.y, ${field.z1.toFixed(2)});
          float edge = 1.0 - smoothstep(${F}, ${R}, length(p - uCenter));
          transformed *= min(1.0, grows) * edge;
          float ph = uT * 1.4 + p.x * 0.23 + p.y * 0.19;
          float w = sin(ph) * 0.6 + sin(ph * 2.3 + 1.7) * 0.3 + sin(ph * 5.3) * 0.1;
          float k = ${G.wind.toFixed(3)} * transformed.y * transformed.y;
          transformed.x += w * k; transformed.z += cos(ph * 0.8) * k * 0.5;
        }`)
        .replace('#include <project_vertex>', `
          vec4 mvPosition = vec4(transformed, 1.0);
          mvPosition = instanceMatrix * mvPosition;
          mvPosition.xz += carpetShift; mvPosition.y += carpetLift;
          mvPosition = modelViewMatrix * mvPosition;
          gl_Position = projectionMatrix * mvPosition;`)
      // lit as the ground is (both faces), so a tuft is never a black cut-out
      sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);')
    }
    mat.customProgramCacheKey = () => `grass-carpet-${R}-${town}`
    const geo = t.track(tuftGeo(G.tuft.w, G.tuft.h))
    const m = new THREE.InstancedMesh(geo, mat, n)
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color()
    const size = G.radius * 2
    for (let i = 0; i < n; i++) {
      const k = 0.65 + r() * 0.7
      q.setFromEuler(e.set((r() - 0.5) * 0.12, r() * Math.PI * 2, (r() - 0.5) * 0.12))
      m.setMatrixAt(i, m4.compose(v.set((r() - 0.5) * size, 0, (r() - 0.5) * size), q, sc.set(k, k * (0.7 + r() * 0.8), k)))
      m.setColorAt(i, c.setRGB(1 - 0.35 * r(), 1 - 0.2 * r(), 1 - 0.4 * r()))
    }
    m.frustumCulled = false // it is always round you
    m.name = 'grass-carpet'
    root.add(m)
    this.mesh = m
  }

  update(dt: number, x: number, z: number): void {
    if (!this.mesh) return
    this.u.uT.value += dt
    this.u.uCenter.value.set(x, z)
  }
}
