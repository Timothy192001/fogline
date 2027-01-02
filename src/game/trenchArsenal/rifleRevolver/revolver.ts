import * as T from 'three'
import type { DecorateContext } from '../registry.ts'
import { chamber, chamberStep, Extractor } from './motion.ts'
import { block, pin, plate, rod, turn, workshop } from './workshop.ts'

// Mill six scallops into a turned blank. The face is a separate pierced
// plate, leaving the chambers open when the extractor has lifted the brass.
function drum() {
  const rings = [[19, 10], [20, 12], [20, 14], [20, 18], [20, 39], [20, 44], [20, 51], [19, 53]]
  const depth = [0, 0.4, 1.8, 2.6, 2.6, 0.5, 0, 0]
  const g = turn(0, 0, rings.map(([r,z]) => [r,z]), 72)
  const pos = g.getAttribute('position')
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getX(i), pos.getY(i))
    const k = 1 - depth[i % rings.length] * Math.max(0, -Math.cos(6 * a)) / 20
    pos.setXY(i, pos.getX(i) * k, pos.getY(i) * k)
  }
  g.computeVertexNormals()
  return g
}

function face() {
  const circle = new T.Shape()
  circle.absarc(0, 0, 19, 0, 2 * Math.PI, false)
  for (let i = 0; i < 6; i++) {
    const { x, y } = chamber(i)
    const hole = new T.Path()
    hole.absarc(x, y, 5.4, 0, 2 * Math.PI, true)
    circle.holes.push(hole)
  }
  return new T.ExtrudeGeometry(circle, { depth: 2, curveSegments: 7, bevelSize: 0.25,
    bevelThickness: 0.25, bevelSegments: 1 }).translate(0, 0, 53)
}

