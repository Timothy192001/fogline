// npm run memcheck: enter Thornwick, play, leave; 5 times (CYCLES). Reads renderer.info.memory and Blighthold's
// own estimate each time, writes reference/blight/memory.json, fails if memory after leaving grows more than 10%
// from cycle 1 to the last cycle. PLAY_MS (default 20000) is how long each visit lasts. Needs `npm run build`.
const { chromium } = require('playwright')
const fs = require('fs')
const { serve } = require('./serve.cjs')
const CYCLES = Number(process.env.CYCLES || 5), PLAY = Number(process.env.PLAY_MS || 20000)
;(async () => {
  const srv = await serve()
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] })
  const p = await b.newPage({ viewport: { width: 844, height: 390 } })
  const errs = []
  p.on('pageerror', (e) => errs.push(String(e)))
  await p.goto(`http://localhost:${srv.port}/?mode=blight&memtest${process.env.QUERY || ""}`, { waitUntil: 'load' })
  await p.waitForFunction(() => window.blightReady === true, null, { timeout: 60000 })
  const read = () => p.evaluate(() => {
    if (window.gc) window.gc()
    const a = window.blight, m = a.stage.renderer.info.memory
    return { geometries: m.geometries, textures: m.textures, programs: a.stage.renderer.info.programs?.length ?? 0, heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1e6).toFixed(1) : null, estimateMB: a.world ? +(a.world.tracker.estimate().total / 1e6).toFixed(1) : null }
  })
  const before = await read()
  const cycles = []
  for (let i = 0; i < CYCLES; i++) {
    await p.evaluate(() => window.blight.enter())
    await p.waitForTimeout(PLAY)
    const inside = await read()
    await p.evaluate(() => window.blight.leave())
    await p.waitForTimeout(1500)
    const after = await read()
    cycles.push({ inside, after })
    console.log(`cycle ${i + 1}: inside ${JSON.stringify(inside)} | after leave ${JSON.stringify(after)}`)
  }
  await b.close(); srv.stop()
  const first = cycles[0].after, last = cycles[cycles.length - 1].after
  const fail = []
  for (const k of ['geometries', 'textures']) if (last[k] > Math.max(first[k] * 1.1, first[k] + 2)) fail.push(`${k} grew ${first[k]} -> ${last[k]}`)
  if (first.heapMB && last.heapMB > first.heapMB * 1.1 + 2) fail.push(`JS heap grew ${first.heapMB} -> ${last.heapMB} MB`)
  if (errs.length) fail.push('page errors: ' + errs.join(' / '))
  const out = { date: new Date().toISOString(), cycles: CYCLES, playMs: PLAY, before, cycles: cycles, ok: !fail.length, fail }
  fs.mkdirSync('reference/blight', { recursive: true })
  fs.writeFileSync('reference/blight/memory.json', JSON.stringify(out, null, 1))
  if (fail.length) { console.error('MEMCHECK FAILED: ' + fail.join('; ')); process.exit(1) }
  console.log(`memcheck ok: after leave ${JSON.stringify(first)} -> ${JSON.stringify(last)}`)
})()
