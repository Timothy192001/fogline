// The shapes the period additions put on their base models, as plain numbers (m, gun space: -z is the
// muzzle end, +y up, the sight line at the model's sightY). No three, so node checks they line up
// with the stock models' anchors.

/** The carbine: the service rifle shortened along its length. The receiver stays where the
 *  hands and cheek are; what you see shrink is the barrel and fore-end out in front. */
export const CARBINE = {
  /** Share of the rifle's length kept (the whole model is scaled along z about its origin, the receiver). */
  length: 0.8,
  /** The rifle's own muzzle and front sight (guns.ts buildRifle), before shortening. */
  rifleMuzzle: -0.69,
  rifleFront: -0.603,
  /** The rifle's sight line and barrel axis heights. */
  sightLine: 0.052,
  bore: 0.012,
  /** Front sight hood: an open arch over the blade (radius, length). */
  hood: { r: 0.0155, len: 0.024, y: 0.04 },
  /** Saddle bar along the left of the receiver, its ring hanging below (x, y, z0, z1, ring radius). */
  saddle: { x: -0.0205, y: -0.006, z0: -0.04, z1: 0.085, ring: 0.012 },
  /** A thicker muzzle collar (the carbine's own). */
  collar: { r: 0.0098, len: 0.014 },
}

/** Where a point of the rifle lies once shortened (z only). */
export const shortZ = (z: number) => z * CARBINE.length

/** The officer's pistol: a long barrel out of the front of the self-loader's frame, a tangent rear
 *  sight ramp on it, a front blade at the new muzzle; the shoulder stock clips on at the grip's heel. */
export const OFFICER = {
  /** The self-loader's own muzzle (guns.ts buildSemi) and its sight line. */
  semiMuzzle: [0, 0.022, -0.153] as const,
  sightY: 0.044,
  /** How much further the barrel runs out (m). */
  extend: 0.15,
  barrel: { r0: 0.0062, r1: 0.0056 },
  /** The front blade's top sits on the sight line. */
  blade: { w: 0.0022, h: 0.0135, len: 0.009 },
  /** Tangent sight ramp on the barrel, behind the middle (kept under the sight line). */
  ramp: { z: -0.176, len: 0.03, top: 0.036 },
  /** The stock: its profile (z, y) from the lug at the grip's heel back to the butt, and thickness. */
  stock: {
    thick: 0.026,
    lug: [0.098, -0.098] as const,
    profile: [
      [0.088, -0.086], [0.15, -0.096], [0.26, -0.112], [0.39, -0.13], [0.405, -0.126],
      [0.415, -0.15], [0.41, -0.235], [0.398, -0.24], [0.3, -0.19], [0.18, -0.15], [0.105, -0.122], [0.086, -0.108],
    ] as const as readonly (readonly [number, number])[],
  },
}

/** The officer's muzzle (gun space). */
export const officerMuzzle = (): [number, number, number] => [OFFICER.semiMuzzle[0], OFFICER.semiMuzzle[1], OFFICER.semiMuzzle[2] - OFFICER.extend]

/** Area of a closed profile (shoelace), positive when counter-clockwise in (z, y). */
export function profileArea(p: readonly (readonly [number, number])[]): number {
  let a = 0
  for (let i = 0; i < p.length; i++) {
    const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length]
    a += x0 * y1 - x1 * y0
  }
  return a / 2
}
