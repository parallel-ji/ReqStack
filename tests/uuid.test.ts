import { afterEach, expect, it, vi } from 'vitest'
import { newUuid } from '../apps/web/src/uuid'

afterEach(() => vi.unstubAllGlobals())

it('支持原生 randomUUID 时优先使用原生实现', () => {
  const id = crypto.randomUUID()
  const randomUUID = vi.fn(() => id)
  vi.stubGlobal('crypto', { randomUUID })
  expect(newUuid()).toBe(id)
  expect(randomUUID).toHaveBeenCalledOnce()
})

it('兼容路径保留前导零并设置 UUID v4 的版本位和变体位', () => {
  const getRandomValues = vi.fn((bytes: Uint8Array) => bytes.fill(0))
  vi.stubGlobal('crypto', { getRandomValues })
  expect(newUuid()).toBe('00000000-0000-4000-8000-000000000000')
  getRandomValues.mockImplementation((bytes) => bytes.fill(255))
  expect(newUuid()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff')
})
