// Level-of-detail checks (Step 25). node tools/blight/lod-shots.cjs [outDir] [tier]
// 1. pop test: one of the dead stands still while the camera backs away across the .lod and .far distances in
//    small steps; each step's picture is compared with the one before. A pop is a step whose change is far bigger
//    than its neighbours'. Done with the tier's cross-fade and without (?lodfade=0 is not a switch: the low tier
//    has no fade), and the worst step ratio is reported.
// 2. barrels near / mid / far, the crowd of impostors in the fields, draw calls with and without merging.
const { chromium } = require('playwright')
const { serve } = require('./serve.cjs')
const fs = require('fs')
const sharp = require('sharp') // tools/blight/node_modules (npm --prefix tools/blight install)
async function main(outDir = 'reference/blight/25', tier = 'high') {
  const srv = await serve()
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  fs.mkdirSync(outDir, { recursive: true })
  const errs = []
  let report = {}
  const open = async (q) => {
    const p = await b.newPage({ viewport: { width: 640, height: 360 } })
    p.on('pageerror', (e) => errs.push(String(e)))
    p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()) })
    await p.goto(`http://localhost:${srv.port}/?mode=blight&play&tier=${tier}&spot=shell&grade=0&bloom=0${q}`)
    await p.waitForFunction(() => window.blight?.world?.ready, null, { timeout: 300000 })
    await p.waitForTimeout(1500)
    return p
  }
  // --- 1. pop test: the camera holds still and the level is switched by moving the tier's distances, so the
  // only change on screen is the model. Frames are grabbed through the change; `spread` = the biggest single-frame
  // change / the whole change (1.0 = everything in one frame, a pop; a cross-fade spreads it, well under 1).
  for (const t of process.env.SKIP_POP ? [] : [tier, 'low']) {
    const p = await (async () => { const q = await b.newPage({ viewport: { width: 640, height: 360 } }); q.on('pageerror', (e) => errs.push(String(e))); await q.goto(`http://localhost:${srv.port}/?mode=blight&play&tier=${t}&spot=shell&grade=0&bloom=0`); await q.waitForFunction(() => window.blight?.world?.ready, null, { timeout: 300000 }); return q })()
    const info = await p.evaluate(() => {
      const w = window.blight.world
      w.player.pos.set(40, 0, 40) // the player's own body out of the way
      w.dead.forEach((x, i) => { if (i) x.c.root.visible = false })
      const d = w.dead[0]
      d.manual = true; d.pos.set(0, 0, -20); d.c.root.rotation.y = 0
      d.body.mixer.timeScale = 0 // hold the pose: only the level change moves pixels
      w.village.fires.update = () => {} // and hold the firelight
      w.spot = { id: 'pop', label: '', pos: [0, 1.2, -6], look: [0, 1.0, -20], fov: 22 }
      d.lodDist = [100, 200]
      return { lod: w.app.tier.lod, fade: w.app.tier.lodFade }
    })
    const grab = async () => sharp(await p.screenshot({ type: 'png', clip: { x: 240, y: 30, width: 160, height: 320 } })).removeAlpha().raw().toBuffer()
    const diff = (x, y) => { let s = 0; for (let k = 0; k < x.length; k++) s += Math.abs(x[k] - y[k]); return s / x.length }
    const runs = {}
    for (const [name, dist] of [['to-lod', [5, 200]], ['to-far', [3, 5]]]) {
      await p.waitForFunction(() => !window.blight.world.dead[0].lod.fading, null, { timeout: 60000 })
      await p.waitForTimeout(600)
      const frames = [await grab(), await grab()]
      const still = diff(frames[0], frames[1]) // animation/noise between two frames with no switch
      await p.evaluate((dist) => { window.blight.world.dead[0].lodDist = dist }, dist)
      for (let i = 0; i < 14; i++) frames.push(await grab())
      await p.waitForFunction(() => !window.blight.world.dead[0].lod.fading, null, { timeout: 60000 })
      frames.push(await grab())
      const steps = frames.slice(1).map((f, i) => diff(frames[i], f)).slice(1)
      const total = diff(frames[1], frames[frames.length - 1])
      runs[name] = { level: await p.evaluate(() => window.blight.world.dead[0].lod.level), still: +still.toFixed(3), total: +total.toFixed(3), biggestStep: +Math.max(...steps).toFixed(3), spread: +(Math.max(...steps) / total).toFixed(2) }
      fs.writeFileSync(`${outDir}/pop-${t}-${name}-before.png`, await sharp(frames[1], { raw: { width: 160, height: 320, channels: 3 } }).png().toBuffer())
      fs.writeFileSync(`${outDir}/pop-${t}-${name}-mid.png`, await sharp(frames[4], { raw: { width: 160, height: 320, channels: 3 } }).png().toBuffer())
      fs.writeFileSync(`${outDir}/pop-${t}-${name}-after.png`, await sharp(frames[frames.length - 1], { raw: { width: 160, height: 320, channels: 3 } }).png().toBuffer())
    }
    report[`pop-${t}`] = { fade: info.fade, lod: info.lod, ...runs }
    await p.close()
  }
  if (process.env.POP_ONLY) { await b.close(); srv.stop(); console.log(JSON.stringify(report, null, 1)); return }
  // --- 2. pictures and draw calls ---
  for (const [tag, q] of [['merged', '&crowd=160'], ['unmerged', '&merge=0']]) {
    const p = await open(q)
    const calls = []
    for (const [name, pos, look] of [['barrels', [-6, 1.5, -2.2], [-7.6, 0.6, -5.8]], ['square', [0, 1.7, 8], [0, 1.5, -8]], ['fields', [0, 6.5, -12.5], [0, 1, -70]]]) {
      if (tag === 'unmerged' && name === 'fields') continue
      await p.evaluate(([pos, look]) => { const w = window.blight.world; w.spot = { id: 'x', label: '', pos, look, fov: 55 } }, [pos, look])
      await p.waitForTimeout(1800)
      await p.waitForFunction(() => window.blight.world.dead.every((d) => !d.lod?.fading), null, { timeout: 120000 }) // a fade draws two levels
      calls.push([name, await p.evaluate(() => window.blight.stage.renderer.info.render.calls)])
      await p.screenshot({ path: `${outDir}/${name}-${tier}-${tag}.jpg`, type: 'jpeg', quality: 86 })
    }
    report[tag] = { calls, merge: await p.evaluate(() => window.blight.world.village.mergeReport), props: await p.evaluate(() => window.blight.world.village.props.length) }
    await p.close()
  }
  await b.close(); srv.stop()
  const file = `${outDir}/report.json`
  if (fs.existsSync(file)) report = { ...JSON.parse(fs.readFileSync(file, 'utf8')), ...report }
  fs.writeFileSync(file, JSON.stringify(report, null, 1))
  console.log(JSON.stringify(report, null, 1))
  if (errs.length) { console.error(errs.join('\n')); process.exit(1) }
}
main(...process.argv.slice(2))
