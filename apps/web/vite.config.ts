import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Relative base, so the build works at any path, including /planet-diary/ on GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [react()],
  worker: { format: 'es' },
  test: { include: ['test/**/*.test.ts'], testTimeout: 60000 },
})
