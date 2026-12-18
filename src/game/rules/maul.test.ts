import assert from 'node:assert/strict'
import { biteCycle, RELEASE, RESCUE, stumble } from './maul.ts'

assert.equal(RESCUE,2.1)
assert.ok(biteCycle(1.94).jaw>.95)
assert.ok(biteCycle(RESCUE).jaw<.12)
for(const fps of [20,30,60]){
  let clamps=0,held=false,missed=0
  for(let frame=0;frame<fps*RELEASE;frame++){
    const t=frame/fps
    const {clamp,jaw,pull,dive}=biteCycle(t)
    for(const v of [clamp,jaw,pull,dive,stumble(t,.31)])assert.ok(v>=0 && v<=1)
    if(clamp>.9 && !held){
      assert.ok(dive>.94 && jaw<.2)
      clamps++
    }
    held=clamp>.9
    if(stumble(t,.28)>.95)missed++
  }
  assert.equal(clamps,5)
  assert.ok(missed>0)
}
