// Genre C2: Ridgeway's placeholder blockout in three.js. One merged, vertex-coloured mesh per block (9 draw calls,
// plus their shadows), and collision boxes for walls, fences and closed buildings. Replaced block by block when
// the CC0 city kits are packed (tools/incoming/, rule R10). Data: ridgeway.ts.
import * as THREE from 'three'
import { makeWet } from './wet.ts'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Box } from '../../engine/collide.ts'
import type { Tracker } from '../../genre/track.ts'
import { BLOCKS, blockParts, type Part } from './ridgeway.ts'

function partGeometry(p: Part): THREE.BufferGeometry {
  const w = p.x1 - p.x0, d = p.z1 - p.z0
  const roof = p.kind === 'roof', h = roof ? 0.25 : p.h
  const g = new THREE.BoxGeometry(w, h, d)
  g.translate((p.x0 + p.x1) / 2, roof ? p.h - h / 2 : h / 2, (p.z0 + p.z1) / 2)
  const c = new THREE.Color(p.color)
  const n = g.attributes.position.count, cols = new Float32Array(n * 3)
  const pos = g.attributes.position
  for (let i = 0; i < n; i++) {
    // a little darker toward the ground, so the blocks read at night
    const k = p.kind === 'pad' ? 1 : 0.75 + 0.25 * Math.min(1, pos.getY(i) / 4)
    cols[i * 3] = c.r * k; cols[i * 3 + 1] = c.g * k; cols[i * 3 + 2] = c.b * k
  }
  g.setAttribute('color', new THREE.BufferAttribute(cols, 3))
  // look-like-the-video: which surface (0 plaster, 1 concrete), whether it has windows, and its height (windows stop under the top)
  const win = (p.kind === 'solid' && p.h >= 5) || (p.kind === 'wall' && p.h >= 3) ? 1 : 0
  const surf = p.kind === 'wall' || p.kind === 'solid' ? 0 : 1
  g.setAttribute('aFacade', new THREE.BufferAttribute(new Float32Array(n * 3).map((_v, i) => [surf, win, p.h][i % 3]), 3))
  return g
}

/** Tim: the town's walls. Texture scale (repeats per metre), how strongly the photo shows through the block's colour,
 *  window grid (bay width, floor height, the window's share of each), how many windows are boarded up. */
export const FACADE = { scale: 0.22, detail: 0.42, bay: 2.8, floor: 3.0, winW: [0.24, 0.76] as [number, number], winH: [0.34, 0.8] as [number, number], boarded: 0.3 }

/** Plaster and concrete (Poly Haven, CC0) projected from the side the face looks to (boxes: no UVs needed), a grid
 *  of windows on the house fronts: dark glass that catches the light, some boarded up. */
