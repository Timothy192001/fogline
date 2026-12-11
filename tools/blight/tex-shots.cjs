// Texture set pictures (Step 24): the gate wall and mud by a torch, with the painted stand-ins (?tex=0), the
// KTX2 set, and the WebP fallback (?ktx=0), per tier; reports which folder/format loaded, load time, the
// upgrade on high (medium first, then high), GPU texture memory, and console errors.
// node tools/blight/tex-shots.cjs [outDir] [tiers comma list]
const { chromium } = require('playwright')
const { serve } = require('./serve.cjs')
const fs = require('fs')
async function main(outDir = 'reference/blight/24', tiers = 'medium,high') {
  const srv = await serve()
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  fs.mkdirSync(outDir, { recursive: true })
  const errs = [], report = {}
  for (const tier of tiers.split(',')) {
    for (const [tag, q] of [['painted', '&tex=0'], ['ktx2', ''], ['webp', '&ktx=0']]) {
      const p = await b.newPage({ viewport: { width: 960, height: 540 } })
      p.on('pageerror', (e) => errs.push(`${tier}/${tag}: ${e}`))
      p.on('console', (m) => { if (m.type() === 'error') errs.push(`${tier}/${tag}: ${m.text()}`) })
      await p.goto(`http://localhost:${srv.port}/?mode=blight&play&tier=${tier}&spot=shell${q}`)
      await p.waitForFunction(() => window.blight?.world?.ready, null, { timeout: 300000 })
      const first = await p.evaluate(() => window.blight.world.texInfo)
      if (tag !== 'painted' && tier !== 'low' && tier !== 'medium') {
        await p.waitForFunction(() => window.blight.world.texInfo?.tier === 'high', null, { timeout: 300000 })
      }
      // the wall by the left gate torch, mud in front
      await p.evaluate(() => { const w = window.blight.world; w.spot = { id: 'wall', label: '', pos: [-6.5, 1.5, -6.5], look: [-4.2, 1.0, -10.2], fov: 60 } })
      await p.waitForTimeout(2500)
      await p.screenshot({ path: `${outDir}/wall-${tier}-${tag}.jpg`, type: 'jpeg', quality: 88 })
      // the lean-to planks and barrels
      await p.evaluate(() => { const w = window.blight.world; w.spot = { id: 'shed', label: '', pos: [-9.5, 1.6, 1.5], look: [-13, 1.2, 6.5], fov: 60 } })
      await p.waitForTimeout(2000)
      await p.screenshot({ path: `${outDir}/shed-${tier}-${tag}.jpg`, type: 'jpeg', quality: 88 })
      report[`${tier}/${tag}`] = { first, final: await p.evaluate(() => window.blight.world.texInfo), gpuTexMB: await p.evaluate(() => +(window.blight.world.tracker.estimate().textures / 1e6).toFixed(1)) }
      await p.close()
    }
  }
  await b.close(); srv.stop()
  fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 1))
  console.log(JSON.stringify(report, null, 1))
  if (errs.length) { console.error(errs.join('\n')); process.exit(1) }
  console.log('ok')
}
main(...process.argv.slice(2))
