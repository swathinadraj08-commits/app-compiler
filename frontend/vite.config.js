import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/generate': 'http://localhost:3001',
      '/jobs': 'http://localhost:3001',
      '/health': 'http://localhost:3001',
      '/evaluate': 'http://localhost:3001',
    }
  }
})