function facade(t: Tracker, m: THREE.MeshStandardMaterial): void {
  const L = new THREE.TextureLoader()
  const tex = (f: string): THREE.Texture => { const x = t.track(L.load(`./textures/${f}`)); x.wrapS = x.wrapT = THREE.RepeatWrapping; x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 4; return x }
  const plaster = tex('ph_plaster_col.jpg'), conc = tex('ph_conc_col.jpg'), planks = tex('ph_planks_col.jpg')
  const F = FACADE
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { tPlaster: { value: plaster }, tConc: { value: conc }, tPlanks: { value: planks } })
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aFacade;\nvarying vec3 vFacade, vFP, vFN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFacade = aFacade; vFP = transformed; vFN = normal;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D tPlaster, tConc, tPlanks;
      varying vec3 vFacade, vFP, vFN;
      float fcH(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      float fcWin = 0.0;`)
      .replace('#include <map_fragment>', `
        vec3 an = abs(vFN);
        vec2 fuv = an.y > 0.5 ? vFP.xz : an.x > an.z ? vFP.zy : vFP.xy;
        vec3 photo = mix(texture2D(tPlaster, fuv * ${F.scale.toFixed(3)}).rgb, texture2D(tConc, fuv * ${(F.scale * 0.8).toFixed(3)}).rgb, vFacade.x);
        float pl = dot(photo, vec3(0.333));
        diffuseColor.rgb *= mix(vec3(1.0), photo / max(0.25, pl) * (0.55 + pl), ${F.detail.toFixed(2)});
        // windows: on the upright faces of a house, a bay every ${F.bay} m, a floor every ${F.floor} m
        if (vFacade.y > 0.5 && an.y < 0.5) {
          float along = an.x > an.z ? vFP.z : vFP.x;
          vec2 cell = vec2(along / ${F.bay.toFixed(2)}, (vFP.y - 0.4) / ${F.floor.toFixed(2)});
          vec2 f = fract(cell);
          float inW = step(${F.winW[0].toFixed(2)}, f.x) * step(f.x, ${F.winW[1].toFixed(2)}) * step(${F.winH[0].toFixed(2)}, f.y) * step(f.y, ${F.winH[1].toFixed(2)});
          inW *= step(1.0, vFP.y) * step(vFP.y, vFacade.z - 0.5);
          // a frame round each window: a little lighter
          float frame = inW * (1.0 - step(${(F.winW[0] + 0.03).toFixed(2)}, f.x) * step(f.x, ${(F.winW[1] - 0.03).toFixed(2)}) * step(${(F.winH[0] + 0.04).toFixed(2)}, f.y) * step(f.y, ${(F.winH[1] - 0.04).toFixed(2)}));
          float boarded = step(fcH(floor(cell) + floor(vFP.xz * 0.02)), ${F.boarded.toFixed(2)});
          vec3 glass = vec3(0.055, 0.065, 0.075);
          vec3 boards = texture2D(tPlanks, vec2(f.x * 2.0, f.y * 1.2 + floor(cell.x) * 0.37)).rgb * 0.55;
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(glass, boards, boarded), inW);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.25 + 0.03, frame);
          fcWin = inW * (1.0 - frame) * (1.0 - boarded);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.12, fcWin); // glass: lights glint in it')
  }
  m.customProgramCacheKey = () => 'holdfast-facade'
}

/** Build the blockout under `root`; returns the collision boxes for the Walkable. */
/** `skip`: parts drawn elsewhere (the yard fence is the wall pieces of siege.ts, drawn by swarmui.ts). */
export function buildBlockout(t: Tracker, root: THREE.Object3D, skip?: (p: Part) => boolean): Box[] {
  const mat = t.track(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }))
  facade(t, mat)
  const boxes: Box[] = []
  for (const b of BLOCKS) {
    const parts = blockParts(b).filter((p) => !skip?.(p))
    const geos = parts.map(partGeometry)
    const merged = t.track(mergeGeometries(geos)!)
    for (const g of geos) g.dispose()
    const mesh = new THREE.Mesh(merged, mat)
    mesh.name = `block-${b.id}`
    mesh.castShadow = true
    mesh.receiveShadow = true
    root.add(mesh)
    for (const p of parts) if (p.kind === 'solid' || p.kind === 'wall' || p.kind === 'fence') boxes.push({ minX: p.x0, maxX: p.x1, minZ: p.z0, maxZ: p.z1, top: p.h })
  }
  // roads: one dark strip mesh under everything (the ground plane is the pavement colour)
  const road = t.track(new THREE.MeshStandardMaterial({ color: 0x2c2c2e, roughness: 1 }))
  makeWet(road, 'town') // step 4: damp patches
  const strips: THREE.BufferGeometry[] = []
  for (const at of [-25, 25]) {
    const a = new THREE.PlaneGeometry(10, 160); a.rotateX(-Math.PI / 2); a.translate(at, 0.01, 0); strips.push(a)
    const c = new THREE.PlaneGeometry(160, 10); c.rotateX(-Math.PI / 2); c.translate(0, 0.012, at); strips.push(c)
  }
  const rg = t.track(mergeGeometries(strips)!)
  for (const g of strips) g.dispose()
  const rm = new THREE.Mesh(rg, road)
  rm.receiveShadow = true
  rm.name = 'roads'
  root.add(rm)
  return boxes
}
