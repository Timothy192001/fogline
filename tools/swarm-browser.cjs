// Run after build:swarm using the same Playwright install as tools/perf-check.cjs.
// Serve only the local package from memory. Report cold response bodies, excluding headers.
const { chromium } = require('playwright')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')

async function sample(browser, phone) {
  const tag = phone ? 'phone' : 'desktop'
  const viewport = phone ? {width:844,height:390} : {width:1280,height:720}
  const page = await browser.newPage({viewport,hasTouch:phone,isMobile:phone})
  const errors = [], requests = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin !== 'https://swarm.test') return route.abort()
    const file = url.pathname.slice(1) || 'index.html'
    const local = path.resolve('dist-swarm',file)
    if (!fs.existsSync(local)) {
      errors.push('Missing '+file)
      return route.fulfill({status:404})
    }
    requests.push({file, bytes:fs.statSync(local).size})
    await route.fulfill({path:local})
  })
  await page.goto('https://swarm.test/',{waitUntil:'domcontentloaded',timeout:90000})
  await page.getByRole('button',{name:'Hold the line',exact:true}).click({timeout:90000})
  await page.waitForFunction(()=>window.fogline?.mass?.ready && fogline.combat.vm.arms && fogline.started,null,{timeout:120000})
  await page.evaluate(()=>{fogline.input.forceLive=true})
  await page.waitForFunction(()=>fogline.horde.aliveCount>0,null,{timeout:120000})
  await page.screenshot({path:'shots/swarm-'+tag+'.png',timeout:90000})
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
      firstPerson:!g.third.on, shots:g.combat.vm.shots, renderer:g.stage.renderer.getContext().getParameter(0x1F01)}
  })
  const bytes=requests.reduce((sum,r)=>sum+r.bytes,0)
  console.log(tag,stats,bytes,errors)
  fs.writeFileSync('shots/swarm-'+tag+'.json',JSON.stringify({stats,bytes,requests,errors},null,2))
  await page.close()
  assert.deepEqual(errors,[])
  assert.ok(stats.firstPerson && stats.shots && bytes<16e6)
}
async function main() {
  fs.mkdirSync('shots',{recursive:true})
  const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--enable-unsafe-swiftshader']})
  try {
    await sample(browser,false)
    await sample(browser,true)
  } finally { await browser.close() }
}
main().catch(e=>{console.error(e);process.exitCode=1})
