import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
  ],
  // Same-origin /api in dev, like production on Vercel (not used until phases.md B4).
  server: {
    proxy: {
      '/api': 'http://localhost:5000',
    },
  },
})
