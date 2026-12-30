import { expect, it } from 'vitest'
import { reminders, missing } from '../packages/shared'
it('待办按上海自然日计算，优先计划日期', () => {
  const r = {
    lastFollowUpAt: '2026-12-10',
    status: 'IN_PROGRESS',
    isHeld: true,
    nextFollowUpAt: '2026-12-16',
    plannedOnlineDate: '2026-12-20',
    expectedOnlineDate: '2026-12-12',
  }
  const result = reminders(r, {}, '2026-12-17')
  expect(result.todos.sort()).toEqual(['claim', 'hold', 'missing', 'overdue', 'soon', 'stale'])
  expect(result.overdueDays).toBe(1)
  expect(reminders({ ...r, status: 'DONE' }, {}).todos).toEqual([])
  expect(missing({})).toContain('业务板块')
  expect(missing({})).not.toContain('原文')
})
