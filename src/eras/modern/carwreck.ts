// A burnt-out car: a real saloon's side outline (bonnet, windscreen, roof, rear window, boot) extruded to its width
// with rounded edges, the glass gone (the window bands dark, the cabin glowing where it still burns), bare steel
// wheels with the tyres burnt off. The paint is gone too: rusted, scorched steel (Poly Haven rusty_metal_02, CC0).
// One merged geometry per car, two materials (shell, rims); a few hundred triangles.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Tracker } from '../../genre/track.ts'

/** Tim: the car's size (m) and look. */
export const CAR = {
  length: 4.4, width: 1.74, wheelR: 0.31, wheelBase: 2.62,
  /** the window band: from this height up to the roof, dark (no glass), with pillars left in */
  sill: 0.98,
  /** how much the cabin glows (still burning inside) */
  glow: 0.4,
}

/** The side outline, x along the car (front +), y up: a saloon. */
function outline(): THREE.Shape {
  const L = CAR.length / 2
  const s = new THREE.Shape()
  s.moveTo(-L + 0.05, 0.3)
  s.lineTo(L - 0.12, 0.3)
  s.quadraticCurveTo(L + 0.02, 0.32, L, 0.55) // front bumper
  s.quadraticCurveTo(L - 0.02, 0.76, L - 0.3, 0.8) // nose
  s.lineTo(0.75, 0.94) // bonnet
  s.quadraticCurveTo(0.55, 0.97, 0.42, 1.08)
  s.lineTo(0.02, 1.38) // windscreen
  s.quadraticCurveTo(-0.08, 1.43, -0.2, 1.43)
  s.lineTo(-0.95, 1.42) // roof
  s.quadraticCurveTo(-1.1, 1.41, -1.18, 1.34)
  s.lineTo(-1.55, 1.04) // rear window
  s.lineTo(-L + 0.18, 1.0) // boot
  s.quadraticCurveTo(-L - 0.02, 0.98, -L, 0.7)
  s.quadraticCurveTo(-L, 0.36, -L + 0.05, 0.3) // rear bumper
  return s
}

/** Is a point of the side (x, y) in a window (dark): above the sill, between the screens, off the pillars. */
function inWindow(x: number, y: number): boolean {
  if (y < CAR.sill) return false
  const screen = 0.42 - (y - 1.08) * 1.33, rear = -1.18 - (1.34 - y) * 1.2 // inside the screen lines
  if (x > screen - 0.06 || x < rear + 0.06) return false
  return Math.abs(x - -0.42) > 0.07 // B pillar
}

