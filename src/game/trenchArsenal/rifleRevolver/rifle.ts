import * as T from 'three'
import { mud, oiledWalnut } from '../../../shared/arsenal/materials.ts'
import type { DecorateContext } from '../registry.ts'
import { furniture, sling } from './furniture.ts'
import { stripTravel } from './motion.ts'
import { block, pin, plate, rod, turn, workshop } from './workshop.ts'

export function fit(ctx: DecorateContext) {
  const { root, parts: { handle, bolt, clip }, quality } = ctx
  return workshop(ctx, ({ part, own }) => {
    const body = part(root, 'Walnut service rifle')
    const walnut = own(oiledWalnut(quality))
    walnut.vertexColors = true
    const oil = walnut.color.clone()
    const tint = ctx.material('wood')!
    body.sync = () => { walnut.color.copy(oil).multiply(tint.color) }
    const stock = furniture(quality === 'low' || quality === 'auto')
    body.put(walnut, stock.wood)
    body.put(own(mud(quality)), ...stock.mud)

    // Crown, stepped barrel and breech ring. The open way between the
    // receiver rails gives the bolt and charger a real recess to travel in.
    body.put('steel',
      turn(0, 12, [[4, -690], [7, -690], [8, -689], [9, -606], [11, -515],
        [12, -121], [16, -117], [18, -114], [18, -88], [17, -84], [10, -84]]),
      block(0, 9, -10, 34, 9, 160, 2), block(0, 5, 104, 15, 5, 84, 2),
      block(0, -61, -58, 26, 48, 77, 4), block(0, -85, -58, 28, 4, 80, 1),
      block(0, -55, -13, 8, 15, 6, 1),
      rod(2.5, [-10,-42], [0,-60], [15,-76], [43,-74], [56,-52]).scale(2, 1, 1),
      block(0, -50, 469, 43, 137, 7, 3), block(0, 17, 457, 40, 4, 27, 1))
    body.put('dark', pin(0, 12, -687, 4.1, 4), block(0, 13, -38, 24, 4, 91),
      block(0, 17, 3, 24, 7, 5), block(0, -45, -58, 27, 3, 73))
    body.put('worn', rod(2, [16,-43], [17,-54], [25,-66]),
      pin(0, 12, -114, 18.3, 1), pin(0, 12, -89, 18.3, 1),
      block(0, 8, 134, 8, 1, 8, 0.4))
    for (const side of [-1, 1]) {
      body.put('steel', block(side * 14, 20, -10, 6, 17, 155, 1.6),
        block(side * 14, 30, 13, 7, 15, 17, 1.5),
        block(side * 13, 31, 48, 5, 8, 33, 1))
      body.put('worn', block(side * 11.5, 28, -39, 1, 1, 83),
        block(side * 11, 32, 7, 1, 10, 2))
      body.screw(side * 18, 16, -69)
      body.screw(side * 17, 19, 55)
    }
    body.put('steel', block(0, 37, 14, 33, 5, 14, 1.6),
      plate(4, [[36,15],[45,13],[75,24],[80,31],[70,33],[63,26]]).translate(-19, 0, 0))
    body.put('worn', pin(-19, 18, 45, 5, 5, true))
    for (let z = 68; z <= 78; z += 2) body.put('dark', block(-21, 29, z, 2, 5, 0.8))

    // The battle notch sits above a folded ladder. Leave the central channel
    // clear all the way to the tip of the 52 mm foresight.
    body.put('steel', block(0, 32, -154, 24, 10, 82, 2),
      block(0, 42, -124, 24, 7, 6, 1), block(0, 40, -187, 21, 5, 6, 1),
      block(0, 42, -157, 27, 7, 9, 1), pin(0, 12, -603, 13, 18),
      block(0, 26, -603, 22, 11, 18, 2), block(0, 41, -603, 2.4, 22, 8))
    body.put('dark', block(0, 36, -153, 13, 3, 63))
    body.put('worn', pin(0, 38, -185, 3, 27, true), block(0, 51.6, -603, 2.6, 0.8, 8))
    for (const side of [-1, 1]) {
      body.put('steel', block(side * 8, 50, -124, 7, 12, 6, 1),
        block(side * 9, 42, -603, 2.6, 29, 14, 1))
      body.put('worn', block(side * 8, 40, -155, 4.5, 4, 60, 0.7),
        block(side * 5, 51, -120.9, 0.8, 9, 0.35))
      for (let i = 0; i < 13; i++) body.put('dark', block(side * 8, 42, -132 - i * 4, i % 3 ? 2 : 4, 0.5, 1))
    }

    // Bands, rod, nose cap, lug, sling swivels and keeper.
    for (const [z, w, h, y, depth] of [[-306,41,66,-3,13],[-438,37,56,-1,11],[-535,34,42,2,43]]) {
      body.put('steel', block(0, y, z, w, h, depth, 5))
      body.put('worn', block(0, y, z + depth / 2, w - 1, h - 1, 1))
      body.screw(w / 2, y, z)
    }
    body.put('steel', block(0,-18,-557,8,9,28,1), pin(0, -11, -601, 2.8, 133),
      pin(0, -11, -664, 4, 8))
    body.put('sling', sling())
    for (const [y, z] of [[-44,-306],[-111,360]]) {
      body.put('steel', pin(0, y - 7, z, 2, 31, true))
      for (const s of [-1,1]) body.put('steel', block(15*s,y,z,3,18,4))
    }
    body.put('brass', pin(0,-65,-264,2,30,true), pin(21,-45,308,14,2,true))

    // The shroud translates with the action. Locking lugs and handle rotate
    // together around the bolt axis before the host draws the bolt back.
    const slide = part(bolt, 'Shroud and cocking piece')
    slide.put('worn', turn(0, 0, [[0,-64],[8,-64],[9.5,-62],[9.5,82],[11,85],[11,101],
      [9,104],[8,105],[8,122],[10,124],[10,139],[8,142],[0,142]], 20))
    slide.put('steel', block(0, 9, 112, 9, 9, 36, 2), pin(0, 0, 142, 6, 1.2))
    slide.put('dark', pin(0, 0, 143, 3, 1), block(0, 14, 118, 3, 1, 15))
    for (let z = 125; z < 140; z += 3) slide.put('steel', pin(0, 0, z, 10.4, 1.5))
    const lever = part(handle, 'Locking lugs and spoon handle')
    lever.put('steel', pin(0, 0, 0, 12, 17), block(0, 0, -124, 25, 8, 12, 1),
      block(12, -1, 0, 19, 13, 16, 3))
    lever.put('worn', turn(0, 0, [[7,13],[7,22],[4.5,29],[4,41],[6,49],[7,53]])
      .rotateY(Math.PI / 2).rotateZ(-0.25),
      new T.SphereGeometry(11, 16, 10).scale(1.12, 1, 1).translate(58, -15, 0))
    lever.put('dark', pin(68, -15, 0, 4, 4, true))

    // The host supplies the throw at the extraction cue. No second case or
    // effect here. Rounds lie parallel to the bore, heads against the strip.
    const stack = part(clip, 'Charger stack')
    const guide = part(clip, 'Charger spine')
    guide.sync = () => { guide.position.y = stripTravel(clip.position.y) / 1000 }
    guide.put('steel', block(0,-24,39,15,62,2))
    for (const s of [-1,1]) guide.put('steel', block(7*s,-24,36,2,62,6))
    for (let i = 0; i < 5; i++) {
      const y = -i * 12
      stack.put('brass', turn(0, y, [[3.8,-19],[4,-12],[5.5,-7],[5.8,34],[5.1,35],
        [6,36],[6,37.5],[0,37.5]], 10))
      stack.put('worn', turn(0, y, [[0,-38],[2,-34],[3.8,-25],[3.8,-19]], 10))
    }
  })
}
