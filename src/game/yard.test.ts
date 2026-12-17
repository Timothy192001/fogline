import assert from 'node:assert/strict'
import {blocked,type Walkable} from '../engine/collide.ts'
import {Yard} from './yard.ts'

const walk:Walkable={ground:()=>0,boxes:[],ladders:[],minX:-12,maxX:12,minZ:-33,maxZ:1}
const yard=new Yard(walk.boxes)
let removed=0
for(const z of [-10.08,-14.52]){
  const damage=yard.board(z,'east',()=>removed++)
  const p={x:3.65,z}
  yard.slide(p,3.5,z)
  assert.ok(p.x<3.6)
  damage(4)
  assert.ok(blocked(walk,4,z,0,.3))
  damage(1)
  damage(1)
  assert.ok(!blocked(walk,4,z,0,.3))
  assert.equal(yard.solids.length,0)
  p.x=4
  yard.slide(p,3.5,z)
  assert.equal(p.x,4)
}
assert.equal(removed,2)
yard.wall(4,-18,4,1,2)
const agent={x:3.8,z:-20}
for(let i=0;i<140;i++){
  const {x,z}=agent
  agent.z+=.06
  yard.slide(agent,x,z)
  assert.ok(!blocked(walk,agent.x,agent.z,0,.28))
}
assert.ok(agent.z>-16)
