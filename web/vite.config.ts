import path from 'node:path'
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const root = fileURLToPath(new URL('.', import.meta.url))

// The build lands directly in the Go module so `go:embed` can pick it up.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(root, 'src') },
  },
  build: {
    outDir: path.resolve(root, '../internal/webui/dist'),
    emptyOutDir: false,
    chunkSizeWarningLimit: 1500,
  },
  server: {
    port: 5173,
    proxy: Object.fromEntries(
      ['/api', '/raw', '/p', '/d'].map((p) => [p, { target: 'http://localhost:8080', changeOrigin: true }]),
    ),
  },
})
