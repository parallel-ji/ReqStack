import { defineConfig } from 'vitest/config'
if (
  process.env.REQSTACK_TEST === '1' &&
  !/^\/reqstack_[a-z0-9_]*(?:test|verify)[a-z0-9_]*$/i.test(new URL(process.env.DATABASE_URL!).pathname)
) {
  throw new Error('数据库测试请显式指定独立的 reqstack_test 或 reqstack_verify 测试库')
}
export default defineConfig({
  test: {
    fileParallelism: process.env.REQSTACK_TEST !== '1',
    include: ['tests/*.test.ts'],
    testTimeout: 30000,
  },
})