/** `parked`: an abandoned car (streetclutter.ts), its tyres still on. */
export function carGeometry(kind: 'burnt' | 'parked' = 'burnt'): { shell: THREE.BufferGeometry; rims: THREE.BufferGeometry } {
  const W = CAR.width
  const body = new THREE.ExtrudeGeometry(outline(), { depth: W - 0.16, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.07, bevelSegments: 2, curveSegments: 6, steps: 1 })
  body.translate(0, 0, -(W - 0.16) / 2)
  // the cabin narrower than the body (tumblehome): pull the upper part in
  const P = body.attributes.position
  for (let i = 0; i < P.count; i++) { const y = P.getY(i); if (y > CAR.sill) P.setZ(i, P.getZ(i) * (1 - (y - CAR.sill) * 0.28)) }
  body.computeVertexNormals()
  // colours: scorched steel; the window bands black, glowing a little low down (embers in the seats)
  const g = body.index ? body.toNonIndexed() : body
  if (g !== body) body.dispose()
  const p = g.attributes.position, n = g.attributes.normal, col = new Float32Array(p.count * 3), glow = new Float32Array(p.count)
  for (let i = 0; i < p.count; i += 3) { // per triangle, so a window's edge is sharp
    const cx = (p.getX(i) + p.getX(i + 1) + p.getX(i + 2)) / 3, cy = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3
    const side = Math.abs(n.getZ(i)) > 0.6, top = n.getY(i) > 0.75
    const win = side ? inWindow(cx, cy) : !top && cy > CAR.sill + 0.04 && (cx > 0.05 || cx < -1.2) && Math.abs(n.getX(i)) > 0.3 // the screens
    for (let k = 0; k < 3; k++) {
      const y = p.getY(i + k), soot = THREE.MathUtils.clamp(1.15 - y * 0.45, 0.4, 1) // blacker low down and on the bonnet
      const c = win ? 0.03 : 0.55 + 0.45 * soot
      col[(i + k) * 3] = c; col[(i + k) * 3 + 1] = c * (win ? 1 : 0.92); col[(i + k) * 3 + 2] = c * (win ? 1 : 0.86)
      glow[i + k] = kind === 'parked' ? (win ? 1 : 0) : win ? THREE.MathUtils.clamp(1.3 - (y - CAR.sill) * 2.2, 0, 1) : 0 // parked: just which is glass
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1))
  // a dark cabin floor and seat backs inside, seen through the empty windows
  const inner = new THREE.BoxGeometry(2.0, 0.5, W - 0.4).translate(-0.45, CAR.sill + 0.05, 0).toNonIndexed()
  const ic = new Float32Array(inner.attributes.position.count * 3).fill(0.02), ig = new Float32Array(inner.attributes.position.count).fill(1)
  inner.setAttribute('color', new THREE.BufferAttribute(ic, 3)); inner.setAttribute('aGlow', new THREE.BufferAttribute(ig, 1))
  inner.deleteAttribute('uv'); g.deleteAttribute('uv')
  const shell = mergeGeometries([g, inner], false)!
  g.dispose(); inner.dispose()
  // rims: steel discs with a raised lip, the tyre gone
  const rims: THREE.BufferGeometry[] = []
  for (const [x, z] of [[CAR.wheelBase / 2, 1], [CAR.wheelBase / 2, -1], [-CAR.wheelBase / 2, 1], [-CAR.wheelBase / 2, -1]]) {
    if (kind === 'parked') { // a tyre: a fat disc, a little sidewall bulge
      const tyre = new THREE.CylinderGeometry(CAR.wheelR, CAR.wheelR, 0.21, 16, 1).rotateX(Math.PI / 2)
      const wall = new THREE.TorusGeometry(CAR.wheelR * 0.86, 0.06, 5, 16)
      for (const q of [tyre, wall]) { q.translate(x, CAR.wheelR, z * (W / 2 - 0.12)); rims.push(q.toNonIndexed()); q.dispose() }
      continue
    }
    const rim = new THREE.CylinderGeometry(CAR.wheelR * 0.72, CAR.wheelR * 0.72, 0.2, 14, 1).rotateX(Math.PI / 2)
    const lip = new THREE.TorusGeometry(CAR.wheelR * 0.72, 0.035, 5, 14)
    for (const q of [rim, lip]) { q.translate(x, CAR.wheelR * 0.72, z * (W / 2 - 0.12)); rims.push(q.toNonIndexed()); q.dispose() }
  }
  const rg = mergeGeometries(rims.map((q) => { q.deleteAttribute('uv'); return q }), false)!
  for (const q of rims) q.dispose()
  return { shell, rims: rg }
}

/** Scorched steel: triplanar rust (no UVs needed), the vertex colour for soot, a glow where it still burns. */
/** `parked`: paint (the instance colour) gone dull, rust coming through low down and in patches, no fire. */
export function carMaterials(t: Tracker, kind: 'burnt' | 'parked' = 'burnt'): { shell: THREE.MeshStandardMaterial; rims: THREE.MeshStandardMaterial } {
  const parked = kind === 'parked'
  const L = new THREE.TextureLoader()
  const tex = t.track(L.load('./textures/ph_rust_col.jpg')); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  const shell = t.track(parked
    ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.25 })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0.35, color: 0x7a6c60, emissive: 0xff5a14, emissiveIntensity: CAR.glow }))
  shell.onBeforeCompile = (sh) => {
    sh.uniforms.tRust = { value: tex }
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;\nvarying vec3 vRustP;\nvarying vec3 vRustN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;\nvRustP = transformed;\nvRustN = normal;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tRust;\nvarying float vGlow;\nvarying vec3 vRustP;\nvarying vec3 vRustN;')
      .replace('#include <map_fragment>', `
        vec3 rw = abs(normalize(vRustN)); rw /= rw.x + rw.y + rw.z;
        vec3 rust = texture2D(tRust, vRustP.zy * 0.6).rgb * rw.x + texture2D(tRust, vRustP.xz * 0.6).rgb * rw.y + texture2D(tRust, vRustP.xy * 0.6).rgb * rw.z;
        ${parked ? '' : 'diffuseColor.rgb *= rust * 1.05;'}`)
      .replace('#include <color_fragment>', parked ? `#include <color_fragment>
        // the paint (instance colour) dulled; rust low down and in patches; the glass dark
        float rk = smoothstep(0.5, 0.75, dot(rust, vec3(0.9)) + (0.75 - vRustP.y) * 0.35) * (1.0 - vGlow);
        diffuseColor.rgb = mix(diffuseColor.rgb, rust * 0.8, rk * 0.75);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), vGlow);` : '#include <color_fragment>')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vGlow * (0.75 + 0.25 * sin(vRustP.x * 7.0 + vRustP.y * 5.0));')
  }
  shell.customProgramCacheKey = () => `car-wreck-${kind}`
  const rims = t.track(new THREE.MeshStandardMaterial(parked ? { color: 0x1c1c1c, roughness: 0.95 } : { color: 0x2a2622, roughness: 0.7, metalness: 0.6 }))
  return { shell, rims }
}
