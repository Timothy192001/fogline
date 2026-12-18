// Offline simulation with real GLBs and animations. Canvas and image decoding are stubs.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import * as THREE from 'three'
import { ViewModel } from '../src/game/viewmodel.ts'
import { SWARM_HMG } from '../src/game/rules/swarm.ts'
import { loadCharacter } from '../src/engine/character.ts'

globalThis.location = new URL('https://local.test/?test&swarm')
globalThis.self = globalThis
const ctx = new Proxy({}, {get: () => () => ctx})
globalThis.document = {baseURI:location.href, createElement:()=>({getContext:()=>ctx})}
globalThis.createImageBitmap = async () => ({width:512,height:512,close(){}})
globalThis.Image = class {height=1; set src(value){queueMicrotask(()=>this.onload())}}
globalThis.ProgressEvent = class {}
const nativeFetch = fetch
globalThis.fetch = async url => {
  const u = new URL(url.url || url, location)
  if (u.protocol === 'blob:') return nativeFetch(url)
  assert.equal(u.origin,location.origin)
  return new Response(fs.readFileSync((process.argv.includes('--packed') ? 'dist-swarm' : 'public')+u.pathname))
}
const vm = new ViewModel({shot(){},sound(){}})
vm.useArms(await loadCharacter('models/fp_arms.json'))
vm.issue('mg', SWARM_HMG)
vm.unlock('mg')
vm.switchTo('mg')
const cam = new THREE.PerspectiveCamera()
function tick(frames) {
  for (let i=0;i<frames;i++) {
    vm.update(1/60,0,0,cam)
    vm.scene.updateMatrixWorld()
    vm.scene.traverseVisible(o=>assert.ok(o.matrixWorld.elements.every(Number.isFinite)))
  }
}
tick(90)
assert.equal(vm.ammo,250)
const {support,triggerHand}=vm.held.model.parts
for(const hand of [support,triggerHand]){
  const digits=hand.children.filter(o=>o.morphTargetInfluences?.length)
  assert.equal(digits.length,5)
  for(const mesh of digits){
    const g=mesh.geometry
    for(const a of [g.attributes.position,g.attributes.normal,...g.morphAttributes.position]){
      assert.ok(a.array.every(Number.isFinite))
    }
  }
}
const pull=triggerHand.getObjectByName('index').morphTargetInfluences
const release=support.getObjectByName('support0').morphTargetInfluences
vm.inspect()
tick(30)
vm.aiming=true
tick(30)
assert.ok(vm.ads>0.99)
vm.trigger(true,true)
tick(1)
assert.ok(pull[0]>0)
tick(14)
assert.equal(pull[0],0)
assert.equal(vm.ammo,249)
vm.aiming=false
vm.reload()
tick(72)
assert.equal(release[0],1)
tick(258)
assert.equal(release[0],0)
assert.equal(vm.ammo,250)
assert.equal(vm.state,'ready')
let triangles=0
vm.scene.traverseVisible(o=>{if(o.isMesh) triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3})
console.log('HMG + arms visible triangles',triangles)
const { Zombie } = await import('../src/game/zombie.ts')
for(const variant of ['a','b','c']){
  const z=await Zombie.load('zombie_ww_'+variant,'shambler')
  await z.c.detail.loaded
  z.place(-2,-6,0)
  assert.ok(z.crawlClip && z.c.detail.low.length && z.c.detail.far.length)
  const dir=new THREE.Vector3(0,0,-1)
  assert.equal(z.damage('head',240,dir,false).result,'head')
  assert.equal(z.c.root.userData.flesh.uGlint.value,0)
  z.place(0,-10,0)
  assert.equal(z.c.root.userData.flesh.uGlint.value,1)
}
console.log('Swarm smoke passed')
const { Horde } = await import('../src/game/waves.ts')
const horde = new Horde(new THREE.Scene(), {hit(){},bloodPool(){}})
horde.mass = true
await horde.preload()
await horde.warm(24)
assert.ok(horde.all.every(z => z.c.meta.id.startsWith('zombie_ww_')))
horde.startWave()
assert.equal(horde.aliveCount, 4)
assert.equal(horde.left, horde.queue.length + 4)
assert.ok(horde.all.filter(z=>z.alive).every(z=>z.pos.z<=-30))
const victim={pos:new THREE.Vector3(1,0,0),alive:true,hurt(){this.alive=false}}
assert.ok(horde.grab(1,-.6,victim))
assert.ok(!horde.grab(1,-.6,victim))
const attacker=horde.grapple.z
for(let i=0;i<10;i++)horde.biteDefender(attacker,1/30)
assert.ok(victim.alive)
for(let i=0;i<210 && horde.held(victim);i++)horde.biteDefender(attacker,1/30)
assert.ok(!victim.alive && !horde.held(victim) && !attacker.manual)
console.log('WW roster and opening count passed')

const { Input } = await import('../src/engine/input.ts')
globalThis.window = globalThis
globalThis.addEventListener = () => {}
globalThis.matchMedia = () => ({matches:false})
for (const [clientWidth,clientHeight] of [[667,375],[844,390]]) {
  const events={}
  const input=new Input({clientWidth,clientHeight,addEventListener:(name,fn)=>events[name]=fn},{querySelector:()=>null})
  const dispatch=(type,x,y)=>events[type]({preventDefault(){},changedTouches:[
    {identifier:0,clientX:90,clientY:y},{identifier:1,clientX:x,clientY:125}
  ]})
  dispatch('touchstart',370,240)
  dispatch('touchmove',371,237)
  assert.equal(input.read(1/30).moveY,0)
  dispatch('touchmove',401,184)
  input.touchFire=true
  const sample=input.read(1/30)
  assert.ok(sample.sprint && sample.moveY===1 && sample.lookYaw>0 && sample.fire)
  dispatch('touchcancel',401,184)
  assert.equal(input.read(1/30).moveY,0)
}
console.log('Landscape input simulation passed')

const soldier = await loadCharacter('models/soldier_1.json',{lod:true})
await soldier.detail.loaded
assert.ok(soldier.detail.far.length && soldier.detail.low.length)
assert.ok(triangles<45000)
const {settings,startFirstPersonSession,updateSettings}=await import('../src/engine/settings.ts')
let saved
globalThis.localStorage={setItem(key,v){saved=JSON.parse(v)}}
settings.view='shoulder'
startFirstPersonSession()
updateSettings({rain:false})
assert.equal(settings.view,'first')
assert.equal(saved.view,'shoulder')
console.log('Shared soldier and view preference passed')

// Constant mixer tracks must not accumulate the previous frame's breathing.
const {Body}=await import('../src/engine/body.ts')
const {breathe,GAIT}=await import('../src/engine/gait.ts')
const idle=new Body(soldier)
idle.play('Idle_Loop')
idle.update(1/30)
const chest=soldier.bones.get('spine_03')
const neutral=chest.quaternion.clone()
for(let i=0;i<300;i++){
  idle.update(0)
  breathe(idle,0)
  assert.ok(chest.quaternion.angleTo(neutral)<GAIT.breathAmp+.001)
}
console.log('Stationary soldier pose stable for 300 frames')
