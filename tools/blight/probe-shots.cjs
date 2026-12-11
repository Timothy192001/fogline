// Light probe pictures and cost (Step 17): the hero in the open, under the shelter and by a brazier, with probes on
// and off. node tools/blight/probe-shots.cjs [outDir] [tier]
const { chromium } = require('playwright')
const { serve } = require('./serve.cjs')
const fs = require('fs')
const PLACES = { open: [0, -4], shelter: [-13, 5.6], brazier: [-5, 0.2] }
async function main(outDir = 'reference/blight/17', tier = 'high') {
  const srv = await serve()
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  fs.mkdirSync(outDir, { recursive: true })
  const errs = [], report = {}
  for (const probes of ['1', '0']) {
    const p = await b.newPage({ viewport: { width: 960, height: 540 } })
    p.on('pageerror', (e) => errs.push(String(e)))
    await p.goto(`http://localhost:${srv.port}/?mode=blight&play&tier=${tier}&spot=shell&probes=${probes}`)
    await p.waitForFunction(() => window.blight?.world?.ready, null, { timeout: 300000 })
    report[probes] = { info: await p.evaluate(() => window.blight.world.probeInfo) }
    for (const [name, [x, z]] of Object.entries(PLACES)) {
      await p.evaluate(([x, z]) => {
        const w = window.blight.world
        w.player.pos.set(x, 0, z)
        w.spot = { id: 'probe', label: '', pos: [x + 2.2, 1.7, z - 2.6], look: [x, 1.2, z] }
      }, [x, z])
      await p.waitForTimeout(1500)
      // frame time over 3 s (SwiftShader: compare on and off only)
      const ms = await p.evaluate(async () => { const a = window.blight; const f0 = a.frames; const t0 = performance.now(); await new Promise((r) => setTimeout(r, 3000)); return (performance.now() - t0) / Math.max(1, a.frames - f0) })
      report[probes][name] = Math.round(ms * 10) / 10
      await p.screenshot({ path: `${outDir}/${name}-${probes === '1' ? 'probes' : 'flat'}.jpg`, type: 'jpeg', quality: 85 })
    }
    await p.close()
  }
  await b.close(); srv.stop()
  console.log(JSON.stringify(report))
  if (errs.length) { console.error(errs.join('\n')); process.exit(1) }
}
main(...process.argv.slice(2))
