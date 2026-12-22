import path from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss()],
  optimizeDeps: { include: ['react-dom'] }, // PreviewTable uses createPortal from react-dom
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
})
