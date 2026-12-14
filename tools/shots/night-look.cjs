#!/usr/bin/env node
// Holdfast at night, the shots that are compared with the mood reference (reference/dense/): the edge of the wood
// with one of the dead standing in the dark, a big fire with the dead in front of it, and the yard.
//   node tools/shots/night-look.cjs <outDir> [port=47330] [tier=medium] [only=wood,fire] [hour=22]
// Needs `npx vite preview --port <port>` running on a fresh build.
const { chromium } = require('playwright')
const path = require('path')
const fs = require('fs')
const [out = 'shots', port = '47330', tier = 'medium', only = '', hour = '22'] = process.argv.slice(2)
fs.mkdirSync(out, { recursive: true })

const SHOTS = [
  // the wood: you at the town edge looking out, one of the dead 13 m off among the trunks
  { id: 'wood', js: `const w = genre.app.world; w.player.spawn(6, -86, 0.15); w.player.pitch = -0.04; const d = w.fight.dead.find((q) => q.hp > 0); d.x = 9.5; d.z = -97; d.homeX = d.x; d.homeZ = d.z; d.near = true` },
  // one of the dead close, in the light round you
  { id: 'dead', js: `const w = genre.app.world; w.player.spawn(6, -86, 0.15); w.player.pitch = 0.02; const d = w.fight.dead.find((q) => q.hp > 0); d.x = 6.2; d.z = -90.2; d.homeX = d.x; d.homeZ = d.z; d.near = true` },
  // a big blaze in the car park with the dead in front of it
  { id: 'fire', js: `const w = genre.app.world; w.player.spawn(-42, -33.5, 0.2); w.player.pitch = 0.1; w.fight.dead.filter((q) => q.hp > 0).slice(0, 4).forEach((d, i) => { d.x = -48 + i * 2.2; d.z = -39 + (i % 2) * 0.8; d.homeX = d.x; d.homeZ = d.z; d.near = true })` },
  // deep in the wood among the scanned rocks, logs and ferns
  { id: 'deep', js: `const w = genre.app.world; w.player.spawn(18, -104, 0.6); w.player.pitch = -0.12` },
  // the burning barrels at the gate, close
  { id: 'gate', js: `const w = genre.app.world; w.player.spawn(1.5, 23.5, 0); w.player.pitch = 0.05` },
  // down a street: the abandoned cars and the junk in the gutters (streetclutter.ts)
  { id: 'street', js: `const w = genre.app.world; w.player.spawn(-24, -12, 0); w.player.pitch = -0.03` },
  { id: 'cross', js: `const w = genre.app.world; w.player.spawn(25, 36, 1.2); w.player.pitch = -0.03` },
  // from the town's edge out over the wooded hills (terrain.ts)
  { id: 'hills', js: `const w = genre.app.world; w.player.spawn(-20, -92, 0.3); w.player.pitch = 0.08` },
  // aiming (survivor.ts aimArms): a handgun, then a rifle, held up
  { id: 'aim', js: `const w = genre.app.world; w.player.spawn(-24, -12, 0); w.player.pitch = -0.02; const sv = w.survivor; Object.defineProperty(sv, 'face', { get: () => w.player.yaw + Math.PI + 1.25, set() {}, configurable: true }); clearInterval(window.__aim); window.__aim = setInterval(() => { sv.gunId = 'pistol' }, 50)` },
  { id: 'aimrifle', js: `const w = genre.app.world; w.player.spawn(-24, -12, 0); w.player.pitch = -0.02; clearInterval(window.__aim); window.__aim = setInterval(() => { w.survivor.gunId = 'lever' }, 50)` },
  // the yard by the gate fires
  { id: 'yard', js: `const w = genre.app.world; w.player.spawn(2, 12, 0); w.player.pitch = -0.02` },
]
const SIZES = [{ id: 'pc', w: 1280, h: 720, mobile: false }, { id: 'phone', w: 430, h: 932, mobile: true }]

;(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  for (const sz of SIZES) {
    const ctx = await browser.newContext({ viewport: { width: sz.w, height: sz.h }, isMobile: sz.mobile, hasTouch: sz.mobile, deviceScaleFactor: 1 })
    await ctx.addInitScript(([q, d]) => { try { localStorage.setItem('fogline.settings.v1', JSON.stringify({ quality: q, daylight: d })) } catch { /* blocked */ } }, [tier, !!process.env.DAYLIGHT]) // DAYLIGHT=1: Settings > Daylight
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(String(e)))
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
    await page.goto(`http://127.0.0.1:${port}/?mode=holdfast&play&hour=${hour}`, { timeout: 90000 })
    await page.waitForFunction(() => window.genre && window.genre.ready, null, { timeout: 400000 })
    await page.waitForTimeout(3000)
    // hide the hint and buttons so the picture is the world
    await page.addStyleTag({ content: '.genre-hud, .genre-btn, button { visibility: hidden !important }' })
    for (const s of SHOTS) {
      if (only && !only.split(',').includes(s.id)) continue
      await page.evaluate(s.js)
      await page.waitForTimeout(5000)
      const file = path.join(out, `${s.id}-${sz.id}.jpg`)
      await page.screenshot({ path: file, quality: 88, type: 'jpeg' })
      const st = await page.evaluate(() => ({ ...window.genre.stats(), scans: window.genre.app.world.scans.stats() }))
      console.log(file, JSON.stringify(st))
    }
    if (errors.length) console.log('errors:', errors.slice(0, 5))
    await ctx.close()
  }
  await browser.close()
})()
