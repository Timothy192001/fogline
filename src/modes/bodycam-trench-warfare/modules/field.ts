// No-man's-land and the enemy line (../field.ts): shell-torn mud running
// from our wire to theirs, holes half full of black water, shattered stumps
// and broken pickets, kit and the dead of earlier nights left where they fell;
// their fire trench, revetted and sandbagged, its wire cut in lanes by our
// guns; and our scaling ladders against the parapet. Signal rockets go up from
// the script's 'flare' cues: a hiss, a pop, and a coloured star hanging under
// its parachute in the overcast (theirs red, calling down their guns; ours
// green-white, lifting our barrage onto their line), trailing grey smoke.
// By day they signal; they do not light the field, and never dim it.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { bakeCorpses } from '../../../engine/corpses.ts'
import { CRATERS, ENEMY, ENEMY_MOUTH, FIELD, LADDERS, WIRE, fieldCells, fieldHeight, inGap, seeded } from '../field.ts'
import { STEPS, TRENCH } from '../layout.ts'
import { SOUND_EVENT, type SoundRequest } from '../mission.ts'
import { createTrenchMaterials } from '../trenchMaterials.ts'
import type { TrenchAPI, TrenchContext } from '../registry.ts'
import { sandbagGeometry } from './trench.ts'

export const FLARE = {
  /** Seconds climbing, burning, and the light's peak (candela): in daylight
   * only a coloured glow on the ground beneath it. */
  climb: 1.7,
  burn: 9.5,
  peak: 140,
  /** Burst height (m) and fall under the parachute (m/s). */
  apex: 46,
  sink: 1.25,
  /** Star colours: theirs, ours. */
  theirs: 0xff5a3c,
  ours: 0xe2ffd8,
} as const

const sound = (detail: SoundRequest) => window.dispatchEvent(new CustomEvent(SOUND_EVENT, { detail }))

/** Light of a signal rocket's star `t` seconds after it burst: flares up, burns, gutters (0..1). */
export function flareLight(t: number): number {
  if (t < 0 || t > FLARE.burn) return 0
  const up = Math.min(1, t / 0.25)
  const out = Math.min(1, (FLARE.burn - t) / 2.2)
  const flicker = 0.9 + 0.06 * Math.sin(t * 23) + 0.04 * Math.sin(t * 57 + 1.3)
  return up * out * out * flicker
}

function glowTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')!
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, 'rgba(255,255,255,1)')
  r.addColorStop(0.12, 'rgba(255,250,235,0.85)')
  r.addColorStop(0.4, 'rgba(220,230,220,0.18)')
  r.addColorStop(1, 'rgba(200,210,200,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 64, 64)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

interface Flare { light: THREE.SpotLight; glow: THREE.Sprite; trail: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; t: number; sway: number }

function buildField(ctx: TrenchContext) {
  const { scene, settings, state } = ctx
  const lite = settings.quality === 'low'
  const rich = settings.quality === 'high'
  const M = createTrenchMaterials(settings.quality)
  const root = new THREE.Group()
  root.name = 'No-man\'s-land'
  const geometries: THREE.BufferGeometry[] = []
  const owned: THREE.Material[] = []
  const rand = seeded(1915)
  const keep = <T extends THREE.BufferGeometry>(g: T) => { geometries.push(g); return g }
  function add(g: THREE.BufferGeometry, m: THREE.Material, cast = false, name = '') {
    const mesh = new THREE.Mesh(keep(g), m)
    mesh.receiveShadow = true
    mesh.castShadow = cast
    mesh.name = name
    root.add(mesh)
    return mesh
  }
  const merged = (list: THREE.BufferGeometry[]) => {
    const g = mergeGeometries(list.map(x => x.index ? x.toNonIndexed() : x), false)!
    list.forEach(x => x.dispose())
    return g
  }
  const instanced = (g: THREE.BufferGeometry, m: THREE.Material, list: THREE.Matrix4[], name: string, cast = true) => {
    const mesh = new THREE.InstancedMesh(keep(g), m, Math.max(1, list.length))
    list.forEach((x, i) => mesh.setMatrixAt(i, x))
    mesh.count = list.length
    mesh.castShadow = cast
    mesh.receiveShadow = true
    mesh.name = name
    root.add(mesh)
    return mesh
  }
  const o = new THREE.Object3D()
  const place = (x: number, y: number, z: number, rx: number, ry: number, rz: number, s: number | [number, number, number] = 1) => {
    o.position.set(x, y, z)
    o.rotation.set(rx, ry, rz)
    if (typeof s === 'number') o.scale.setScalar(s); else o.scale.set(...s)
    o.updateMatrix()
    return o.matrix.clone()
  }

  // ---- the ground: one wet sheet, torn into holes, darker and wetter in their bottoms
  {
    // A close grid where the firing line fights (the crater lanes and their
    // forward line, as fine as the trench module laid them before), coarser
    // out beyond. Cells share their edge vertices, so the sheet has no cracks,
    // and the normals come from the height function itself, so no seams.
    const fine = lite ? 0.35 : 0.24, coarse = lite ? 0.9 : 0.5
    const near = { x0: -28, z0: -27, z1: 7 }
    const cuts = (a: number, b: number, at: number[]) => [a, ...at.filter(v => v > a && v < b), b]
    const normal = new THREE.Vector3()
    const list = fieldCells().flatMap(cell => {
      const xs = cuts(cell.x0, cell.x1, [near.x0]), zs = cuts(cell.z0, cell.z1, [near.z0, near.z1])
      const out: THREE.BufferGeometry[] = []
      for (let i = 1; i < xs.length; i++) for (let j = 1; j < zs.length; j++) {
        const r = { x0: xs[i - 1], x1: xs[i], z0: zs[j - 1], z1: zs[j] }
        const closeX = r.x0 >= near.x0, closeZ = r.z0 >= near.z0 && r.z1 <= near.z1
        const far = r.x1 <= ENEMY_MOUTH.x0
        const w = r.x1 - r.x0, d = r.z1 - r.z0
        const sx = closeX ? fine : far ? coarse * 2.4 : coarse, sz = closeZ && !far ? fine : far ? coarse * 2.4 : coarse
        const g = new THREE.PlaneGeometry(w, d, Math.ceil(w / sx), Math.ceil(d / sz)).rotateX(-Math.PI / 2)
        const p = g.getAttribute('position'), uv = g.getAttribute('uv')
        const normals = new Float32Array(p.count * 3), colors = new Float32Array(p.count * 3)
        for (let k = 0; k < p.count; k++) {
          const x = p.getX(k) + (r.x0 + r.x1) / 2, z = p.getZ(k) + (r.z0 + r.z1) / 2
          const y = fieldHeight(x, z)
          p.setXYZ(k, x, y, z)
          uv.setXY(k, x / 1.6, z / 1.6)
          const e = 0.08
          normal.set(fieldHeight(x - e, z) - fieldHeight(x + e, z), 2 * e, fieldHeight(x, z - e) - fieldHeight(x, z + e)).normalize()
          normals.set([normal.x, normal.y, normal.z], k * 3)
          // Low ground is wet and darker; thrown-up lips paler, churned earth.
          // At our own parapet it matches the trench module's ground exactly.
          const low = Math.max(0, Math.min(1, (TRENCH.ground - y - 0.1) / 0.7))
          const lip = Math.max(0, Math.min(1, (y - TRENCH.ground - 0.08) / 0.25))
          const away = Math.min(1, (FIELD.seam - x) / 3)
          const c = 1 + away * ((0.96 - 0.3 * low + 0.08 * lip) * (0.95 + 0.06 * Math.sin(x * 3.1 + z * 2.3)) - 1)
          colors.set([c, c * 0.985, c * 0.965], k * 3)
        }
        g.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
        g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
        out.push(g)
      }
      return out
    })
    const ground = M.mud.clone()
    ground.vertexColors = true
    owned.push(ground)
    const sheet = mergeGeometries(list, false)!
    list.forEach(g => g.dispose())
    add(sheet, ground, false, 'Field mud')
  }

  // ---- water lying in the old holes
  for (const c of CRATERS) {
    if (!c.water) continue
    const bottom = fieldHeight(c.x, c.z)
    const r = c.r * 0.62
    const g = new THREE.CircleGeometry(r, lite ? 14 : 24).rotateX(-Math.PI / 2)
    g.scale(1, 1, 0.8 + rand() * 0.3).rotateY(rand() * Math.PI)
    g.translate(c.x, bottom + c.depth * 0.32, c.z)
    add(g, M.puddle, false, 'Shell hole water').renderOrder = 1
  }

  // ---- their trench: two battered walls, revetted low down, fire step, boards, bags
  {
    const span = TRENCH.ground - TRENCH.mud
    const faces: { x: number; out: number }[] = [{ x: ENEMY.x1, out: 1 }, { x: ENEMY.x0, out: -1 }]
    const revet: THREE.BufferGeometry[] = [], earth: THREE.BufferGeometry[] = []
    // The whole length of the field, so no gap in the ground shows past its ends.
    const z0 = ENEMY.z0, z1 = ENEMY.z1
    for (const f of faces) {
      for (const [y0, y1, list, lumps] of [[TRENCH.mud, 1.35, revet, 0], [1.33, TRENCH.ground, earth, 0.04]] as const) {
        const along = Math.ceil((z1 - z0) / 0.45), rows = 4
        const g = new THREE.PlaneGeometry(1, 1, along, rows)
        const p = g.getAttribute('position'), uv = g.getAttribute('uv')
        for (let i = 0; i < p.count; i++) {
          const t = p.getX(i) + 0.5, v = p.getY(i) + 0.5
          const y = y0 + (y1 - y0) * v, z = z0 + (z1 - z0) * t
          const k = (y - TRENCH.mud) / span
          const bulge = lumps * Math.sin(z * 3.7 + y * 5) * Math.sin(z * 1.3 + f.x)
          p.setXYZ(i, f.x + f.out * (TRENCH.batter * k - bulge), y, z)
          uv.setXY(i, z / 1.6, y / 1.6)
        }
        // The plane faces west as laid; the west wall is turned to face east, into the trench.
        const idx = g.getIndex()!
        if (f.out < 0) {
          for (let i = 0; i < idx.count; i += 3) { const a = idx.getX(i); idx.setX(i, idx.getX(i + 1)); idx.setX(i + 1, a) }
        }
        g.computeVertexNormals()
        list.push(g)
      }
    }
    add(merged(revet), M.planks, true, 'Enemy revetment')
    add(merged(earth), M.bank, false, 'Enemy trench earth')
    // Mud in the bottom and their duckboards over it.
    const floor = new THREE.PlaneGeometry(ENEMY.x1 - ENEMY.x0 + 0.3, z1 - z0, 6, Math.ceil((z1 - z0) / 0.3)).rotateX(-Math.PI / 2)
    const fp = floor.getAttribute('position'), fuv = floor.getAttribute('uv')
    for (let i = 0; i < fp.count; i++) {
      const x = fp.getX(i) + (ENEMY.x0 + ENEMY.x1) / 2, z = fp.getZ(i) + (z0 + z1) / 2
      fp.setXYZ(i, x, TRENCH.mud + 0.025 * Math.sin(x * 4 + z * 1.7), z)
      fuv.setXY(i, x / 1.6, z / 1.6)
    }
    floor.computeVertexNormals()
    add(floor, M.wetMud, false, 'Enemy trench mud')
    const slats: THREE.Matrix4[] = []
    for (let z = z0 + 0.1; z < z1; z += 0.12) {
      if (rand() < 0.04) continue
      slats.push(place(-50.05, TRENCH.floor - 0.014 - (rand() < 0.07 ? 0.03 : 0), z, (rand() - 0.5) * 0.04, (rand() - 0.5) * 0.05, (rand() - 0.5) * 0.05, [0.62, 1, 1]))
    }
    instanced(new THREE.BoxGeometry(1, 0.028, 0.085), M.duckboard, slats, 'Enemy duckboards', false)
    // Fire step along their front wall.
    const s = ENEMY.step
    add(new THREE.BoxGeometry(s.x1 - s.x0, s.height - TRENCH.mud, z1 - z0).translate((s.x0 + s.x1) / 2 + 0.02, (s.height + TRENCH.mud) / 2, (z0 + z1) / 2), M.bank, false, 'Enemy fire step')
    add(new THREE.PlaneGeometry(z1 - z0, 0.05).rotateX(-Math.PI / 2).rotateY(Math.PI / 2).translate((s.x0 + s.x1) / 2 + 0.02, s.height + 0.002, (z0 + z1) / 2), M.duckboard, false, 'Enemy fire step board')
    // Posts holding the revetment back.
    const posts: THREE.Matrix4[] = []
    for (const f of faces) for (let z = z0 + 0.6; z < z1; z += 1.3 + rand() * 0.3) {
      posts.push(place(f.x - f.out * 0.05 + f.out * 0.06, 0.82, z, 0, rand() * 3, f.out * -0.07, [0.9 + rand() * 0.2, 1, 1]))
    }
    instanced(new THREE.CylinderGeometry(0.055, 0.065, 1.84, 7), M.post, posts, 'Enemy revetment posts')
    // Sandbags: a high parapet toward us, a lower parados behind.
    const bags: THREE.Matrix4[] = []
    for (const [x, courses, dir] of [[ENEMY_MOUTH.x1, 3, 1], [ENEMY_MOUTH.x0, 2, -1]] as const) {
      for (let c = 0; c < courses; c++) {
        for (let z = z0 + (c % 2) * 0.22; z < z1; z += 0.44) {
          if (rand() < 0.03 && c === courses - 1) continue // a bag blown away
          bags.push(place(x + dir * (0.18 + c * 0.05) + (rand() - 0.5) * 0.03, TRENCH.ground + 0.065 + c * 0.122,
            z + (rand() - 0.5) * 0.03, (rand() - 0.5) * 0.06, Math.PI / 2 + (rand() - 0.5) * 0.14, (rand() - 0.5) * 0.08, 0.94 + rand() * 0.12))
        }
      }
    }
    instanced(sandbagGeometry(lite), M.sack, bags, 'Enemy sandbags')
    // A dugout mouth in their back wall, black inside.
    const door = new THREE.Group()
    const frame = merged([
      new THREE.BoxGeometry(0.12, 1.7, 0.12).translate(0, 0.75, -0.5), new THREE.BoxGeometry(0.12, 1.7, 0.12).translate(0, 0.75, 0.5),
      new THREE.BoxGeometry(0.16, 0.14, 1.25).translate(0, 1.64, 0),
    ])
    door.add(new THREE.Mesh(keep(frame), M.post), new THREE.Mesh(keep(new THREE.PlaneGeometry(0.9, 1.55).rotateY(Math.PI / 2).translate(-0.03, 0.75, 0)), M.void))
    door.position.set(ENEMY.x0 + 0.08, 0, 1.8)
    root.add(door)
    // Their ammunition boxes on the step, and the gun's position.
    for (const z of [-11.8, -3.6, 7.3]) add(new THREE.BoxGeometry(0.42, 0.22, 0.3).rotateY(rand()).translate(-49.3, ENEMY.step.height + 0.11, z), M.crate, true, 'Ammunition box')
  }

  // ---- wire: their two belts on pickets, cut in lanes; loose coils and our own lanes' ends
  {
    const pickets: THREE.Matrix4[] = []
    const wire: number[] = []
    const strand = (pts: [number, number, number][]) => { for (let i = 1; i < pts.length; i++) wire.push(...pts[i - 1], ...pts[i]) }
    for (const belt of WIRE) {
      if (belt.ours) continue
      for (let z = belt.z1; z > belt.z0; z -= 2.4) {
        const pz = z + (rand() - 0.5) * 0.6
        if (inGap(belt, pz, -0.3)) continue
        const px = belt.x + (rand() - 0.5) * 0.5, h = 0.85 + rand() * 0.45
        // Some pickets knocked crooked by the shelling.
        const lean = inGap(belt, pz, -2) ? 0.6 : 0.15
        pickets.push(place(px, fieldHeight(px, pz) + h / 2 - 0.08, pz, (rand() - 0.5) * lean, 0, (rand() - 0.5) * lean, [1, h, 1]))
      }
      for (const level of [0.3, 0.62, 0.95]) {
        let run: [number, number, number][] = []
        for (let z = belt.z1; z > belt.z0; z -= 0.3) {
          if (inGap(belt, z, -0.15)) { strand(run); run = []; continue }
          const sag = 0.09 * Math.sin(((((z % 2.4) + 2.4) % 2.4) / 2.4) * Math.PI)
          run.push([belt.x + 0.1 * Math.sin(z * 2.1 + level * 5), fieldHeight(belt.x, z) + level - sag + (rand() - 0.5) * 0.05, z])
        }
        strand(run)
      }
      // Concertina coils lying along the front of the belt.
      let coil: [number, number, number][] = []
      for (let z = belt.z1; z > belt.z0; z -= lite ? 0.09 : 0.06) {
        if (inGap(belt, z, -0.4)) { strand(coil); coil = []; continue }
        const a = z * 9.5, r = 0.36
        coil.push([belt.x + 0.7 + Math.cos(a) * r * 0.5, fieldHeight(belt.x + 0.7, z) + r + Math.sin(a) * r, z])
      }
      strand(coil)
    }
    instanced(new THREE.CylinderGeometry(0.022, 0.028, 1, 5), M.post, pickets, 'Wire pickets')
    const wg = keep(new THREE.BufferGeometry())
    wg.setAttribute('position', new THREE.Float32BufferAttribute(wire, 3))
    const lines = new THREE.LineSegments(wg, M.wire)
    lines.name = 'Enemy wire'
    root.add(lines)
  }

  // ---- our scaling ladders up the front wall, from the fire steps
  {
    const parts: THREE.BufferGeometry[] = []
    for (const z of LADDERS) {
      if (!STEPS.some(s => z > s.z0 && z < s.z1)) continue
      const foot = new THREE.Vector3(-0.78, TRENCH.stepHeight, z), top = new THREE.Vector3(-1.18, TRENCH.ground + 0.75, z)
      const dir = top.clone().sub(foot), len = dir.length()
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
      const m = new THREE.Matrix4().compose(foot.clone().add(top).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))
      for (const side of [-0.22, 0.22]) parts.push(new THREE.BoxGeometry(0.05, len, 0.07).translate(0, 0, side).applyMatrix4(m))
      for (let k = 0.15; k < len - 0.1; k += 0.3) parts.push(new THREE.CylinderGeometry(0.018, 0.018, 0.44, 6).rotateX(Math.PI / 2).translate(0, k - len / 2, 0).applyMatrix4(m))
    }
    add(merged(parts), M.post, true, 'Scaling ladders')
  }

  // ---- what the shelling left: stumps, broken stakes, planks, bags, helmets, rifles
  {
    const stumps: THREE.BufferGeometry[] = []
    for (let i = 0; i < (lite ? 6 : 11); i++) {
      const x = -10 - rand() * 34, z = -36 + rand() * 54
      const h = 1.2 + rand() * 3.2, r = 0.12 + rand() * 0.16
      const g = new THREE.CylinderGeometry(r * 0.7, r, h, 9, 4, false)
      const p = g.getAttribute('position')
      for (let k = 0; k < p.count; k++) {
        // A shattered top: splinters at different heights, a lean, the bark lumpy.
        if (p.getY(k) > h / 2 - 0.01) p.setY(k, h / 2 - rand() * 0.6 * h * 0.3)
        p.setX(k, p.getX(k) * (0.9 + rand() * 0.2))
      }
      g.computeVertexNormals()
      g.rotateZ((rand() - 0.5) * 0.35).rotateX((rand() - 0.5) * 0.25).translate(x, fieldHeight(x, z) + h / 2 - 0.15, z)
      stumps.push(g)
      // A torn-off limb lying beside it.
      if (rand() < 0.6) {
        const l = 0.9 + rand() * 1.6
        stumps.push(new THREE.CylinderGeometry(0.04, 0.07, l, 6).rotateZ(Math.PI / 2 + (rand() - 0.5) * 0.3).rotateY(rand() * 6)
          .translate(x + (rand() - 0.5) * 2, fieldHeight(x, z) + 0.05, z + (rand() - 0.5) * 2))
      }
    }
    add(merged(stumps), M.post, true, 'Shattered trees')

    const stakes: THREE.Matrix4[] = [], planks: THREE.Matrix4[] = [], bags: THREE.Matrix4[] = []
    for (let i = 0; i < (lite ? 40 : 90); i++) {
      const x = -7.5 - rand() * 33, z = -38 + rand() * 58
      const y = fieldHeight(x, z), kind = rand()
      if (kind < 0.45) stakes.push(place(x, y + 0.2, z, (rand() - 0.5) * 0.9, rand() * 6, (rand() - 0.5) * 0.9, [1, 0.4 + rand() * 0.8, 1]))
      else if (kind < 0.8) planks.push(place(x, y + 0.03, z, (rand() - 0.5) * 0.25, rand() * 6, (rand() - 0.5) * 0.2, [0.5 + rand() * 1.4, 1, 1]))
      else for (let k = 0; k < 1 + Math.floor(rand() * 3); k++) {
        bags.push(place(x + (rand() - 0.5) * 0.6, y + 0.06 + k * 0.08, z + (rand() - 0.5) * 0.6, (rand() - 0.5) * 0.4, rand() * 6, (rand() - 0.5) * 0.4, 0.9 + rand() * 0.2))
      }
    }
    instanced(new THREE.CylinderGeometry(0.03, 0.04, 1, 5), M.post, stakes, 'Broken stakes')
    instanced(new THREE.BoxGeometry(1, 0.03, 0.16), M.duckboard, planks, 'Broken planks')
    instanced(sandbagGeometry(true), M.sack, bags, 'Fallen sandbags')

    // Helmets and rifles dropped by the dead of other nights.
    const helmet = new THREE.LatheGeometry([[0, 0.12], [0.07, 0.115], [0.12, 0.08], [0.15, 0.03], [0.19, 0.0], [0.2, -0.008], [0.0, -0.008]].map(([a, b]) => new THREE.Vector2(a, b)), 14)
    const steel = new THREE.MeshStandardMaterial({ color: 0x3a3c33, roughness: 0.55, metalness: 0.55 })
    const wood = new THREE.MeshStandardMaterial({ color: 0x3b2a1c, roughness: 0.75 })
    owned.push(steel, wood)
    const helmets: THREE.Matrix4[] = [], rifles: THREE.Matrix4[] = []
    for (let i = 0; i < (lite ? 6 : 14); i++) {
      const x = -6 - rand() * 36, z = -34 + rand() * 50
      helmets.push(place(x, fieldHeight(x, z) + 0.02, z, (rand() - 0.5) * 2.6, rand() * 6, (rand() - 0.5) * 1.2))
    }
    for (let i = 0; i < (lite ? 4 : 9); i++) {
      const x = -7 - rand() * 35, z = -34 + rand() * 50
      // Bayonet down in the mud, butt to the sky: a grave marker.
      const upright = rand() < 0.35
      rifles.push(upright ? place(x, fieldHeight(x, z) + 0.42, z, (rand() - 0.5) * 0.3, rand() * 6, (rand() - 0.5) * 0.3)
        : place(x, fieldHeight(x, z) + 0.03, z, Math.PI / 2, rand() * 6, 0))
    }
    instanced(helmet, steel, helmets, 'Dropped helmets')
    const rifle = merged([
      new THREE.BoxGeometry(0.045, 0.68, 0.06).translate(0, 0.18, 0),
      new THREE.BoxGeometry(0.05, 0.3, 0.11).translate(0, 0.62, 0.02),
    ])
    instanced(rifle, wood, rifles, 'Dropped rifles')
    const barrels = rifles.map(m => m.clone().multiply(new THREE.Matrix4().makeTranslation(0, -0.32, 0.01)))
    instanced(new THREE.CylinderGeometry(0.009, 0.011, 0.75, 6), steel, barrels, 'Dropped rifle barrels')
  }

  // ---- the dead of earlier nights, baked from the trench game's soldiers (arrive late)
  let gone = false
  const dead: THREE.Mesh[] = []
  const bodies = lite ? 4 : rich ? 12 : 8
  void bakeCorpses({ models: ['soldier_2', 'soldier_4', 'soldier_6', 'rb_soldier_3'], perModel: Math.ceil(bodies / 4) }).then(list => {
    if (gone) { for (const c of list) for (const p of c.parts) p.geo.dispose(); return }
    const r = seeded(1917)
    list.slice(0, bodies).forEach((c, i) => {
      // Mostly near the wire, where the gun caught them, and in the holes.
      const nearWire = i % 3 !== 2
      const belt = WIRE[(i * 7) % WIRE.length]
      const x = nearWire ? belt.x + (belt.ours ? -1 : 1) * (0.8 + r() * 2.5) : -12 - r() * 26
      const z = -30 + r() * 46
      for (const p of c.parts) {
        const mesh = new THREE.Mesh(p.geo, p.mat)
        mesh.position.set(x, fieldHeight(x, z) - 0.04, z)
        mesh.rotation.y = r() * Math.PI * 2
        mesh.castShadow = !lite
        mesh.receiveShadow = true
        mesh.name = 'Fallen soldier'
        root.add(mesh)
        dead.push(mesh)
      }
    })
  }).catch(error => console.warn('Bodycam Trench Warfare: the field\'s dead did not load', error))

  // ---- signal rockets: two pooled stars, each with a faint coloured light
  // (always in the scene: a change in the number of lights would recompile
  // every material). No shadows and no change to the haze: by day a rocket is
  // a signal, not a lamp.
  const glowMap = glowTexture()
  const trailMat = new THREE.MeshBasicMaterial({ color: 0x9a9c97, transparent: true, opacity: 0, depthWrite: false, fog: true })
  owned.push(trailMat)
  const trailGeo = keep(new THREE.CylinderGeometry(0.25, 0.5, 1, 8, 1, true).translate(0, -0.5, 0))
  const flares: Flare[] = [0, 1].map(i => {
    const light = new THREE.SpotLight(FLARE.theirs, 0, 120, 1.05, 0.65, 1.15)
    light.name = `Signal rocket ${i}`
    light.castShadow = false
    // Plain blending: a saturated star reads against bright cloud, where an additive one washes out.
    const mat = new THREE.SpriteMaterial({ map: glowMap, color: FLARE.theirs, depthWrite: false, fog: false, transparent: true, toneMapped: false })
    owned.push(mat)
    const glow = new THREE.Sprite(mat)
    glow.scale.setScalar(2)
    glow.visible = false
    const trail = new THREE.Mesh(trailGeo, trailMat)
    trail.visible = false
    scene.add(light, light.target, glow, trail)
    state.lights.push(light)
    return { light, glow, trail, from: new THREE.Vector3(), to: new THREE.Vector3(), t: Infinity, sway: i * 2 }
  })
  let nextFlare = 0

  scene.add(root)

  return {
    update(dt: number) {
      for (const cue of state.mission.cues) {
        if (cue.kind !== 'flare') continue
        const f = flares[nextFlare++ % flares.length]
        f.from.set(cue.x, 1.8, cue.z)
        // Fired up and out over no-man's-land, toward the middle of it.
        f.to.set(-22 + (rand() - 0.5) * 14, FLARE.apex + rand() * 10, cue.z + (rand() - 0.5) * 8)
        f.t = -FLARE.climb
        f.sway = rand() * 6
        const colour = cue.ours ? FLARE.ours : FLARE.theirs
        f.light.color.setHex(colour)
        ;(f.glow.material as THREE.SpriteMaterial).color.setHex(colour)
        sound({ name: 'whoosh', at: [cue.x, 2, cue.z], volume: cue.ours ? 0.7 : 0.4, rate: 1.5, ref: 12, ambience: true })
        sound({ name: 'ping', at: [f.to.x, f.to.y, f.to.z], volume: 0.25, rate: 0.5, ref: 40, ambience: true, delay: FLARE.climb })
      }
      let smoke = 0
      for (const f of flares) {
        if (!Number.isFinite(f.t)) continue
        f.t += dt
        const { light, glow, trail } = f
        if (f.t < 0) {
          // Climbing on a thin arc of sparks.
          const k = 1 + f.t / FLARE.climb
          glow.position.lerpVectors(f.from, f.to, k).y = f.from.y + (f.to.y - f.from.y) * (1 - (1 - k) ** 2)
          glow.visible = true
          glow.scale.setScalar(0.7)
          light.intensity = 0
          trail.visible = false
          continue
        }
        if (f.t > FLARE.burn) {
          f.t = Infinity
          glow.visible = trail.visible = false
          light.intensity = 0
          continue
        }
        const k = flareLight(f.t)
        const y = f.to.y - FLARE.sink * f.t
        glow.position.set(f.to.x + Math.sin(f.t * 0.9 + f.sway) * 1.6, y, f.to.z + Math.cos(f.t * 0.7 + f.sway) * 1.1)
        glow.scale.setScalar(1.6 + 2.2 * k)
        glow.visible = k > 0.01
        light.position.copy(glow.position)
        light.target.position.set(glow.position.x + 2, 0, glow.position.z)
        light.target.updateMatrixWorld()
        light.intensity = FLARE.peak * k
        // The smoke it leaves hanging above it.
        trail.visible = true
        trail.position.copy(glow.position)
        trail.position.y += 0.3
        trail.scale.set(1 + f.t * 0.12, Math.min(12, 2 + f.t * 1.6), 1 + f.t * 0.12)
        smoke = Math.max(smoke, 0.3 * Math.min(1, f.t) * Math.min(1, (FLARE.burn + 3 - f.t) / 4))
      }
      trailMat.opacity = smoke
    },
    dispose() {
      gone = true
      scene.remove(root)
      for (const f of flares) {
        scene.remove(f.light, f.light.target, f.glow, f.trail)
        const i = state.lights.indexOf(f.light)
        if (i >= 0) state.lights.splice(i, 1)
        f.light.dispose()
      }
      root.traverse(n => { if ((n as THREE.InstancedMesh).isInstancedMesh) (n as THREE.InstancedMesh).dispose() })
      for (const m of dead) m.geometry.dispose()
      for (const g of geometries) g.dispose()
      for (const m of owned) m.dispose()
      glowMap.dispose()
      M.dispose()
    },
  }
}

export function registerTrenchModule(api: TrenchAPI) {
  let world: ReturnType<typeof buildField> | undefined
  api.register({
    order: -140, // after the trench and the script (this frame's rockets)
    onInit(ctx) { world = buildField(ctx) },
    onUpdate(dt) { world?.update(dt) },
    dispose() {
      world?.dispose()
      world = undefined
    },
  })
}
