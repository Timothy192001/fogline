// Start `vite preview` on a free port for a test script (uses an already running one on PORT if given).
// Picks another port if the one tried is taken (vite exits) and waits up to 60 s for it to answer.
const { spawn } = require('child_process')
const http = require('http')
function up(port) { return new Promise((res) => { const r = http.get(`http://localhost:${port}/`, () => res(true)); r.on('error', () => res(false)) }) }
async function serve() {
  if (process.env.PORT && await up(process.env.PORT)) return { port: process.env.PORT, stop() {} }
  for (let attempt = 0; attempt < 5; attempt++) {
    const port = 47390 + Math.floor(Math.random() * 400)
    if (await up(port)) continue // someone else's server
    const p = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true, cwd: require('path').resolve(__dirname, '../..') })
    let dead = false
    p.on('exit', () => { dead = true })
    for (let i = 0; i < 240 && !dead && !(await up(port)); i++) await new Promise((r) => setTimeout(r, 250))
    if (dead || !(await up(port))) { try { process.kill(-p.pid) } catch {} continue }
    process.env.PORT = String(port)
    return { port, stop() { try { process.kill(-p.pid) } catch {} } }
  }
  throw new Error('serve: could not start vite preview')
}
module.exports = { serve }
