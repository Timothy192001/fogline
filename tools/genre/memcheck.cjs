#!/usr/bin/env node
// Genre plan Step C1.1: `npm run genre:memcheck`. Opens Holdfast, enters and leaves the world 5 times (CYCLES),
// reads renderer.info.memory after each leave and fails if geometries or textures end more than 2 above the count
// after the first leave. Writes reference/genre/memory.json. `--no-build` uses the dist/ that's there.
const { chromium } = require('playwright')
const { spawn, execSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const root = path.join(__dirname, '..', '..')
const CYCLES = Number(process.env.CYCLES || 5), PLAY = Number(process.env.PLAY_MS || 8000), PORT = 47346
;(async () => {
  if (!process.argv.includes('--no-build')) execSync('npx vite build --logLevel warn', { cwd: root, stdio: 'inherit' })
  const server = spawn(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'preview', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore' }) // node itself, so kill() stops the server
  process.on('exit', () => { try { server.kill() } catch { /* gone */ } })
  await new Promise((r) => setTimeout(r, 2500))
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc'] })
  const p = await b.newPage({ viewport: { width: 844, height: 390 } })
  const errs = []
  p.on('pageerror', (e) => errs.push(String(e)))
  await p.goto(`http://localhost:${PORT}/?mode=holdfast`)
  await p.waitForFunction(() => window.holdfastReady === true, null, { timeout: 120000 })
  const read = () => p.evaluate(() => { if (window.gc) window.gc(); const m = window.holdfast.stage.renderer.info.memory; return { geometries: m.geometries, textures: m.textures, nodes: document.querySelectorAll('#ui *').length } })
  const before = await read()
  const cycles = []
  for (let i = 0; i < CYCLES; i++) {
    await p.evaluate(() => window.holdfast.enter())
    await p.waitForFunction(() => window.holdfast.world?.ready, null, { timeout: 120000 })
    await p.waitForTimeout(PLAY)
    const inside = await read()
    await p.evaluate(() => window.holdfast.leave())
    await p.waitForTimeout(1200)
    const after = await read()
    cycles.push({ inside, after })
    console.log(`cycle ${i + 1}: inside ${JSON.stringify(inside)} | after leave ${JSON.stringify(after)}`)
  }
  await b.close()
  const first = cycles[0].after, last = cycles[cycles.length - 1].after
  const fail = []
  for (const k of ['geometries', 'textures', 'nodes']) if (Math.abs(last[k] - first[k]) > 2) fail.push(`${k} ${first[k]} -> ${last[k]}`)
  if (errs.length) fail.push('page errors: ' + errs.join(' / '))
  fs.writeFileSync(path.join(root, 'reference/genre/memory.json'), JSON.stringify({ date: new Date().toISOString(), cycles: CYCLES, playMs: PLAY, before, results: cycles, ok: !fail.length, fail }, null, 1) + '\n')
  if (fail.length) { console.error('genre memcheck FAILED: ' + fail.join('; ')); process.exit(1) }
  console.log(`genre memcheck ok: after leave ${JSON.stringify(first)} -> ${JSON.stringify(last)}`)
  process.exit(0)
})().catch((e) => { console.error(e); process.exit(1) })
