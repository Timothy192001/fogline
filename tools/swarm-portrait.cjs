// Run after build:swarm using the same Playwright install as tools/perf-check.cjs.
// Inspect each pooled WW model under the game lights, with a tight camera and no HUD.
const { chromium } = require('playwright')
const fs = require('node:fs')
const { preview } = require('vite')
const assert = require('node:assert/strict')

async function sample(browser, phone, url) {
  const viewport = phone ? {width:844,height:390} : {width:960,height:540}
  const page = await browser.newPage({viewport,hasTouch:phone,isMobile:phone})
  const errors = []
  page.on('pageerror',console.error)
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.goto(url+'?swarm',{waitUntil:'domcontentloaded',timeout:90000})
  page.on('console', m=>{if(m.type()==='error')console.log(m.text())})
  await page.getByRole('button',{name:'Hold the line',exact:true}).click({timeout:90000})
  await page.waitForFunction(()=>window.fogline?.mass?.ready && fogline.combat.vm.arms && fogline.started,null,{timeout:240000})
  const ids=await page.evaluate(()=>{
    const g=fogline
    g.stage.renderer.setAnimationLoop(null)
    window.cast=[...new Map(g.horde.all.filter(z=>z.c.meta.id.startsWith('zombie_ww_')).map(z=>[z.c.meta.id,z])).values()]
    return cast.map(z=>z.c.meta.id)
  })
  console.log(ids)
  assert.deepEqual([...ids].sort(),['zombie_ww_a','zombie_ww_b','zombie_ww_c'])
  for(const [i,id] of ids.entries()){
    for(const angle of [0,.55]){
      const info=await page.evaluate(({i,angle})=>{
        const g=fogline,{scene,camera,renderer}=g.stage
        for(const z of cast)z.c.root.visible=z===cast[i]
        const z=cast[i],c=z.c
        if(!angle){
          z.place(0,-4,0)
          z.body.mixer.update(.28)
        }
        for(const key of ['high','low','far']) for(const m of c.detail[key])m.visible=key==='high'
        if (!c.root.visible || !c.detail.high.some(m=>m.visible)) throw Error('Hidden portrait actor')
        c.root.updateMatrixWorld(true)
        const head=c.bones.get('Head'),p=head.getWorldPosition(z.pos.clone())
        camera.position.set(p.x+Math.sin(angle)*.58,p.y+.035,p.z+Math.cos(angle)*.58)
        camera.fov=33
        camera.lookAt(p.x,p.y+.02,p.z)
        camera.updateProjectionMatrix()
        renderer.render(scene,camera); window.portrait=renderer.domElement.toDataURL()
        return [p.toArray(),renderer.info.render.calls]
      },{i,angle})
      console.log(id,angle,info)
      fs.writeFileSync("shots/"+(phone?"phone-":"desktop-")+id+(angle?"-side":"-front")+".png",Buffer.from(await page.evaluate(()=>portrait.split(",")[1]),"base64"))
    }
  }
  assert.deepEqual(errors,[])
  await page.close()
}
async function main() {
  fs.mkdirSync('shots',{recursive:true})
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  try {
    const server=await preview({build:{outDir:process.env.PAGES_BASE?'dist':'dist-swarm'},preview:{host:'127.0.0.1',port:process.env.VIEWPORT==='desktop'?47853:47862}})
    try {
      for(const phone of (process.env.VIEWPORT==='desktop'?[false]:process.env.VIEWPORT==='phone'?[true]:[true,false])) await sample(browser,phone,server.resolvedUrls.local[0])
    } finally { server.httpServer.close() }
  } finally { await browser.close() }
}
main().catch(e=>{console.error(e);process.exitCode=1})