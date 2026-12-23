import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './', // relative paths so the app also works behind HA Ingress
  plugins: [react(), tailwindcss()],
  server: {
    // share pages are built by server.mjs from dist/, so they are proxied too
    proxy: { '/api': 'http://localhost:8099', '/shared': 'http://localhost:8099' },
  },
})
