import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The deploy script writes contract IDs to ../deployments; allow importing it.
  server: { fs: { allow: ['..'] } },
})
