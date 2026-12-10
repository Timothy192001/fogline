import { defineConfig } from 'vite'

// `./` keeps a build served from a host root working (local `npm start`, Netlify).
// GitHub Pages serves this repo at /fogline/. The Pages workflow sets
// PAGES_BASE from actions/configure-pages (example: "/fogline") so the
// built script, style, and manifest URLs are rooted there.
function siteBase(): string {
  const raw = process.env.PAGES_BASE?.trim() ?? ''
  if (raw === '' || raw === '/' || raw === '.' || raw === './') return './'
  const withSlash = raw.endsWith('/') ? raw : `${raw}/`
  return withSlash.startsWith('/') ? withSlash : `/${withSlash}`
}

export default defineConfig({
  base: siteBase(),
  server: { host: '0.0.0.0', port: 47330, strictPort: true },
  preview: { host: '0.0.0.0', port: 47330, strictPort: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
})
