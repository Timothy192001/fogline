import assert from 'node:assert/strict'
import {NET,netRects,inNet,returnTarget,advanceTarget} from './trenchnet.ts'
import {rank,MASS,SwarmPressure,PRESSURE} from './mass.ts'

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
for (const [index,line] of MASS.lines.entries()) {
  for (const r of [0,.5,.999]) {
    assert.ok(rank(index,false,0,()=>r).z <= line.z-39)
    assert.ok(rank(index,true,0,()=>r).z <= line.z-26)
  }
}
console.log('Fallback lane and escalating rank mix passed')

for (const fps of [20,30,60]) {
  let x=2,z=39.7
  for (let i=0;i<fps*20 && z>.73;i++) {
    const [a,b]=advanceTarget(x,z)
    const t=4.2/fps/Math.max(.55,Math.hypot(a-x,b-z))
    x+=(a-x)*t
    z+=(b-z)*t
    if(z>1) assert.ok(inNet(net,x,z))
  }
  assert.ok(z<=.73 && Math.abs(x-6)<.4)
  const pressure=new SwarmPressure()
  let waiting=3200
  for(let i=0;i<fps*18;i++) waiting-=pressure.take(1/fps,80,waiting,200,350)
  assert.equal(waiting,3200-PRESSURE.first)
  assert.equal(pressure.lull,0)
  const left=waiting
  for(let i=0;i<fps*25;i++) waiting-=pressure.take(1/fps,80,waiting,8,350)
  assert.ok(left-waiting>=30 && left-waiting<=32)
  assert.equal(pressure.surge,1)
  for(let i=0;i<fps*2;i++) waiting-=pressure.take(1/fps,80,waiting,8,350)
  assert.equal(pressure.surge,2)
  assert.ok(left-waiting>300)
  for(let i=0;i<fps*140;i++) waiting-=pressure.take(1/fps,80,waiting,5,350)
  assert.equal(waiting,0)
}
