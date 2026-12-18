// Real browser inputs, no forceLive. Run against the Swarm preview or a Pages URL.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {preview}=require('vite')

async function run(browser,url,blocked){
  const page=await browser.newPage({viewport:{width:800,height:450}})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  if(blocked)await page.addInitScript(()=>{
    Element.prototype.requestPointerLock=()=>Promise.reject(new DOMException('Denied','NotAllowedError'))
  })
  await page.goto(url,{timeout:90000})
  await page.getByRole('button',{name:'Hold the line',exact:true}).click({timeout:90000})
  await page.waitForFunction(()=>window.fogline?.mass?.ready && fogline.started,null,{timeout:360000})
  const start=await page.evaluate(()=>{
    const g=fogline
    g.stage.renderer.setAnimationLoop(null)
    window.renderFrame=g.post.render.bind(g.post)
    g.clock.getDelta=()=>1/30
    window.step=n=>{
      g.post.render=()=>{}
      for(let i=0;i<n-1;i++)g.frame()
      g.post.render=renderFrame
      g.frame()
    }
    return [g.input.locked,!!document.pointerLockElement,g.input.touch,g.input.forceLive]
  })
  console.log('Launch',start)
  assert.deepEqual(start,[true,!blocked,false,false])
  const moved=await page.evaluate(()=>{
    const g=fogline
    step(40)
    const spots=g.mass.field.map(d=>[d,d.x,d.z])
    step(28)
    return spots.filter(([d,x,z])=>d.dying<0 && Math.hypot(d.x-x,d.z-z)>.35).length
  })
  console.log('Advancing',moved)
  assert.ok(moved>100)
  const before=await page.evaluate(()=>[fogline.player.pos.x,fogline.combat.vm.shots])
  await page.keyboard.down('d')
  await page.mouse.move(413,221)
  await page.mouse.down()
  const after=await page.evaluate(()=>{step(12);return [fogline.player.pos.x,fogline.combat.vm.shots]})
  await page.mouse.up()
  await page.keyboard.up('d')
  console.log('Strafe and shoot',before,after)
  assert.ok(after[0]>before[0]+.3 && after[1]>before[1])
  if(!blocked){
    await page.evaluate(()=>document.exitPointerLock())
    await page.waitForFunction(()=>!fogline.input.locked)
    const drift=await page.evaluate(()=>{
      const g=fogline, soldiers=g.squad.men.filter(s=>s.alive)
      const bones=soldiers.map(s=>s.c.bones.get('Head'))
      const pose=bones.map(b=>b.getWorldQuaternion(b.quaternion.clone()))
      const t=g.mass.elapsed
      let max=0
      g.post.render=()=>{}
      for(let i=0;i<300;i++){
        g.frame()
        bones.forEach((b,j)=>{max=Math.max(max,pose[j].angleTo(b.getWorldQuaternion(b.quaternion.clone())))})
      }
      g.post.render=renderFrame
      return [soldiers.length,g.mass.elapsed-t,max,document.querySelector('.hint').innerText]
    })
    console.log('Paused',drift)
    assert.ok(drift[0]>0 && drift[1]===0 && drift[2]<.001 && drift[3].includes('paused'))
    await page.mouse.click(391,203)
    await page.waitForFunction(()=>fogline.input.locked)
    assert.ok(await page.evaluate(()=>{const t=fogline.mass.elapsed;step(10);return fogline.mass.elapsed>t}))
  }
  assert.deepEqual(errors,[])
  await page.close()
  console.log('Desktop controls passed')
}
async function main(){
  const blocked=!!process.env.BLOCK_LOCK
  const server=process.argv[2]?null:await preview({build:{outDir:'dist-swarm'},preview:{host:'127.0.0.1',port:blocked?47830:47831}})
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']})
  try {await run(browser,process.argv[2]||server.resolvedUrls.local[0],blocked)}
  finally {await browser.close();server?.httpServer.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
