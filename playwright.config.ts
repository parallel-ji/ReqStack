import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests',
  testMatch: 'browser.spec.ts',
  use: { baseURL: 'http://127.0.0.1:3101' },
  webServer: {
    command:
      process.env.REQSTACK_TEST === '1' &&
      /\/reqstack_[a-z0-9_]*(?:test|verify)[a-z0-9_]*(?:\?|$)/i.test(process.env.DATABASE_URL ?? '')
        ? 'PORT=3101 node apps/api/dist/apps/api/src/main.js'
        : 'node docker/test.mjs serve',
    url: 'http://127.0.0.1:3101/',
    gracefulShutdown: { signal: 'SIGTERM', timeout: 15000 },
    reuseExistingServer: false,
    timeout: 90000,
  },
})
