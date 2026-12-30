import * as T from 'three'
import type { Workshop } from './models.ts'
import { batch, block, pin, rod, shield, spun, stock, tau, trigger, turned, type Section } from './geometry.ts'
import { boltTravel, gateLift } from './motion.ts'

export function shotgun({ body, m, replace, lod }: Workshop, parts: Record<string, T.Object3D>) {
  const n = lod.round
  const pump = replace(parts.pump), hammer = replace(parts.hammer), shell = replace(parts.shell)

  batch(body, m.wood, stock([
    [94, -4, 16, 24], [104, -5, 17, 26], [123, -10, 16, 22], [160, -17, 15, 21],
    [212, -26, 16, 30], [249, -28, 18, 42], [320, -38, 21, 52], [443, -50, 22, 66],
    [457, -51, 21, 66],
  ], n))

  // Crown and receiver, lower rails framing an open loading well, and a
  // right-side port with a separate polished bolt underneath it.
  batch(body, m.steel,
    turned([[0, -570], [10, -570], [11, -566], [11, -132], [13, -110], [13, -89]], 16, n),
    turned([[0, -529], [8, -529], [10, -524], [10, -92], [12, -89]], -14, n),
    rod(16.8, -97, 98, 16, 0, n),
    block(33, 22, 192, 0, -7, 1), block(4, 28, 192, -15, 1, 1),
    block(4, 24, 64, 15, 5, 65), block(4, 24, 34, 15, 5, -78),
    block(32, 13, 58, 0, -23, 68), block(32, 12, 30, 0, -22, -80),
    block(15, 4, 72, 0, 0, 0).rotateX(0.26).translate(0, 11, 126), block(5, 6, 9, 0, 30, -554),
    ...[-1, 1].map(s => block(5, 17, 115, s * 14, -21, -12)),
    shield(lod.vents, lod.light ? 3 : 5))
  batch(body, m.dark,
    rod(17.4, -116, -97, 16, 0, n), rod(17, -495, -478, 16, 0, n),
    block(25, 37, 17, 0, -5, -487), block(9, 7, 37, 0, -25, -504),
    block(14, 5, 42, 0, -27, -75),
    ...[-1, 1].map(s => block(3, 5, 380, s * 16, 15, -296)),
    ...trigger(-29, 71), stock([[456, -51, 22, 67], [462, -51, 22, 67], [465, -51, 0, 0]], n),
    new T.TorusGeometry(9, 1.6, 4, 12).rotateY(Math.PI / 2).translate(0, -34, -500),
    new T.TorusGeometry(8, 1.6, 4, 12).rotateY(Math.PI / 2).translate(0, -112, 360))
  batch(body, m.bore, rod(8.6, -570.3, -569, 16, 0, n),
    block(1, 21, 94, 16.7, 11, -14), block(22, 1, 106, 0, -18, -13),
    block(4, 1, 177, 0, 32.5, 1))
  batch(body, m.worn,
    rod(17.2, -118, -115, 16, 0, n), rod(11, -524, -520, -14, 0, n),
    ...[-487, -105, -75, 52, 84].map(z => pin(3.6, 35, 0, -6, z)),
    ...[-1, 1].map(s => block(1.2, 1.2, 164, s * 5, 31.8, 0)))
  batch(body, m.brass, new T.SphereGeometry(2.5, 10, 6).translate(0, 35.5, -554),
    ...[-487, -105].map(z => pin(2.3, 37, 0, 15, z)))

  // The grooved fore-end, its bars and ferrules all ride the original slide.
  const rings: Section[] = [[-322, -15, 14, 14], [-317, -15, 21, 19], [-310, -15, 22, 20]]
  for (let i = 0; i < 12; i++) {
    const z = -307 + i * 11
    rings.push([z, -15, 22, 20], [z + 3, -15, 19, 17], [z + 6, -15, 22, 20])
  }
  rings.push([-171, -15, 22, 20], [-164, -15, 19, 18], [-160, -15, 14, 14])
  batch(pump, m.wood, stock(rings, n))
  batch(pump, m.worn, rod(15, -326, -320, -15, 0, n), rod(15, -162, -157, -15, 0, n),
    ...[-1, 1].map(s => block(3.5, 6, 105, s * 15.5, -11, -121)))
  batch(hammer, m.worn, block(7, 14, 11, 0, 2, 6), block(10, 5, 17, 0, 10, 14),
    ...Array.from({ length: 5 }, (_, i) => block(10, 1, 1.5, 0, 13, 7 + 3 * i)))
  const bolt = batch(body, m.worn, block(2, 16, 88, 17.5, 10, -14), block(2, 4, 46, 18, 18, -33))
  const gate = batch(body, m.worn, block(17, 2, 94, 0, 0, -47))
  gate.position.set(0, -0.029, 0.038)

  // Reuse the paper finish of the pooled spent hulls. Rolled mouth, recessed
  // card wad, stepped rim and primer are visible when the hand turns up.
  batch(shell, m.hull, spun([[9.8, 11], [9.8, 60], [9, 63], [7, 63], [7, 61], [0, 61]], n))
  batch(shell, m.brass, spun([[2.8, 0], [10.8, 0], [10.8, 1.8], [10, 2.3],
    [10, 11.8], [9.7, 12.6], [0, 12.6]], n))
  batch(shell, m.worn, new T.CylinderGeometry(2.7, 2.7, 1, 8))
  batch(shell, m.grip, new T.TorusGeometry(9.75, 0.45, 4, n, tau).rotateX(Math.PI / 2).translate(0, 56, 0))
  body.pose = () => {
    bolt.position.z = boltTravel(parts.pump.position.z)
    const lift = gateLift(parts.shell.visible, parts.shell.position.z)
    gate.rotation.x = lift * 0.11
    shell.position.z = 0.012 + 0.009 * lift
    shell.position.x = -0.029 * (1 - lift)
    shell.rotation.x = -0.08 * (1 - lift)
  }
}
