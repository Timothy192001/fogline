// Bake the village light probes in a headless browser and save them so phones skip the bake:
// node tools/blight/bake-probes.cjs  ->  public/blight/light/probes.json (then run tools/blight/manifest.mjs)
const { chromium } = require('playwright')
const { serve } = require('./serve.cjs')
const fs = require('fs')
;(async () => {
  const srv = await serve()
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const p = await b.newPage({ viewport: { width: 640, height: 360 } })
  const errs = []
  p.on('pageerror', (e) => errs.push(String(e)))
  await p.goto(`http://localhost:${srv.port}/?mode=blight&play&tier=medium&spot=shell&probes=bake`)
  await p.waitForFunction(() => window.blight?.world?.ready, null, { timeout: 600000 })
  const { data, info } = await p.evaluate(() => ({ data: window.blight.world.probes.data, info: window.blight.world.probeInfo }))
  fs.mkdirSync('public/blight/light', { recursive: true })
  fs.writeFileSync('public/blight/light/probes.json', JSON.stringify(data))
  console.log(`baked ${data.nx}x${data.nz} probes in ${info.ms} ms -> public/blight/light/probes.json (${fs.statSync('public/blight/light/probes.json').size} bytes)`)
  await b.close(); srv.stop()
  if (errs.length) { console.error(errs.join('\n')); process.exit(1) }
})()
