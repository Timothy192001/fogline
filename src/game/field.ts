// No-man's-land detail (Sound chat file): what years of shelling leave between the lines. Fallen men sunk in
// the mud and a few hung on the wire, rifles, helmets and kit, grave crosses, shattered stumps, empty shell
// cases and a dud, a ruined farm wall with its rubble, a smashed limber wagon, duckboard tracks laid out into
// the mud (broken in places), and a burnt-out rhomboid tank nosed into a shell hole.
// Everything is merged per material (7 meshes, so 7 draw calls) and handed back to map.ts, which adds them the
// same way as its own props. Nothing here is created while playing.
import * as THREE from 'three'

/** Tuning. Positions are metres; no-man's-land is -z from the trench (front wall at z -1). */
export const FIELD = {
  /** Fallen men lying in the field / hung over the wire. */
  bodies: 16,
  onWire: 3,
  rifles: 14,
  helmets: 12,
  crosses: 9,
  stumps: 40,
  shells: 18,
  /** Keep props this far from a wire line (m), and out of the area right in front of the parapet. */
  wireClear: 1.4,
  nearZ: -3.5,
  /** Field extent for scattering (x across, z out). */
  x: [-56, 56] as [number, number],
  z: [-6, -95] as [number, number],
  tank: { x: 17, z: -41, yaw: 0.7 },
  wagon: { x: -11, z: -31, yaw: -0.4 },
  wall: { x: -33, z: -58, yaw: 0.25 },
  /** Duckboard tracks out from the trench: start x, and how far they wander. */
  tracks: [-21, 24], // the same x as the lanes cut through the wire (wire.ts WIRE.lanes)
}

export interface FieldMesh { geos: THREE.BufferGeometry[]; mat: THREE.Material; name: string; shadow: boolean; solid: boolean }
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

