import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
const native = !!process.env.VITE_NATIVE

export default defineConfig({
  plugins: [react()],
  // Four pages: the app (index.html), the flat map (map.html), the film's stage (ride.html, scripts/ride/film.mjs) and Læ (lae.html).
  // The phone apps carry only the first, and bring their own data (scripts/native.mjs).
  build: { copyPublicDir: !native, rollupOptions: { input: native ? { main: 'index.html' } : { main: 'index.html', map: 'map.html', ride: 'ride.html', lae: 'lae.html' } } },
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
})
