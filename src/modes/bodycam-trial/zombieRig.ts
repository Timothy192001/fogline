// Bodycam Trial zombies: the skeleton, shared by the procedural mesh (three), the pose maths and the ragdoll.
// Pure maths only (no three, no DOM) so tests can pose and drop a body in Node.
//
// Bind pose: zombie faces +Z, its left is +X, Y up, metres. Every bone's bind rotation is identity, so a
// bone's bind world position is just the sum of offsets up its chain. Euler angles are applied in three's
// 'XYZ' order (matrix = Rx * Ry * Rz). Sign conventions, used throughout zombiePose.ts:
//   x > 0 tips an upward bone (spine, neck) forward, and swings a downward bone (arm, leg) backward;
//   z > 0 rolls a downward bone towards +X (outward for the left side, inward for the right).

export const BONES = [
  'hips', 'spine', 'chest', 'neck', 'head', 'jaw',
  'upperArmL', 'foreArmL', 'handL', 'upperArmR', 'foreArmR', 'handR',
  'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR',
] as const
export type BoneName = typeof BONES[number]
export const BONE_COUNT = BONES.length
export const B = Object.fromEntries(BONES.map((n, i) => [n, i])) as Record<BoneName, number>

export const PARENT: readonly number[] = [
  -1, B.hips, B.spine, B.chest, B.neck, B.head,
  B.chest, B.upperArmL, B.foreArmL, B.chest, B.upperArmR, B.foreArmR,
  B.hips, B.thighL, B.shinL, B.hips, B.thighR, B.shinR,
]

type V3 = readonly [number, number, number]
/** Offset of each bone from its parent in bind pose (hips: from the root, i.e. the floor under the body). */
export const OFFSET: readonly V3[] = [
  [0, 0.98, 0], [0, 0.11, 0], [0, 0.2, 0], [0, 0.25, 0.005], [0, 0.08, 0.01], [0, 0.035, 0.03],
  [0.168, 0.232, -0.012], [0, -0.29, 0], [0, -0.265, 0],
  [-0.168, 0.232, -0.012], [0, -0.29, 0], [0, -0.265, 0],
  [0.095, -0.05, 0], [0, -0.45, 0], [0, -0.425, 0],
  [-0.095, -0.05, 0], [0, -0.45, 0], [0, -0.425, 0],
]

/** Ragdoll / hit-test points: [name, bone, local offset, collision radius]. */
export const POINTS = [
  ['pelvis', B.hips, [0, 0, 0], 0.12],
  ['chest', B.chest, [0, 0.1, 0], 0.13],
  ['neck', B.neck, [0, 0, 0], 0.07],
  ['headTop', B.head, [0, 0.2, 0.02], 0.1],
  ['shoulderL', B.upperArmL, [0, 0, 0], 0.06],
  ['elbowL', B.foreArmL, [0, 0, 0], 0.05],
  ['handL', B.handL, [0, -0.08, 0], 0.045],
  ['shoulderR', B.upperArmR, [0, 0, 0], 0.06],
  ['elbowR', B.foreArmR, [0, 0, 0], 0.05],
  ['handR', B.handR, [0, -0.08, 0], 0.045],
  ['hipL', B.thighL, [0, 0, 0], 0.08],
  ['kneeL', B.shinL, [0, 0, 0], 0.06],
  ['ankleL', B.footL, [0, 0, 0], 0.05],
  ['toeL', B.footL, [0, -0.045, 0.15], 0.035],
  ['hipR', B.thighR, [0, 0, 0], 0.08],
  ['kneeR', B.shinR, [0, 0, 0], 0.06],
  ['ankleR', B.footR, [0, 0, 0], 0.05],
  ['toeR', B.footR, [0, -0.045, 0.15], 0.035],
] as const
export type PointName = typeof POINTS[number][0]
export const POINT_COUNT = POINTS.length
export const P = Object.fromEntries(POINTS.map(([n], i) => [n, i])) as Record<PointName, number>

/** Bind-pose world position of every bone (root at the origin, no rotation, scale 1). */
export function bindPositions(): Float64Array {
  const out = new Float64Array(BONE_COUNT * 3)
  for (let i = 0; i < BONE_COUNT; i++) {
    const p = PARENT[i], o = OFFSET[i]
    for (let k = 0; k < 3; k++) out[i * 3 + k] = (p < 0 ? 0 : out[p * 3 + k]) + o[k]
  }
  return out
}

