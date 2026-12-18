import assert from 'node:assert/strict'
import { FpsPlayer, FPS } from './fps.ts'
import type { Walkable } from './collide.ts'
import type { Controls } from './input.ts'

const flat: Walkable = { ground: () => 0, boxes: [], ladders: [], minX: -500, maxX: 500, minZ: -500, maxZ: 500 }
const pad = (o: Partial<Controls> = {}): Controls => ({
  moveX: 0, moveY: 0, lookYaw: 0, lookPitch: 0, fire: false, firePressed: false, aim: false, reload: false, jump: false,
  crouch: false, prone: false, slide: false, sprint: false, swap: false, pause: false, use: false, useHeld: false, melee: false,
  shoulder: false, view: false, grenade: false, grenadeHeld: false, swapHeld: false, inventory: false, map: false, ...o,
})
const dt = 1 / 60
const run = (p: FpsPlayer, secs: number, c: Controls) => { for (let t = 0; t < secs; t += dt) p.update(dt, c) }

// a slide: faster than a run at first, carries on without the stick, ends in a crouch
{
  const p = new FpsPlayer(flat)
  p.spawn(0, 0, 0)
  run(p, 1, pad({ moveY: 1, sprint: true }))
  assert.ok(p.speed > FPS.sprint - 0.2, 'up to a sprint')
  const z0 = p.pos.z
  p.update(dt, pad({ moveY: 1, crouch: true, slide: true }))
  assert.ok(p.sliding)
  run(p, 0.1, pad({ crouch: true }))
  assert.ok(p.sliding && p.speed > FPS.sprint, `the slide is quicker than the run (${p.speed.toFixed(2)})`)
  run(p, FPS.slideTime, pad({ crouch: true }))
  assert.ok(!p.sliding, 'it runs out')
  assert.ok(z0 - p.pos.z > 3, `it carried you (${(z0 - p.pos.z).toFixed(2)} m)`)
  run(p, 0.5, pad({ crouch: true }))
  assert.ok(p.speed < 0.1, 'and stops in a crouch with the stick let go')
  assert.ok(p.eyeHeight < FPS.eye - 0.3)
}
// no slide from a walk
{
  const p = new FpsPlayer(flat)
  p.spawn(0, 0, 0)
  run(p, 1, pad({ moveY: 1 }))
  p.update(dt, pad({ moveY: 1, crouch: true, slide: true }))
  assert.ok(!p.sliding)
}
// prone: slow crawl, eye near the ground, no jumping
{
  const p = new FpsPlayer(flat)
  p.spawn(0, 0, 0)
  const c = pad({ moveY: 1, crouch: true, prone: true })
  run(p, 2, c)
  assert.ok(p.proning)
  assert.ok(Math.abs(p.speed - FPS.prone) < 0.1, `crawling at ${p.speed.toFixed(2)}`)
  assert.ok(p.eyeHeight < FPS.eyeProne + 0.05)
  run(p, 0.2, { ...c, jump: true })
  assert.ok(p.pos.y < 0.01, 'no jump while prone')
}
console.log('fps ok')

for (const hz of [30, 60]) {
  const p = new FpsPlayer(flat)
  p.swarm = true
  p.spawn(0, 0, 0)
  const hold = (input: Partial<Controls>) => {
    for (let i = 0; i < hz; i++) p.update(1 / hz, pad(input))
  }
  hold({ moveY: 1 })
  assert.ok(Math.abs(p.speed - 3.8) < 0.01)
  assert.ok(Math.abs(p.pos.z + 3.65) < 0.08)
  hold({ moveY: 1, aim: true, sprint: true })
  assert.ok(Math.abs(p.speed - 3.8 * 0.55) < 0.01)
  hold({ moveY: 1, sprint: true })
  assert.ok(Math.abs(p.speed - 6.8) < 0.01)
  hold({})
  assert.ok(p.speed < 0.001)
}

// Following the trench guide must pass a ladder without climbing it.
{
  const world = { ...flat, ladders: [{x:0,z:0,r:.44,bottom:-1,top:2,exitX:-1,exitZ:0}] }
  const p = new FpsPlayer(world)
  p.spawn(0,0,0)
  p.update(dt, pad({moveY:1}), true)
  assert.ok(!p.climbing)
  p.update(dt, pad({moveY:1}))
  assert.ok(p.climbing)
}

// Stop short on either lip after jumping down, then walk along the cut.
for (const fps of [20,30,60]) for (const side of [-1,1]) {
  const trench = {...flat,ground:(_x:number,z:number)=>Math.abs(z)<.75?-1.66:0}
  const p=new FpsPlayer(trench)
  p.swarm=true
  p.spawn(0,side*.6,0)
  p.pos.y=.4
  p.move.grounded=false
  for(let i=0;i<fps;i++)p.update(1/fps,pad())
  assert.equal(p.pos.y,-1.66)
  assert.ok(Math.abs(p.pos.z)<=.45)
  for(let i=0;i<fps;i++)p.update(1/fps,pad({moveX:1}))
  assert.ok(p.pos.x>3)
}
