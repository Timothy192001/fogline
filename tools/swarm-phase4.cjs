// Run after build:swarm using the same Playwright install as tools/perf-check.cjs.
// Cold HTTP contexts against Vite preview. Resource Timing reports body and transfer bytes.
const { chromium } = require('playwright')
const fs = require('node:fs')
const { preview } = require('vite')
const assert = require('node:assert/strict')

async function sample(browser, phone, url) {
  const prefix=process.env.BENCH?'shots/surge-':process.env.LIGHT?'shots/storm-':process.env.MAUL?'shots/maul-game-':'shots/astra-phase4-'
  const tag = phone ? 'phone' : 'desktop'
  const viewport = phone ? {width:844,height:390} : {width:1280,height:720}
  const page = await browser.newPage({viewport,hasTouch:phone,isMobile:phone})
  const errors = [], requests = []
  page.on('pageerror',console.error)
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('response', response => {
    if (!response.url().startsWith(url)) return
    const file = response.url().slice(url.length)
    if (!response.ok()) errors.push(file+' '+response.status())
    requests.push({file, bytes:Number(response.headers()['content-length']||0)})
  })
  await page.addInitScript(()=>performance.setResourceTimingBufferSize(2000))
  await page.goto(process.env.BENCH?url+'?swarm&bench':url,{waitUntil:'domcontentloaded',timeout:90000})
  await page.evaluate(() => {
    window.loadStages = []
    new MutationObserver(() => {
      const stage = document.querySelector('.front-film [role=status]')?.textContent
      if (stage && stage !== loadStages.at(-1)?.stage) loadStages.push({stage, playing:fogline.started, shots:fogline.combat.vm.shots})
    }).observe(document.body,{childList:true,subtree:true})
  })
  await page.getByRole('button',{name:'Hold the line',exact:true}).click({timeout:90000})
  await page.waitForFunction(()=>window.fogline?.mass?.ready && fogline.combat.vm.arms && fogline.started,null,{timeout:360000})
  if(process.env.BENCH)await page.waitForFunction(()=>document.querySelector('.eb-fps')?.textContent.includes('ms'),null,{timeout:90000})
  const stages = await page.evaluate(()=>window.loadStages)
  assert.ok(stages.length >= 4 && stages.every(s=>!s.playing && s.shots===0))
  assert.equal(await page.locator('.front-film').count(),0)
  assert.ok(await page.evaluate(()=>fogline.input.locked && !fogline.input.forceLive),'Launch must activate browser controls')
  // Run actual gameplay at fixed steps, drawing only the checkpoints.
  const front=await page.evaluate(testMaul=>{
    const g=window.fogline,r=g.stage.renderer
    r.setAnimationLoop(null)
    r.info.autoReset=false
    const render=g.post.render.bind(g.post)
    g.clock.getDelta=()=>1/30
    let volleys=0
    const fire=g.squad.onVolley
    g.squad.onVolley=(o,t)=>{volleys++;fire(o,t)}
    window.advance=(count,stop)=>{
      g.post.render=()=>{}
      for(let i=0;i<count&&!stop();i++)g.frame()
      g.post.render=render
      g.frame()
      const m=g.mass
      return {fallen:m.fallen.length,volleys,line:m.active,seconds:m.elapsed,breaches:m.inside,field:m.field.length,
        runners:m.field.filter(d=>d.speed>3&&d.dying<0).length,full:g.horde.aliveCount,
        allies:g.squad.men.filter(s=>s.alive).length,shots:g.combat.vm.shots,
        arrived:g.squad.men.filter(s=>s.alive&&s.pos.z>39).length,hp:g.hp,over:g.over,retreat:g.withdrawing,pos:g.player.pos.toArray(),
        calls:r.info.render.calls,triangles:r.info.render.triangles,
        models:m.infantry.count,tier:g.perf.tier,textures:r.info.memory.textures,geometries:r.info.memory.geometries,
        heap:performance.memory?.usedJSHeapSize}
    }
    g.post.render=()=>{}
    for(let i=0;i<120 && (!g.mass.field.length || g.combat.vm.state!=="ready" || g.combat.vm.gun.id!=="mg");i++)g.frame()
    g.post.render=render
    if(testMaul)g.player.yaw=-.28 // Keep the opening burst off the incoming attacker.
    g.input.holdKey('Mouse0',true)
    const state=advance(157,()=>volleys>0 && g.mass.flash.live.some(f=>Math.abs(f.x)<1.9 && f.z<0))
    g.input.holdKey('Mouse0',false)
    if(testMaul)g.player.yaw=0
    return state
  },!!process.env.MAUL)
  assert.ok(front.fallen>0 && front.fallen<=144)
  console.log(tag,'front',front)
  await page.screenshot({path:prefix+tag+'.png',timeout:90000})
  if(process.env.LIGHT)await require('./swarm-light.cjs')(page,prefix,tag)
  if(process.env.MAUL)await require('./swarm-maul.cjs')(page,phone)
  const breach=await page.evaluate(()=>advance(1500,()=>fogline.mass.active>0||fogline.over))
  console.log('breach',breach)
  await page.screenshot({path:prefix+'order-'+tag+'.png',timeout:90000})
  const rear=await page.evaluate(phone=>{
    const g=fogline
    let release=()=>{}
    if(phone) {
      const target=g.stage.renderer.domElement
      const send=(type,y)=>target.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,changedTouches:[new Touch({identifier:33,target,clientX:118,clientY:y})]}))
      send('touchstart',260);send('touchmove',327);release=()=>send('touchend',327)
    }else g.input.holdKey('KeyS',true)
    const state=advance(780,()=>!g.withdrawing||g.over)
    const held=advance(22,()=>false)
    if(held.pos[2]>40 || held.pos[1]<-.8)throw Error('Overshot the firing step')
    g.input.holdKey('KeyS',false)
    release()
    if(state.retreat || state.over)return state
    return advance(126,()=>false)
  },phone)
  console.log('rear',rear)
  await page.screenshot({path:prefix+'retreat-'+tag+'.png',timeout:90000})
  const counter = await page.evaluate(phone => {
    const g=fogline, m=g.mass
    const lull=advance(2100,()=>m.pressure.lull>0 || g.over)
    const waiting=m.waiting, shots=m.coverShots
    const target=g.stage.renderer.domElement
    const send=(type,y)=>target.dispatchEvent(new TouchEvent(type,{bubbles:true,cancelable:true,changedTouches:[new Touch({identifier:44,target,clientX:118,clientY:y})]}))
    if (phone) { send('touchstart',300); send('touchmove',225) }
    else g.input.holdKey('KeyW',true)
    // The squad should pass through the cut before returning to their firing positions.
    const moving=advance(180,()=>g.squad.men.some(s=>s.alive && s.pos.z>10 && s.pos.z<30))
    const inCut=g.squad.men.some(s=>s.alive && s.pos.z>10 && s.pos.z<30)
    const front=advance(660,()=>m.active===0 || g.over)
    const covering=m.coverShots-shots
    const held=advance(22,()=>false)
    if (phone) send('touchend',225)
    else g.input.holdKey('KeyW',false)
    const trickle=waiting-m.waiting
    const next=advance(1050,()=>m.pressure.surge>=2 || g.over)
    const back=g.squad.men.filter(s=>s.alive && s.pos.z<1).length
    return {lull,moving,inCut,covering,back,front,held,trickle,next,surge:m.pressure.surge}
  },phone)
  assert.ok(counter.inCut && counter.moving.line===1 && counter.covering>0 && counter.back>0)
  assert.ok(counter.front.line===0 && counter.held.pos[2]<1 && counter.held.pos[1]>-.8)
  assert.ok(counter.trickle>0 && counter.trickle<35 && counter.surge===2 && counter.next.field>150 && !counter.next.over)
  // End the run by jumping off the north lip. Exercise actual input edges and
  // the live frame loop, including vault selection and joystick cancellation.
  const jump=await page.evaluate(phone=>{
    const g=fogline,p=g.player
    g.post.render=()=>{}
    p.spawn(10,-1.45,0)
    const tick=n=>{for(let i=0;i<n;i++)g.frame()}
    tick(3)
    const start=p.pos.y
    const stick=g.stage.renderer.domElement
    const send=(target,type,id,x,y)=>target.dispatchEvent(new TouchEvent('touch'+type,{bubbles:true,cancelable:true,changedTouches:[new Touch({identifier:id,target,clientX:x,clientY:y})]}))
    const jump=document.querySelector('[data-btn=jump]')
    if(phone){
      send(stick,'start',66,100,225);send(stick,'move',66,100,300)
      send(jump,'start',67,740,270);send(jump,'end',67,740,270)
    }else {g.input.holdKey('KeyS',true);window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',bubbles:true}))}
    tick(7)
    const peak=p.pos.y
    if(phone)send(stick,'end',66,100,300)
    else {g.input.holdKey('KeyS',false);window.dispatchEvent(new KeyboardEvent('keyup',{code:'Space',bubbles:true}))}
    tick(30)
    const at=p.pos.toArray()
    if(phone){send(stick,'start',66,110,250);send(stick,'move',66,175,250)}
    else g.input.holdKey('KeyD',true)
    tick(14)
    return {start,peak,at,end:p.pos.toArray()}
  },phone)
  assert.ok(jump.peak>jump.start+.2 && jump.at[1]<-.6 && jump.end[0]-jump.at[0]>1,JSON.stringify(jump))
  if(process.env.BENCH) {
    const iron=await page.evaluate(()=>{
      const {combat,stage}=fogline, imp=combat.impacts
      const at=stage.camera.position.clone(), n=at.clone().set(0,0,1)
      at.z-=2
      imp.strikeIron(at,n,n.clone().set(.7,0,-.7).normalize())
      imp.update(1/30)
      const count=imp.sparks.count
      stage.renderer.render(stage.scene,stage.camera)
      for(let i=0;i<15;i++)imp.update(1/30)
      return [count,imp.sparks.count]
    })
    assert.ok(iron[0]>0 && iron[1]===0)
    console.log('second surge',counter.next)
    assert.ok(counter.next.models<=40 && counter.next.tier==='medium')
  }
  const stats={front,breach,rear,counter,jump}
  const timing=await page.evaluate(()=>[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')]
    .filter(e=>e.name.startsWith(location.origin)).map(e=>({file:e.name.slice(location.origin.length),bytes:e.encodedBodySize,transfer:e.transferSize})))
  const bytes=timing.reduce((sum,r)=>sum+r.bytes,0)
  stats.transfer=timing.reduce((sum,r)=>sum+r.transfer,0)
  console.log(tag,stats,bytes,errors)
  fs.writeFileSync(prefix+tag+'.json',JSON.stringify({stats,bytes,requests,timing,errors},null,2))
  await page.close()
  assert.deepEqual(errors,[])
  assert.ok(front.volleys>0 && front.field>100 && front.runners>0 && front.shots && breach.hp>0 && rear.hp>0 && rear.arrived && breach.retreat && rear.line===1 && rear.pos[2]>39 && !rear.retreat && !rear.over)
  assert.ok(stats.transfer<15e6)
}
async function main() {
  fs.mkdirSync('shots',{recursive:true})
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  try {
    const server=await preview({build:{outDir:'dist-swarm'},preview:{host:'127.0.0.1',port:process.env.VIEWPORT==='desktop'?47824:47825}})
    try {
      for(const phone of (process.env.VIEWPORT==='desktop'?[false]:process.env.VIEWPORT==='phone'?[true]:[true,false])) await sample(browser,phone,server.resolvedUrls.local[0])
    } finally { server.httpServer.close() }
  } finally { await browser.close() }
}
main().catch(e=>{console.error(e);process.exitCode=1})
