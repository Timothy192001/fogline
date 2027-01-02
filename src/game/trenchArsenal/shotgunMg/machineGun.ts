import * as T from 'three'
import { batch, block, pin, rod, spun, stock, tau, trigger, turned } from './geometry.ts'
import type { Workshop } from './models.ts'
import { PanAction, spindleZ } from './motion.ts'

export function machineGun({ body, replace, m, lod }: Workshop, parts: Record<string, T.Object3D>) {
  const { pan } = parts
  const drum = replace(pan)
  const n = lod.round
  const around = (count: number, make: () => T.BufferGeometry) =>
    Array.from({ length: count }, (_, i) => make().rotateZ(i * tau / count))
  const radial = (count: number, make: () => T.BufferGeometry) =>
    Array.from({ length: count }, (_, i) => make().rotateY(i * tau / count))

  // The pressed dish hangs below the 40 mm sight line, even with the deep
  // magazine. The rim, flutes and eccentric latch index with the feed spindle.
  batch(drum, m.steel, spun([
    [0, -33], [96, -33], [106, -31], [109, -28], [109, -12], [106, -9],
    [98, -9], [96, -11], [32, -11], [29, -8], [0, -8],
  ], lod.pan), ...radial(lod.ribs, () =>
    stock([[-96, -11, 2, 1], [-91, -11, 5, 3], [-39, -11, 3, 3], [-33, -11, 2, 1]], 6)))
  batch(drum, m.dark,
    spun([[101, -32], [110, -32], [111, -30], [111, -27], [108, -26]], lod.pan),
    spun([[17, -9], [25, -9], [25, -6], [22, -5], [0, -5]], n),
    ...radial(lod.ribs * 2, () => block(3, 13, 2.6, 0, -19, -109)))
  batch(drum, m.worn,
    spun([[108, -13], [110, -12], [110, -10], [108, -8], [103, -8], [102, -10]], lod.pan),
    spun([[0, -6], [13, -6], [12, -3], [0, -3]], n),
    block(19, 3, 7, 36, -7, 0), block(5, 5, 10, 46, -7, 0),
    ...radial(lod.light ? 4 : 8, () => new T.CylinderGeometry(2.4, 3, 2, 6).translate(0, -9.5, -99)))
  if (!lod.light) batch(drum, m.brass,
    ...radial(3, () => new T.CylinderGeometry(2.2, 2.2, 1.5, 8).translate(0, -5, 19)))

  // Tapered air jacket and bell, with deep valleys between the cooling fins.
  const fins = around(lod.fins, () => block(3.5, 5.5, 332, 0, 30, -382))
  batch(body, m.dark,
    turned([[0, -750], [16, -750], [16, -744], [10, -708], [10, -647],
      [15, -644], [19, -631], [29, -596], [30, -584], [30, -192], [32, -186], [32, -171], [0, -171]], 0, n),
    block(43, 39, 360, 0, -14, 6), block(36, 10, 117, 0, -37, 102),
    block(48, 19, 75, 0, 9, 149), ...trigger(-41, 76),
    rod(8, -553, -105, -42, 0, n), rod(8, -255, -178, -43, -19),
    block(14, 13, 17, -35, -8, -191), block(14, 13, 17, -35, -8, -248),
    stock([[427, -50, 22, 56], [436, -50, 22, 56], [438, -50, 0, 0]], n),
    ...(!lod.light ? around(12, () => block(3, 5, 22, 0, 30, -574)) : []))
  batch(body, m.wood,
    stock([[182, -21, 18, 25], [199, -20, 18, 25], [279, -28, 20, 39],
      [381, -44, 22, 54], [429, -50, 21, 55]], n),
    stock([[-48, 0, 11, 16], [-41, 0, 15, 20], [30, 0, 15, 20], [48, 0, 12, 17], [50, 0, 0, 0]], n)
      .rotateX(1.29).translate(0, -79, 127))

  // Two folded legs nest under the jacket. Broad spade feet and pivot
  // washers break up the silhouette even on the reduced phone mesh.
  const legs: T.BufferGeometry[] = [], collars: T.BufferGeometry[] = []
  for (const side of [-1, 1]) {
    const x = side * 31
    legs.push(rod(5, -555, -227, -33, x, 8),
      block(8, 18, 25, x, -27, -550), block(13, 5, 38, x, -39, -238))
    collars.push(pin(7, 11, x, -25, -550), rod(6.2, -279, -268, -33, x, 8))
    if (!lod.light) collars.push(rod(6, -511, -503, -33, x), pin(3, 14, x, -25, -550))
  }
  batch(body, m.steel, ...legs, ...fins,
    rod(34, -562, -544, 0, 0, n), rod(34, -217, -194, 0, 0, n),
    ...[-1, 1].map(s => block(4, 9, 238, s * 21, -26, 12)),
    new T.CylinderGeometry(29, 33, 6, n).translate(0, 6, spindleZ * 1000),
    new T.CylinderGeometry(10, 12, 22, n).translate(0, 16, spindleZ * 1000),
    block(17, 8, 17, 0, 31, -194), block(13, 8, 13, 0, 30, -590))
  batch(body, m.worn, ...collars,
    rod(34.6, -544, -541, 0, 0, n), rod(34.6, -220, -217, 0, 0, n),
    rod(11.5, -662, -655, 0, 0, n),
    ...[-91, 21, 107, 158].map(z => pin(3, 46, 0, -20, z)),
    ...[-1, 1].map(s => block(6, 8, 8, s * 6, 37, -194)),
    block(2.5, 7, 4, 0, 36.5, -590))
  batch(body, m.bore, rod(10, -750.5, -749, 0), block(2, 11, 141, -22, -8, -93),
    block(2, 16, 63, 22, -11, -2))
  const handle = batch(body, m.worn, pin(4, 27, -33, -8, -153),
    rod(4, -301, -151, -8, -40), pin(5, 20, -49, -8, -301),
    rod(8, -316, -286, -8, -57), rod(9.5, -291, -285, -8, -57),
    block(2, 7, 42, 23, -10, -10))

  const action = new PanAction()
  body.pose = () => {
    const root = body.parent
    action.step(pan.position.x, pan.visible, root?.parent?.rotation.z ?? 0, !!root?.visible, pan.rotation.y)
    drum.position.set(action.x, action.lift * 0.018, action.z)
    drum.rotation.y = action.twist
    handle.position.z = action.charge * 0.089
  }
}
