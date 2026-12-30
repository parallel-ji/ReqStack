import { defineConfig } from '@playwright/test'
const baseURL = 'http://127.0.0.1:4281'
export default defineConfig({
  testDir: 'tests',
  testMatch: 'admin-ui.spec.ts',
  timeout: 60000,
  workers: 2,
  use: {
    baseURL,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    reducedMotion: 'reduce',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'pnpm exec vite preview apps/web --host 127.0.0.1 --port 4281 --strictPort',
    url: baseURL,
  },
})
