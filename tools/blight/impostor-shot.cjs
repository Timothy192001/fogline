// Impostor cards (Step 25.2) beside two real dead at the same distances, each card turned a different way, plus
// the crowd walking in the fields. node tools/blight/impostor-shot.cjs [outDir] [tier]
const { chromium } = require('playwright')
const { serve } = require('./serve.cjs')
async function main(outDir = 'reference/blight/25', tier = 'high') {
  const srv = await serve()
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const p = await b.newPage({ viewport: { width: 960, height: 540 } })
  const errs = []
  p.on('pageerror', (e) => errs.push(String(e)))
  await p.goto(`http://localhost:${srv.port}/?mode=blight&play&tier=${tier}&spot=shell&crowd=40`)
  await p.waitForFunction(() => window.blight?.world?.ready, null, { timeout: 300000 })
  await p.evaluate(() => {
    const w = window.blight.world
    w.crowd.walkers.forEach((k, i) => { k.x = -9 + (i % 8) * 2.6; k.z = -36 + Math.floor(i / 8) * 3.5; k.h = (i % 8) * Math.PI / 4; k.v = 0 })
    w.dead.forEach((d, i) => { d.manual = true; d.pos.set(-12, 0, -36 + 3.5 * i); d.c.root.rotation.y = 0; d.c.root.visible = i < 2 })
    w.player.pos.set(40, 0, 40)
    w.spot = { id: 'x', label: '', pos: [0, 2.2, -12.6], look: [0, 1, -34], fov: 40 }
  })
  await p.waitForTimeout(4000)
  await p.screenshot({ path: `${outDir}/impostors-${tier}.jpg`, type: 'jpeg', quality: 88 })
  await b.close(); srv.stop()
  if (errs.length) { console.error(errs.join('\n')); process.exit(1) }
  console.log('ok')
}
main(...process.argv.slice(2))
