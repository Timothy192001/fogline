// Run after build:swarm using the same Playwright install as tools/perf-check.cjs.
// Cold HTTP contexts against Vite preview. Resource Timing reports body and transfer bytes.
const { chromium } = require('playwright')
const fs = require('node:fs')
const { preview } = require('vite')
const assert = require('node:assert/strict')

async function sample(browser, phone, url) {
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
  await page.goto(url,{waitUntil:'domcontentloaded',timeout:90000})
  await page.getByRole('button',{name:'Hold the line',exact:true}).click({timeout:90000})
  await page.waitForFunction(()=>window.fogline?.mass?.ready && fogline.combat.vm.arms && fogline.started,null,{timeout:120000})
  assert.ok(await page.evaluate(()=>fogline.input.locked && !fogline.input.forceLive),'Launch must activate browser controls')
  await page.waitForFunction(()=>fogline.horde.aliveCount>0,null,{timeout:120000})
  await page.waitForFunction(()=>fogline.combat.vm.state==='ready' && fogline.combat.vm.gun.id==='mg',null,{timeout:90000})
  await page.screenshot({path:'shots/astra-'+tag+'.png',timeout:90000})
  const stats = await page.evaluate(async()=>{
    const g=window.fogline, times=[]
    g.input.holdKey('Mouse0',true)
    let prev=performance.now()
    const start=prev
    do {
      await new Promise(resolve=>requestAnimationFrame(resolve))
      const now=performance.now()
      times.push(now-prev)
      prev=now
    } while(prev-start<10000)
    g.input.holdKey('Mouse0',false)
    times.sort((a,b)=>a-b)
    return {fps:times.length*1000/(prev-start),p95ms:times[Math.floor(times.length*.95)],
      carrySpeed:g.carrySpeed, firstPerson:!g.third.on, shots:g.combat.vm.shots, frames:times.length, renderer:g.stage.renderer.getContext().getExtension('WEBGL_debug_renderer_info') ? g.stage.renderer.getContext().getParameter(0x9246) : 'unknown'}
  })
  const timing=await page.evaluate(()=>[...performance.getEntriesByType('navigation'),...performance.getEntriesByType('resource')]
    .filter(e=>e.name.startsWith(location.origin)).map(e=>({file:e.name.slice(location.origin.length),bytes:e.encodedBodySize,transfer:e.transferSize})))
  const bytes=timing.reduce((sum,r)=>sum+r.bytes,0)
  stats.transfer=timing.reduce((sum,r)=>sum+r.transfer,0)
  if (!phone) {
    // Render the live scene from a temporary camera on each side of the gun.
    // No HUD or changes to the gameplay camera. Keep the same materials and lights.
    const closeup=await page.evaluate(()=>{
      const {stage,combat:{vm}}=window.fogline
      const gun=vm.held.model.root, camera=vm.camera.clone(), r=stage.renderer
      const point=(x,y,z)=>gun.localToWorld(camera.position.clone().set(x,y,z))

      camera.fov=35
      camera.aspect=16/9
      camera.up.set(0,1,0).transformDirection(gun.matrixWorld)

      camera.updateProjectionMatrix()
      const target=r.getRenderTarget()
      r.setRenderTarget(null)
      const capture=(x,y,z)=>{
        camera.position.copy(point(x,y,z))
        camera.lookAt(point(0,-.055,-.109))
        r.autoClear=true
        r.render(stage.scene,stage.camera)
        r.autoClear=false
        r.clearDepth()
        r.render(vm.scene,camera)
        return r.domElement.toDataURL().split(',')[1]
      }
      const images=[capture(.595,-.167,-.224),capture(-.596,-.115,.047)]
      r.autoClear=true
      r.setRenderTarget(target)
      return images
    })
    fs.writeFileSync('shots/astra-phase3-hands-closeup.png',Buffer.from(closeup[0],'base64'))
    fs.writeFileSync('shots/astra-phase3-feed.png',Buffer.from(closeup[1],'base64'))
  }
  // Exercise the actual raycast, collision array and mesh removal after measuring combat.
  stats.breaches=await page.evaluate(()=>{
    const {horde,combat,stage}=window.fogline
    const yard=horde.yard
    return yard.openings.map(g=>{
      const origin=stage.camera.position.clone().set(2,1.44,g.z)
      const dir=origin.clone().set(1,0,0)
      const before=yard.solids.length
      for(let i=0;i<5;i++)combat.trace(origin,dir,4).breakBoard?.(1)
      return g.hp===0 && yard.solids.length===before-1 && !combat.trace(origin,dir,4).breakBoard
    })
  })
  console.log(tag,stats,bytes,errors)
  fs.writeFileSync('shots/astra-'+tag+'.json',JSON.stringify({stats,bytes,requests,timing,errors},null,2))
  await page.close()
  assert.deepEqual(errors,[])
  assert.deepEqual(stats.breaches,[true,true])
  assert.ok(stats.carrySpeed === 1 && stats.firstPerson && stats.shots && bytes<16e6)
}
async function main() {
  fs.mkdirSync('shots',{recursive:true})
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  try {
    const server=await preview({build:{outDir:'dist-swarm'},preview:{host:'127.0.0.1',port:47822}})
    try {
      for(const phone of (process.env.VIEWPORT==='desktop'?[false]:process.env.VIEWPORT==='phone'?[true]:[true,false])) await sample(browser,phone,server.resolvedUrls.local[0])
    } finally { server.httpServer.close() }
  } finally { await browser.close() }
}
main().catch(e=>{console.error(e);process.exitCode=1})