export function fit(ctx: DecorateContext) {
  const { root, parts: { top, cyl, hammer } } = ctx
  return workshop(ctx, ({ part }) => {
    const frame = part(root, 'Standing breech and grip')
    const barrel = part(top, 'Hinged barrel and latch')
    const wheel = part(cyl, 'Fluted cylinder')
    const star = part(cyl, 'Extractor star')
    const spur = part(hammer, 'Spurred hammer')

    // The hinge pin is fixed in the two side plates. Only the lug between
    // them, barrel, bridge, latch and cylinder travel when the action opens.
    frame.put('steel',
      plate(18, [[-40,-8],[-35,-4],[-22,-11],[20,-11],[29,2],[31,24],[40,30],
        [51,29],[60,21],[70,4],[84,-7],[81,-22],[49,-25],[38,-19],[17,-15],[-32,-18]]),
      block(0, 11, 27, 32, 36, 9, 4),
      rod(2.1, [3,-14],[7,-30],[18,-39],[33,-40],[46,-31],[48,-19]).scale(1.8,1,1),
      plate(24, [[54,-4],[75,-2],[86,-11],[91,-38],[115,-82],[125,-99],
        [122,-106],[102,-110],[90,-104],[85,-85],[61,-38],[51,-28]], 3))
    frame.put('dark', pin(0, 21, 26, 5, 10),
      block(0, 24, 45, 11, 12, 24, 2))
    frame.put('worn', pin(0,-10,-35,6.4,26,true),
      rod(2.1, [22,-14],[19,-20],[19,-25],[27,-34]).scale(1.5,1,1),
      new T.TorusGeometry(7,1.4,6,16).rotateY(Math.PI/2).translate(0,-115,111))
    for (const s of [-1,1]) {
      frame.put('steel', pin(s*10,-10,-35,8,5,true),
        plate(4, [[30,3],[32,23],[40,26],[57,20],[72,1],[63,-12],[45,-15]], 1).translate(s*10,0,0))
      frame.screw(s*13,-10,-35,4.5)
      frame.screw(s*12,14,46)
      frame.screw(s*12,-6,60)
      frame.put('grip', plate(7, [[57,-11],[76,-12],[82,-20],[89,-43],[115,-87],[121,-99],
        [107,-105],[96,-101],[89,-82],[63,-33]], 2.4).translate(s*12,0,0))
      // Cross-hatched horn stocks with a flush escutcheon.
      for (let i = 0; i < 17; i++) {
        const t = i / 16, y = -26 - 64*t, z = 73 + 30*t
        for (const a of [-0.75,0.45]) frame.put('dark',
          block(0,0,0,0.6,0.8,14).rotateX(a).translate(s*15.5,y,z))
      }
      frame.put('brass', pin(s*15.5,-57,87,4.5,1.4,true))
      frame.screw(s*16,-57,87,2.6)
    }

    barrel.put('steel', turn(0,30,[[4.5,-135],[7.3,-135],[8,-134],[8,-125],
      [8.4,-124],[8.9,-30],[10,-18],[11,-15],[11,7],[9,9],[4.5,9]], 20),
      plate(12, [[-68,22],[-49,16],[-24,13],[-9,3],[-5,-5],[4,-6],[7,1],[7,23]]),
      pin(0,0,0,8,15,true),
      block(0,41,-64,7,6,132,1),
      plate(2.6, [[-131,44],[-124,54],[-121,56],[-118,55],[-118,44]], 0.3),
      block(0,44,34,17,6,72,1.2), block(0,43,68,26,11,14,2))
    barrel.put('dark', pin(0,30,-131,4.6,4), block(0,47,34,8,1,54))
    barrel.put('worn', pin(0,30,-131,8.2,1.2), pin(0,11,4,5,10))
    for (const s of [-1,1]) {
      barrel.put('steel', block(s*7,50,71,8,10,6,1),
        plate(5, [[56,43],[60,33],[66,24],[73,24],[75,44]], 1).translate(s*12,0,0))
      barrel.put('worn', block(s*11,39,62,6,10,8,1),
        block(s*4,51,74,1,7,0.5))
      barrel.screw(s*15,30,68)
      for (let j=0;j<5;j++) barrel.put('dark', block(s*14,35+j*2,62,1,1,7))
    }

    wheel.put('steel', drum(), face(), pin(0,0,10,19,1))
    wheel.put('dark', pin(0,0,50,18.5,1))
    star.put('worn', turn(0,0,[[0,53],[5,53],[5,56],[4,57],[0,57]]))
    star.put('dark', pin(0,0,57,2,1))
    const rounds: T.Group[] = []
    for (let i=0;i<6;i++) {
      const { x, y } = chamber(i)
      const angle = (i+0.5) * chamberStep
      wheel.put('dark', block(0,19.8,48,4,0.8,6).rotateZ(i*chamberStep))
      star.put('worn', block(0,8,55.6,2.6,9,1).rotateZ(angle))
      const round = part(cyl, 'Cartridge ' + (i+1))
      round.put('brass', turn(x,y,[[0,18],[4.2,21],[4.8,28],[4.8,53],[4.4,54],
        [5.3,55.2],[5.3,56.8],[4.9,57],[2,57],[2,56.5],[0,56.5]],12))
      round.put('worn', pin(x,y,56.8,1.8,0.45))
      rounds.push(round)
    }
    const extractor = new Extractor()
    // The existing loading hand follows a straight path from the support
    // grip to the breech. Sample that pose so fast reloads follow it too.
    wheel.sync = () => {
      const hand = top.rotation.x < 0 && root.children.find(o =>
        o instanceof T.Group && Math.abs(o.position.x + 0.01) < 0.0001 &&
        o.position.z >= 0.059 && o.position.z <= 0.076)
      extractor.pose(top.rotation.x, cyl.rotation.z, hand ? hand.position.y : -0.06)
      star.position.z = extractor.lift / 1000
      for (let i=0;i<6;i++) {
        const offset = extractor.offset(i)
        rounds[i].visible = offset !== null
        rounds[i].position.z = (offset ?? 0) / 1000
      }
    }

    spur.put('worn', plate(7, [[-14,0],[-9,18],[-4,21],[4,19],[12,24],[21,25],
      [21,21],[10,17],[6,10],[5,-3],[-5,-7]]),
      block(0,23,16,11,4,13,1))
    spur.put('steel', pin(0,0,0,5,20,true))
    for (let i=0;i<6;i++) spur.put('dark', block(0,25,11+i*2,9,1,0.85))
  })
}
