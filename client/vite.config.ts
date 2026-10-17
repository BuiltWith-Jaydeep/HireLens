import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { fileURLToPath } from 'node:url'

// Rules shared with the server live outside client/ (phases.md B2).
const shared = fileURLToPath(new URL('../shared', import.meta.url))

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: { '@shared': shared },
    // shared/ has its own node_modules; the app must still use ONE copy of each.
    dedupe: ['zod', 'vitest'],
  },
  build: {
    rollupOptions: {
      output: {
        // Zod and src/zodSetup.ts in one chunk: the setup (no `new Function`
        // probe, for the strict CSP) then runs as soon as Zod loads, before any
        // other chunk builds a schema. In the main chunk it would run too late.
        manualChunks(id) {
          if (id.includes('/node_modules/zod/') || id.endsWith('zodSetup.ts')) return 'zod'
        },
      },
    },
  },
  // Same-origin /api in dev, like production on Vercel (not used until phases.md B4).
  server: {
    fs: { allow: ['.', shared] },
    proxy: {
      '/api': 'http://localhost:5000',
    },
  },
})
