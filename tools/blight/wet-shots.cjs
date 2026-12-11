// Reflection and wet pictures (Step 20): the sword beside a brazier, and a puddle between the camera and a brazier,
// dry and soaked. node tools/blight/wet-shots.cjs [outDir] [tier]
const { chromium } = require('playwright')
const { serve } = require('./serve.cjs')
const fs = require('fs')
async function main(outDir = 'reference/blight/20', tier = 'high') {
  const srv = await serve()
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  fs.mkdirSync(outDir, { recursive: true })
  const errs = []
  for (const wet of ['0', '1']) {
    const p = await b.newPage({ viewport: { width: 960, height: 540 } })
    p.on('pageerror', (e) => errs.push(String(e)))
    await p.goto(`http://localhost:${srv.port}/?mode=blight&play&tier=${tier}&spot=shell&wet=${wet}`)
    await p.waitForFunction(() => window.blight?.world?.ready, null, { timeout: 300000 })
    // puddle in front of a brazier
    await p.evaluate(() => { const w = window.blight.world; w.player.pos.set(9, 0, 9); w.spot = { id: 'puddle', label: '', pos: [-1.2, 1.3, 4.8], look: [-4.6, 0.2, -0.4] } })
    await p.waitForTimeout(2500)
    await p.screenshot({ path: `${outDir}/puddle-${tier}-wet${wet}.jpg`, type: 'jpeg', quality: 85 })
    if (wet === '0') {
      // the blade beside the brazier
      await p.evaluate(() => { const w = window.blight.world; w.player.pos.set(-4.4, 0, 0.5); w.player.yaw = Math.PI * 0.75 })
      await p.waitForTimeout(1500)
      await p.evaluate(() => {
        const w = window.blight.world, h = w.hero
        const mid = h.base.clone().lerp(h.tip, 0.55)
        w.spot = { id: 'blade', label: '', pos: [mid.x + 0.55, mid.y + 0.15, mid.z + 0.45], look: [mid.x, mid.y, mid.z], fov: 45 }
      })
      await p.waitForTimeout(1500)
      await p.screenshot({ path: `${outDir}/blade-${tier}.jpg`, type: 'jpeg', quality: 85 })
    }
    await p.close()
  }
  await b.close(); srv.stop()
  if (errs.length) { console.error(errs.join('\n')); process.exit(1) }
  console.log('ok')
}
main(...process.argv.slice(2))
