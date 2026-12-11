// Start `vite preview` on a free port for a test script (uses an already running one on PORT if given).
const { spawn } = require('child_process')
const http = require('http')
function up(port) { return new Promise((res) => { const r = http.get(`http://localhost:${port}/`, () => res(true)); r.on('error', () => res(false)) }) }
async function serve() {
  if (process.env.PORT && await up(process.env.PORT)) return { port: process.env.PORT, stop() {} }
  const port = 47390 + Math.floor(Math.random() * 50)
  const p = spawn('npx', ['vite', 'preview', '--port', String(port), '--strictPort'], { stdio: 'ignore', detached: true })
  for (let i = 0; i < 60 && !(await up(port)); i++) await new Promise((r) => setTimeout(r, 250))
  process.env.PORT = String(port)
  return { port, stop() { try { process.kill(-p.pid) } catch {} } }
}
module.exports = { serve }
