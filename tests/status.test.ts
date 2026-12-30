import { test, expect } from 'vitest'
import { tokenState, badgeStyle, colorFor, durationColor, httpColor, palette } from '../apps/web/src/status'
test('密钥在到期瞬间失效，停用优先，临界值为七天', () => {
  const now = Date.now()
  const at = (time: number, active = true) =>
    tokenState({ active, expiresAt: new Date(now + time).toISOString() }, now)
  expect(at(-1, false)).toBe('停用')
  expect(at(0)).toBe('已过期')
  expect(at(1)).toBe('即将过期')
  expect(at(7 * 86400000)).toBe('即将过期')
  expect(at(7 * 86400000 + 1)).toBe('正常')
})
test('日志分级与字典配色', () => {
  expect([200, 302, 400, 503].map(httpColor)).toEqual([
    palette.green,
    palette.blue,
    palette.orange,
    palette.red,
  ])
  expect([499, 500, 1499, 1500].map(durationColor)).toEqual([
    palette.gray,
    palette.orange,
    palette.orange,
    palette.red,
  ])
  expect(colorFor('PENDING', '#ffffff')).toBe('#ffffff')
  expect(colorFor('PENDING', '')).toBe(palette.orange)
  expect(badgeStyle('#ffffff').color).not.toBe('rgb(255,255,255)')
})