export function buildField(rnd: () => number, height: (x: number, z: number) => number, wireZ: number[], mats: FieldMats): { meshes: FieldMesh[]; boxes: FieldBox[] } {
  const L = {
    cloth: [] as THREE.BufferGeometry[], skin: [] as THREE.BufferGeometry[], leather: [] as THREE.BufferGeometry[],
    iron: [] as THREE.BufferGeometry[], rust: [] as THREE.BufferGeometry[], brass: [] as THREE.BufferGeometry[],
    wood: [] as THREE.BufferGeometry[], bark: [] as THREE.BufferGeometry[], stone: [] as THREE.BufferGeometry[],
  }
  const boxes: FieldBox[] = []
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
      if (!nearWire(z) && z < FIELD.nearZ) return [x, z]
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
    put(L.cloth, torso, W, T(0, 0.12, 0, 0, 0, 0, 1.3, 0.72, 1.05), tint)
    put(L.cloth, new THREE.BoxGeometry(0.4, 0.06, 0.08), W, T(0, 0.13, 0.17), 0x3a3326) // belt and pouches
    // head (face in the mud or turned up), helmet on or knocked off beside him
    const hz = -0.4, hx = (rnd() - 0.5) * 0.06
    put(L.skin, head, W, T(hx, 0.11, hz, 0, 0, 0, 1, 1.05, 1.1), SKIN)
    const tilt = -0.4 - rnd() * 0.5, roll = (rnd() - 0.5) * 0.6
    if (rnd() < 0.65) {
      put(L.iron, helmet, W, T(hx, 0.16, hz - 0.02, tilt, 0, roll), 0x3e3e33)
      put(L.iron, brim, W, T(hx, 0.14, hz - 0.02, tilt, 0, roll), 0x3e3e33)
    } else {
      const a = rnd() * 6.28, d = 0.35 + rnd() * 0.5
      put(L.iron, helmet, W, T(Math.cos(a) * d, 0.03, hz + Math.sin(a) * d, Math.PI * (rnd() < 0.5 ? 1 : 0)), 0x3e3e33)
      put(L.iron, brim, W, T(Math.cos(a) * d, 0.02, hz + Math.sin(a) * d), 0x3e3e33)
    }
    // arms: upper arm from the shoulder (flung out, under him, reaching), forearm bent at the elbow
    for (const sx of [-1, 1]) {
      const sh = T(sx * 0.22, 0.13, -0.24)
      const out = hang ? 0.15 * sx : sx * (0.6 + rnd() * 1.6) * (rnd() < 0.25 ? -0.4 : 1)
      const e = seg(L.cloth, W, sh, hang ? 1.35 : (rnd() - 0.5) * 0.3, Math.PI + out, 0.27, 0.058, tint)
      const w = seg(L.cloth, W, e, hang ? 0.2 : (rnd() - 0.5) * 0.4, sx * (rnd() * 1.4 - 0.2), 0.25, 0.05, tint)
      put(L.skin, hand, W, new THREE.Matrix4().multiplyMatrices(w, T(0, 0, 0.04, 0, 0, 0, 1, 0.6, 1.3)), SKIN)
    }
    // legs: thigh from the hip, shin bent at the knee, a boot with puttees
    for (const sx of [-1, 1]) {
      const hip = T(sx * 0.1, 0.1, 0.24)
      const k = seg(L.cloth, W, hip, hang ? -1.35 : (rnd() - 0.5) * 0.15, sx * (0.05 + rnd() * 0.45), 0.4, 0.078, tint)
      const bend = rnd() < 0.5 ? rnd() * 1.3 : 0
      const f = seg(L.cloth, W, k, hang ? 0.3 : (rnd() < 0.5 ? -bend : 0), sx * bend * 0.3, 0.38, 0.062, 0x34301f)
      put(L.leather, boot, W, new THREE.Matrix4().multiplyMatrices(f, T(0, -0.02, 0.08, 0.35, 0, 0)), 0x231c15)
    }
    // a pack still on his back, sometimes, and a rolled groundsheet
    if (rnd() < 0.5) put(L.cloth, new THREE.SphereGeometry(0.16, 8, 5).scale(1, 0.45, 0.95), W, T(0, 0.22, -0.06, 0, 0, (rnd() - 0.5) * 0.4), 0x35321f)
    if (rnd() < 0.4) put(L.cloth, capsule(0.06, 0.34).rotateY(Math.PI / 2), W, T(0, 0.27, 0.15), 0x2e2b22)
  }
  for (let i = 0; i < FIELD.bodies; i++) {
    const [x, z] = spot(-8, -60)
    // face down or on the back: flip the whole man (the shapes are nearly symmetric top and bottom)
    body(onGround(x, z, rnd() * 6.28, 0.14, 0, rnd() < 0.3 ? 0.25 : 0))
  }
  // hung over the wire: bent over a strand at the hips, head and arms down the far side
  for (let i = 0; i < FIELD.onWire && wireZ.length; i++) {
    const wz = wireZ[i % wireZ.length], x = FIELD.x[0] + 8 + rnd() * (FIELD.x[1] - FIELD.x[0] - 16)
    body(new THREE.Matrix4().multiplyMatrices(T(x, height(x, wz) + 0.62, wz), T(0, 0, 0, 1.05, rnd() < 0.5 ? 0 : Math.PI, (rnd() - 0.5) * 0.3)), 1)
  }

  // ---------------------------------------------------------------- kit: rifles, helmets, shell cases, a dud
  const stock = new THREE.BoxGeometry(0.045, 0.07, 0.72)
  const barrel = new THREE.CylinderGeometry(0.009, 0.011, 0.62, 6).rotateX(Math.PI / 2)
  for (let i = 0; i < FIELD.rifles; i++) {
    const [x, z] = spot(-5, -70)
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
    const [x, z] = spot(-4, -80)
    const W = onGround(x, z, rnd() * 6.28, 0.02, rnd() < 0.3 ? Math.PI : (rnd() - 0.5) * 0.6)
    put(L.iron, helmet, W, undefined, 0x4a4a3c)
    put(L.iron, brim, W, undefined, 0x4a4a3c)
  }
  const caseG = new THREE.CylinderGeometry(0.042, 0.045, 0.36, 10)
  const dud = new THREE.CylinderGeometry(0.075, 0.075, 0.42, 10)
  const nose = new THREE.ConeGeometry(0.075, 0.2, 10)
  for (let i = 0; i < FIELD.shells; i++) {
    const [x, z] = spot(-10, -90)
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
    const [x, z] = spot(-12, -95)
    const r = 0.12 + rnd() * 0.25, h = 0.4 + rnd() * 1.6
    const g = new THREE.CylinderGeometry(r * 0.85, r * 1.15, h, 8, 2)
    const p = g.getAttribute('position') as THREE.BufferAttribute
    // splintered top: the top ring torn jagged
    for (let k = 0; k < p.count; k++) if (p.getY(k) > h / 2 - 1e-4) p.setY(k, p.getY(k) + (rnd() - 0.3) * r * 2.2)
    g.computeVertexNormals()
    put(L.bark, g, onGround(x, z, rnd() * 6.28, 0.1, (rnd() - 0.5) * 0.25, (rnd() - 0.5) * 0.25), T(0, h / 2, 0), 0xffffff)
  }

  // ---------------------------------------------------------------- the farm wall, shelled to stumps of brick
  {
    const { x: wx, z: wz, yaw } = FIELD.wall
    const block = new THREE.BoxGeometry(0.46, 0.28, 0.42)
    const W = T(wx, height(wx, wz) - 0.15, wz, 0, yaw)
    const runs: [number, number, number][] = [[0, 0, 0], [7.4, 0, Math.PI / 2]] // two sides of a corner
    for (const [ox, oz, ry] of runs) {
      const R = new THREE.Matrix4().multiplyMatrices(W, T(ox, 0, oz, 0, ry))
      for (let c = 0; c < 16; c++) {
        // the wall's height along its length: broken down in bites, a doorway, one tall corner
        const hh = Math.max(0, Math.round(7 * (0.35 + 0.65 * Math.abs(Math.sin(c * 0.55 + ox))) * (c > 12 && ox === 0 ? 1.3 : 1) - (c === 6 || c === 7 ? 9 : 0)))
        for (let r = 0; r < hh; r++) put(L.stone, block, R, T(c * 0.48 + (r % 2) * 0.24, r * 0.29 + 0.14, 0, 0, (rnd() - 0.5) * 0.04, 0), 0x4a4540, 0.7 + rnd() * 0.5)
      }
      const bb = new THREE.Box3().setFromPoints([new THREE.Vector3(-0.3, 0, -0.3), new THREE.Vector3(16 * 0.48, 2, 0.3)].map((p) => p.applyMatrix4(R)))
      boxes.push({ minX: bb.min.x, maxX: bb.max.x, minZ: bb.min.z, maxZ: bb.max.z, top: height(wx, wz) + 1.6 })
    }
    // rubble spilled at its foot
    for (let i = 0; i < 70; i++) {
      const a = rnd() * 6.28, d = 0.5 + rnd() * 3
      const x = wx + 3 + Math.cos(a) * d, z = wz + Math.sin(a) * d - 1
      put(L.stone, block, onGround(x, z, rnd() * 6.28, 0.08, rnd() * 3, rnd() * 3), T(0, 0, 0, 0, 0, 0, 0.6 + rnd() * 0.6, 0.6 + rnd() * 0.5, 0.6 + rnd() * 0.6), 0x4a4540, 0.6 + rnd() * 0.5)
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
  const std = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness, vertexColors: true })
  const meshes: FieldMesh[] = [
    { geos: [...L.cloth, ...L.leather.map((g) => g)], mat: std(0xffffff, 1), name: 'field-bodies', shadow: false, solid: true },
    { geos: L.skin, mat: std(0xffffff, 0.85), name: 'field-bodies-skin', shadow: false, solid: true },
    { geos: [...L.iron, ...L.brass], mat: std(0xffffff, 0.6, 0.5), name: 'field-iron', shadow: false, solid: true },
    { geos: L.rust, mat: std(0xffffff, 0.92, 0.25), name: 'field-iron-hulk', shadow: true, solid: true },
    { geos: L.stone, mat: std(0xffffff, 1), name: 'field-stone', shadow: true, solid: true },
    { geos: L.wood, mat: mats.wood, name: 'field-posts', shadow: false, solid: true },
    { geos: L.bark, mat: mats.bark, name: 'field-trees', shadow: true, solid: true },
  ]
  return { meshes: meshes.filter((x) => x.geos.length), boxes }
}
