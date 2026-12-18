// Run after build:swarm using the same Playwright install as tools/perf-check.cjs.
// Jump into each trench on the live map, test movement after landing, then inspect ten kills.
const { chromium } = require('playwright')
const fs = require('node:fs')
const { preview } = require('vite')
const assert = require('node:assert/strict')

async function sample(browser, phone, url) {
  const tag = phone ? 'phone' : 'desktop'
  const viewport = phone ? {width:844,height:390} : {width:960,height:540}
  const page = await browser.newPage({viewport,hasTouch:phone,isMobile:phone})
  const errors = []
  page.on('pageerror',console.error)
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(url+'?swarm',{waitUntil:'domcontentloaded',timeout:90000})
  page.on('console', m=>{if(m.type()==='error')console.log(m.text())})
  await page.evaluate(()=>{window.historyLog=[];new MutationObserver(()=>{
    const stage=document.querySelector('.front-film [role=status]')?.textContent
    if(stage && stage!==historyLog.at(-1)?.stage)historyLog.push({stage, time:fogline.time, shots:fogline.combat.vm.shots, playing:fogline.started})
  }).observe(document.body,{childList:true,subtree:true})})
  await page.getByRole('button',{name:'Hold the line',exact:true}).click({timeout:90000})
  await page.waitForFunction(()=>window.fogline?.mass?.ready && fogline.combat.vm.arms && fogline.started,null,{timeout:240000})
  const stages=await page.evaluate(()=>historyLog)
  assert.ok(await page.evaluate(()=>fogline.input.locked && !fogline.input.forceLive),'Launch must activate browser controls')
  console.log(stages)
  assert.ok(stages.length>=4 && stages.every(s=>!s.playing && s.shots===0))
  // Run actual gameplay at fixed steps, drawing only the checkpoints.
  const jumps=await page.evaluate(()=>{
    const g=fogline; g.stage.renderer.setAnimationLoop(null)
    const results=[]
    for (const [name,x,z,dx,dz] of [['front',10,-1.45,0,1],['deck',0,-1.45,0,1],['comm',-.2,12,1,0],['support',5,38.6,0,1],['back',-6,1.5,0,-1]]){
      const key=dx?'moveX':'moveY'
      let bad=0,ok=0,example
      for(let n=6;n<24;n++){
        const p=new g.player.constructor(g.world);p.swarm=true;p.spawn(x,z,0)
        const c={...g.input.read(1/30),moveX:0,moveY:0,lookYaw:0,lookPitch:0,jump:false}
        p.update(1/30,c)
        let high=p.pos.y
        for(let i=0;i<55;i++){c.jump=i===0;c[key]=i<n?(dx||-dz):0;p.update(1/30,c);high=Math.max(high,p.pos.y)}
        if(p.pos.y>-.55)continue
        c.jump=false;c.moveX=dz?1:0;c.moveY=dx?-1:0
        const at=p.pos.toArray()
        for(let i=0;i<11;i++)p.update(1/30,c)
        if(p.pos.distanceToSquared({x:at[0],y:at[1],z:at[2]})<.01){bad++;example??=[n,high,at]}else ok++
      }
      results.push({name,bad,ok,example})
    }
    return results
  })
  console.log('Jumps from the lip',jumps)
  assert.ok(jumps.every(j=>j.bad===0 && j.ok>0))
  // Isolate ten targets in two ranks on the actual terrain. Use the same
  // ray callback as the belt-fed gun, with a single hit per bullet.
  await page.evaluate(()=>{
    const g=fogline,m=g.mass,st=g.stage,cam=st.camera,r=st.renderer
    g.player.pos.set(0,.25,-2.5);g.player.pitch=-.31;g.player.applyCamera(cam,68)
    m.field.length=10
    m.field.forEach((d,i)=>Object.assign(d,{x:(i%5-2)*1.25,y:g.world.ground((i%5-2)*1.25,-6-Math.floor(i/5)*3),z:-6-Math.floor(i/5)*3,heading:0,scale:.95+(i%5)*.025,variant:i%3,dying:-1,entered:undefined}))
    window.picture=dt=>{
      m.draw(dt)
      const sizes=m.infantry.batches.map(parts=>parts[0].mesh.count)
      if(sizes.join()!=='4,3,3')throw Error('Unexpected rank sizes '+sizes)
      g.post.render(()=>r.render(st.scene,cam),0,()=>g.combat.vm.render(r,cam.aspect))
      return [m.infantry.count,m.fallen.length,m.fallenCards.mesh.count,m.deadCards.mesh.count]
    }
  })
  for(const [name,dt] of [['standing',0],['fall',.45],['down',4]]){
    const counts=await page.evaluate(dt=>{
      const g=fogline,m=g.mass,o=g.stage.camera.position
      if(dt===.45)for(const d of m.field)g.combat.crowd(o,o.clone().set(d.x,d.y+1,d.z).sub(o).normalize(),60,0)
      return picture(dt)
    },dt)
    console.log(name,counts)
    assert.deepEqual(counts,[10,dt===0?0:10,0,0])
    await page.screenshot({path:'shots/swarm-'+tag+'-'+name+'.png',timeout:90000})
  }
  assert.deepEqual(errors,[])
  await page.close()
}
async function main() {
  fs.mkdirSync('shots',{recursive:true})
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  try {
    const server=await preview({build:{outDir:process.env.PAGES_BASE?'dist':'dist-swarm'},preview:{host:'127.0.0.1',port:process.env.VIEWPORT==='desktop'?47853:47852}})
    try {
      for(const phone of (process.env.VIEWPORT==='desktop'?[false]:process.env.VIEWPORT==='phone'?[true]:[true,false])) await sample(browser,phone,server.resolvedUrls.local[0])
    } finally { server.httpServer.close() }
  } finally { await browser.close() }
}
main().catch(e=>{console.error(e);process.exitCode=1})