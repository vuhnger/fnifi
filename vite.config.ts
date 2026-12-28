import { defineConfig } from 'vitest/config'

export default defineConfig({
  build: { assetsDir: 'build', target: 'es2022', chunkSizeWarningLimit: 1600 },
  server: {
    host: '127.0.0.1',
    proxy: { '/ws': { target: 'ws://127.0.0.1:8787', ws: true } },
  },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000, maxWorkers: process.env.CI ? '100%' : undefined },
})
