import { defineConfig } from 'vitest/config'
import { resolve } from 'path'

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/setupTests.ts'],
    include: ['functions/src/**/*.test.ts', 'src/**/*.test.tsx'],
    exclude: ['**/backup_*', '**/node_modules', '**/dist', '**/e2e/**'],
  },
})
