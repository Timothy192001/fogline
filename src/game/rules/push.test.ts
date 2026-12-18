import assert from 'node:assert/strict'
import {NET,netRects,inNet,returnTarget} from './trenchnet.ts'
import {rank,MASS} from './mass.ts'

const net=netRects()
for(const fps of [20,30,60]){
  let x=0,z=.59
  for(let i=0;i<fps*20&&z<39.32;i++){
    const [a,b]=returnTarget(x,z)
    const t=4.2/fps/Math.max(.55,Math.hypot(a-x,b-z))
    x+=(a-x)*t
    z+=(b-z)*t
    if(z>1)for(const [u,v] of [[.3,0],[-.3,0],[0,.3],[0,-.3]])assert.ok(inNet(net,x+u,z+v))
  }
  assert.ok(z>=39.32 && Math.abs(x-2)<.35)
}
assert.equal(MASS.lines[1].stand,NET.support.z-.38)
assert.ok(rank(0,true,0,()=>.07).speed>3)
assert.ok(rank(0,true,0,()=>.76).speed<2)
assert.ok(rank(0,false,18,()=>.25).runner)
assert.ok(!rank(0,false,0,()=>.25).runner)
console.log('Fallback lane and escalating rank mix passed')
