import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // In development the API runs on :8080 (npm run dev starts both).
  server: { proxy: { '/api': 'http://localhost:8080' } },
})
