import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
const native = !!process.env.VITE_NATIVE

/** Læ's and Tagsol's own addresses (`npm run build:lae`, `build:tagsol`): that page and no other, opened at the root. */
const alone = (page: string): Plugin => ({
  name: 'page-alone', enforce: 'post',
  generateBundle(_, bundle) { bundle[page].fileName = 'index.html' },
})

const PAGES: Record<string, string> = { main: 'index.html', map: 'map.html', ride: 'ride.html', lae: 'lae.html', tagsol: 'tagsol.html' }
const ALONE = ['lae', 'tagsol']

export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(ALONE.includes(mode) ? [alone(PAGES[mode])] : [])],
  // Five pages: the app (index.html), the flat map (map.html), the film's stage (ride.html, scripts/ride/film.mjs), Læ (lae.html) and Tagsol (tagsol.html).
  // The phone apps carry only the first, and bring their own data (scripts/native.mjs).
  build: { copyPublicDir: !native, rollupOptions: { input: ALONE.includes(mode) ? { [mode]: PAGES[mode] } : native ? { main: PAGES.main } : PAGES } },
  worker: { format: 'es' },
  server: {
    // Local-dev stand-in for the production /api/wind serverless function: forward
    // to MET Norway with the required User-Agent so dev behaves like prod.
    proxy: {
      '/api/wind': {
        target: 'https://api.met.no',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/wind/, '/weatherapi/locationforecast/2.0/compact'),
        headers: { 'User-Agent': 'cph-wind/1.0 (+https://github.com/djboy26/cph-wind)' },
      },
    },
  },
}))