/** A pose: Euler XYZ per bone (radians) plus a hips offset (metres, root space) for bob and crouch. */
export interface Pose {
  rot: Float64Array
  hips: [number, number, number]
}
export const makePose = (): Pose => ({ rot: new Float64Array(BONE_COUNT * 3), hips: [0, 0, 0] })

/** Root placement: feet position, heading (0 faces +Z; positive turns +Z towards +X) and uniform scale. */
export interface Placement { x: number; y: number; z: number; heading: number; scale: number }

// 3x4 affine matrices as 12 numbers, row-major: [r00 r01 r02 tx, r10 r11 r12 ty, r20 r21 r22 tz]
function eulerXYZ(x: number, y: number, z: number, t: V3 | number[], out: Float64Array, o: number) {
  const a = Math.cos(x), b = Math.sin(x), c = Math.cos(y), d = Math.sin(y), e = Math.cos(z), f = Math.sin(z)
  const ae = a * e, af = a * f, be = b * e, bf = b * f
  // Same as THREE.Matrix4.makeRotationFromEuler for order 'XYZ'.
  out[o] = c * e; out[o + 1] = -c * f; out[o + 2] = d; out[o + 3] = t[0]
  out[o + 4] = af + be * d; out[o + 5] = ae - bf * d; out[o + 6] = -b * c; out[o + 7] = t[1]
  out[o + 8] = bf - ae * d; out[o + 9] = be + af * d; out[o + 10] = a * c; out[o + 11] = t[2]
}
function mul(m: Float64Array, a: number, n: Float64Array, b: number, out: Float64Array, o: number) {
  for (let r = 0; r < 3; r++) {
    const m0 = m[a + r * 4], m1 = m[a + r * 4 + 1], m2 = m[a + r * 4 + 2], m3 = m[a + r * 4 + 3]
    out[o + r * 4] = m0 * n[b] + m1 * n[b + 4] + m2 * n[b + 8]
    out[o + r * 4 + 1] = m0 * n[b + 1] + m1 * n[b + 5] + m2 * n[b + 9]
    out[o + r * 4 + 2] = m0 * n[b + 2] + m1 * n[b + 6] + m2 * n[b + 10]
    out[o + r * 4 + 3] = m0 * n[b + 3] + m1 * n[b + 7] + m2 * n[b + 11] + m3
  }
}

const _local = new Float64Array(12)
const _root = new Float64Array(12)
/** Forward kinematics: world matrices of every bone (12 numbers each) for a pose and placement. */
export function boneMatrices(pose: Pose, at: Placement, out: Float64Array = new Float64Array(BONE_COUNT * 12)): Float64Array {
  const c = Math.cos(at.heading) * at.scale, s = Math.sin(at.heading) * at.scale, k = at.scale
  _root.set([c, 0, s, at.x, 0, k, 0, at.y, -s, 0, c, at.z])
  const t = [0, 0, 0]
  for (let i = 0; i < BONE_COUNT; i++) {
    const o = OFFSET[i]
    t[0] = o[0]; t[1] = o[1]; t[2] = o[2]
    if (i === B.hips) { t[0] += pose.hips[0]; t[1] += pose.hips[1]; t[2] += pose.hips[2] }
    eulerXYZ(pose.rot[i * 3], pose.rot[i * 3 + 1], pose.rot[i * 3 + 2], t, _local, 0)
    const p = PARENT[i]
    if (p < 0) mul(_root, 0, _local, 0, out, i * 12)
    else mul(out, p * 12, _local, 0, out, i * 12)
  }
  return out
}

/** World positions of the ragdoll/hit points (POINT_COUNT * 3) from bone matrices. */
export function pointsFromMatrices(m: Float64Array, out: Float64Array = new Float64Array(POINT_COUNT * 3)): Float64Array {
  for (let i = 0; i < POINT_COUNT; i++) {
    const [, bone, off] = POINTS[i]
    const a = bone * 12
    for (let r = 0; r < 3; r++) {
      out[i * 3 + r] = m[a + r * 4] * off[0] + m[a + r * 4 + 1] * off[1] + m[a + r * 4 + 2] * off[2] + m[a + r * 4 + 3]
    }
  }
  return out
}

const _matrices = new Float64Array(BONE_COUNT * 12)
export function posedPoints(pose: Pose, at: Placement, out?: Float64Array): Float64Array {
  return pointsFromMatrices(boneMatrices(pose, at, _matrices), out)
}
