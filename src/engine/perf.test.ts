import assert from 'node:assert/strict'
import { PerfGovernor } from './perf.ts'

Object.assign(globalThis,{window:{innerWidth:844,innerHeight:390,devicePixelRatio:3}})
const renderer={setPixelRatio(){},shadowMap:{}} as unknown as ConstructorParameters<typeof PerfGovernor>[0]
const g=new PerfGovernor(renderer,{swarm:true})
function run(fps:number,sec:number){
  for(let i=0;i<fps*sec;i++)g.frame(1/fps)
}
run(30,1)
assert.equal(g.rankLimit,Infinity)
run(30,6)
assert.equal(g.rankLimit,40)
assert.ok(g.shadowsDrawn)
run(60,3)
assert.equal(g.rankLimit,40)
run(60,6)
assert.equal(g.rankLimit,Infinity)
run(22,8)
assert.equal(g.rankLimit,32)
assert.equal(g.shadowsDrawn,false)
g.setMode('medium')
run(15,6)
assert.equal(g.rankLimit,Infinity)
assert.ok(g.shadowsDrawn)
assert.ok(Math.abs(g.fps-15)<.01)
