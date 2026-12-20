import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  base: './', // relative paths so the app also works behind HA Ingress
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/api': 'http://localhost:8099',
      '/shared/api': { target: 'http://localhost:8099', rewrite: (p) => p.replace(/^\/shared/, '') },
    },
  },
})
