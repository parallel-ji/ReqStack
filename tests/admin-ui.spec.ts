import { test, expect, type Page } from '@playwright/test'
import { day, shift, states, priorities, Row } from '../packages/shared'
const paths = ['users', 'roles', 'domains', 'dict', 'tokens', 'logs', 'trash', 'config']
type AnalysisFixture = {
  detail?: () => Row
  progress?: () => Row
  onAnalyze?: () => void
  intake?: (body: Row) => Row
  batchFailure?: (body: Row) => string | undefined
  aiDisabled?: string
}
async function mock(page: Page, modelSearch = false, analysis?: AnalysisFixture) {
  const domains = [
    '资财税采购',
    '数据中台',
    '财务数字化',
    '主数据',
    'BI 报表',
    '系统运维迭代',
    '商场经营罗盘',
  ].map((name, i) => ({ name, id: String(i + 1), active: i !== 5 }))
  const roleCodes = [
    ['ADMIN'],
    ['OWNER', 'SUBMITTER'],
    ['SUBMITTER'],
    ['SUBMITTER'],
    ['SUBMITTER'],
    ['OWNER'],
    ['OWNER'],
    ['TEAM'],
    ['SUBMITTER'],
    ['SUBMITTER'],
    ['SUBMITTER'],
  ]
  const users = [
    '系统管理员',
    '林晓然',
    '周明',
    '张子岚',
    '刘畅',
    '陈诗雨',
    '王华',
    '产研成员',
    '成员九',
    '成员十',
    '成员十一',
  ].map((name, i) => ({
    id: String(i + 1),
    name,
    username: [
      'admin',
      'lin.xr',
      'zhou.ming',
      'zhang.zl',
      'liu.chang',
      'chen.sy',
      'wang.hua',
      'team.member',
      'member9',
      'member10',
      'member11',
    ][i],
    email: [
      'admin@example.com',
      'lin.xr@example.com',
      'zhou.ming@example.com',
      'zhang.zl@example.com',
      'liu.chang@example.com',
      'chen.sy@example.com',
      'wang.hua@example.com',
      'team.member@example.com',
      'member9@example.com',
      'member10@example.com',
      'member11@example.com',
    ][i],
    global: i === 0,
    active: i !== 4,
    roles: roleCodes[i],
    inactiveRoles: i === 7 ? ['LEGACY'] : [],
    canOwn: roleCodes[i].some((code) => ['ADMIN', 'OWNER', 'TEAM'].includes(code)),
    domains: [[], ['2', '3', '4', '5'], ['3'], [], [], ['1', '2'], ['1'], [], [], [], []][i],
  }))
  const roles: Row[] = [
    {
      code: 'ADMIN',
      name: '管理员',
      color: '#7952d4',
      sort: 10,
      active: true,
      builtin: true,
      permissions: ['admin', 'manage', 'submit'],
      userCount: 1,
      loginReferenced: false,
    },
    {
      code: 'OWNER',
      name: '负责人',
      color: '#3366dd',
      sort: 20,
      active: true,
      builtin: true,
      permissions: ['manage', 'submit'],
      userCount: 3,
      loginReferenced: false,
    },
    {
      code: 'SUBMITTER',
      name: '提报人',
      color: '#506b97',
      sort: 30,
      active: true,
      builtin: true,
      permissions: ['submit'],
      userCount: 2,
      loginReferenced: true,
    },
    {
      code: 'TEAM',
      name: '产研团队',
      color: '#07829a',
      sort: 40,
      active: true,
      builtin: true,
      permissions: ['submit', 'view_all', 'handle_own'],
      userCount: 1,
      loginReferenced: false,
    },
    {
      code: 'LEGACY',
      name: '历史角色',
      color: '#8a94a6',
      sort: 50,
      active: false,
      builtin: false,
      permissions: ['submit'],
      userCount: 1,
      loginReferenced: false,
    },
  ]
  const dict = Object.entries({
    status: states,
    priority: priorities,
    type: { T0: '新功能', T1: '数据报表' },
  }).flatMap(([kind, items]) =>
    Object.entries(items).map(([code, name], sort) => ({
      code,
      name,
      kind,
      sort,
      id: kind + sort,
      color: null,
      active: true,
    })),
  )
  const meta: Row = {
    users,
    roles,
    me: { ...users[0], admin: true, manager: true },
    ai: {
      autoAnalyze: false,
      ...(analysis?.aiDisabled ? { disabledReason: analysis.aiDisabled } : {}),
    },
    domains,
    dict,
    filters: [],
    tags: [{ id: '1', name: '重点项目', active: true }],
    config: { soon: 3, stale: 7 },
  }
  const time = (days: number) => new Date(Date.now() + days * 86400000).toISOString()
  const tokens = ['财务分析助手', 'BI 报表同步', '数据中台工单', '测试环境'].map((name, i) => ({
    id: String(i + 1),
    name,
    active: i !== 3,
    global: i === 0,
    domains: ['2', '3', '4'],
    scopes: ['read', 'create', 'analyze', 'attach'],
    expiresAt: time([30, 5, -2, -10][i]),
  }))
  const logs = [200, 201, 401, 404, 500, 304].map((status, i) => ({
    status,
    id: String(i),
    actor: i === 1 ? 'token:1' : 'user:2',
    method: ['GET', 'POST', 'PATCH', 'GET', 'DELETE', 'GET'][i],
    createdAt: time(0),
    path: '/api/v1/requirements/381/agent-results/26/adopt',
    duration: [26, 39, 525, 56, 1742, 31][i],
    requestId: 'bd69f244-a03b-4d54-820a-96bcfe5dc1c' + i,
  }))
  const row = {
    canManage: true,
    id: '5',
    title: '采购分析报表增加账期维度',
    reqNo: 'REQ-20261217-0001',
    status: 'PENDING',
    priority: 'P1',
    domainId: '1',
    ownerId: '2',
    gaps: [],
    moves: [],
    participants: [],
    tags: [],
    timeline: [],
    results: [],
    links: [],
    attachments: [],
    history: [],
    followUps: [],
    _count: { results: 1 },
    version: 3,
    createdAt: time(-3),
    updatedAt: time(0),
    deletedAt: time(-1),
    deletedBy: 'user:1',
  }
  const authProviders = [
    {
      id: '1',
      type: 'OIDC',
      name: '企业统一登录',
      enabled: true,
      sort: 10,
      config: {
        issuer: 'https://idp.example.com',
        clientId: 'reqstack',
        clientAuth: 'basic',
        scopes: ['openid', 'profile', 'email'],
        claimMapping: { subject: 'sub', name: 'name', email: 'email', username: 'preferred_username' },
        provisioning: {
          mode: 'bind',
          defaultRoles: ['SUBMITTER'],
          defaultDomains: [],
          allowedEmailDomains: [],
          allowUnverifiedEmail: false,
        },
      },
      secretConfigured: true,
      callbackUrl: 'https://reqstack.example.com/api/v1/auth/oauth/1/callback',
    },
  ]
  const aiSettings = {
    enabled: true,
    autoAnalyze: false,
    timeoutSeconds: 60,
    types: [
      { type: 'OPENAI', label: 'OpenAI 兼容', requiresSecret: false },
      { type: 'BAILIAN', label: '阿里云百炼', requiresSecret: true },
    ],
    providers: [
      {
        id: '1',
        type: 'BAILIAN',
        name: '默认百炼服务',
        enabled: true,
        config: {
          baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
          jsonMode: true,
        },
        secretConfigured: true,
      },
    ],
    secretsReady: true,
  }
  if (modelSearch) {
    aiSettings.providers.push({
      ...aiSettings.providers[0],
      id: '2',
      name: '自建网关',
      type: 'OPENAI',
      config: { baseUrl: 'https://llm.example.com/v1', jsonMode: true },
    })
    Object.assign(aiSettings, {
      models: [{ id: '1', providerId: '1', modelKey: 'deepseek-v3', name: '已登记型号', enabled: true }],
    })
  }
  let trashed = true
  let notifications: Row[] = [
    {
      id: '1',
      reqId: '5',
      reqNo: row.reqNo,
      title: row.title,
      actorName: '陈诗雨',
      occurredOn: '2026-12-20',
      snippet: '请确认时间',
      createdAt: time(-1),
      readAt: null,
    },
    {
      id: '2',
      reqId: '5',
      reqNo: row.reqNo,
      title: row.title,
      actorName: '林晓然',
      occurredOn: '2026-12-19',
      snippet: '已完成初步核对',
      createdAt: time(-2),
      readAt: time(-1),
    },
  ]
  const updates: Row[] = []
  await page.addInitScript(() => sessionStorage.setItem('token', 'ui-fixture'))
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname.replace('/api/v1/', '')
    let data: any
    if (req.method() === 'GET') {
      switch (path) {
        case 'meta':
          data = meta
          break
        case 'dashboard':
          data = {
            counts: { overdue: 1 },
            total: 1,
            pending: [{ ...row, status: 'IN_PROGRESS', overdueDays: 2, todos: ['overdue'] }],
            pendingCount: 1,
            activity: [],
            held: [],
          }
          break
        case 'admin/tokens':
          data = tokens
          break
        case 'admin/roles':
          data = meta.roles
          break
        case 'admin/logs':
          data = { items: logs, total: logs.length }
          break
        case 'admin/auth-settings':
          data = { localEnabled: true }
          break
        case 'admin/auth-providers':
          data = { types: ['OIDC', 'OAUTH2'], secretsReady: true, providers: authProviders }
          break
        case 'ai/settings':
          data = aiSettings
          break
        case 'notifications/count':
          data = { unread: notifications.filter((n) => !n.readAt).length }
          break
        case 'notifications': {
          const filter = url.searchParams.get('filter') || 'all',
            page = Number(url.searchParams.get('page') || 1),
            pageSize = Number(url.searchParams.get('pageSize') || 20),
            items = notifications.filter((n) => filter !== 'unread' || !n.readAt)
          data = {
            items: items.slice((page - 1) * pageSize, page * pageSize),
            total: items.length,
            unread: notifications.filter((n) => !n.readAt).length,
            page,
            pageSize,
          }
          break
        }
        case 'requirements': {
          const items = url.searchParams.get('view') === 'trash' && !trashed ? [] : [row]
          data = { items, total: items.length, page: 1, pageSize: 20 }
          break
        }
        case 'requirements/5/ai-actions':
          data = [
            {
              id: '22',
              state: 'PENDING',
              scene: 'internal',
              tool: 'prioritize',
              digest: 'test',
              expiresAt: time(1),
              payload: { key: 'priority', before: 'P2', value: 'P1', target: 'ReqStack' },
            },
          ]
          break
        case 'requirements/5':
          data = {
            ...row,
            timeline: [
              {
                id: '1',
                actorName: '陈诗雨',
                kind: 'progress',
                key: 'entry-1',
                date: '2026-12-20',
                label: '记录进展',
                content: '请确认时间',
                createdAt: time(-1),
              },
              {
                id: '2',
                actorName: '系统管理员',
                kind: 'status',
                key: 'event-2',
                date: '2026-12-19',
                label: '状态流转',
                content: '待跟进 → 跟进中',
                createdAt: time(-2),
              },
              {
                id: '3',
                actorName: '林舟',
                kind: 'progress',
                key: 'entry-3',
                date: '2026-12-18',
                label: '记录进展',
                content: '初次沟通范围',
                createdAt: time(-3),
              },
            ],
            results: [
              {
                id: 'a',
                analysisId: 'run',
                payload: { suggestedPriority: 'P0' },
                sourceVersion: 3,
                adopted: ['priority'],
                createdAt: time(-1),
              },
            ],
            ...(analysis?.detail?.() || {}),
          }
          break
        case 'requirements/5/ai-progress':
          data = analysis?.progress?.() ?? { aiState: (row as Row).aiState ?? 'IDLE', task: null }
          break
        default:
          throw new Error('未模拟 ' + path)
      }
    } else {
      let body: Row = {}
      try {
        body = req.postDataJSON() || {}
      } catch {
        body = {}
      }
      const batchFailure =
        path === 'admin/users/batch-roles' ? analysis?.batchFailure?.(body) : undefined
      if (batchFailure) {
        await route.fulfill({
          status: 400,
          json: { code: 'HTTP_400', message: batchFailure, data: null },
        })
        return
      }
      updates.push({ path, body })
      if (path === 'requirements/5/restore') trashed = false
      if (path === 'admin/config') meta.config = body
      if (path === 'admin/dict')
        Object.assign(
          meta.dict.find((d: Row) => d.id === body.id),
          body,
        )
      if (req.method() === 'DELETE' && path.startsWith('admin/users/')) {
        const uid = decodeURIComponent(path.split('/')[2])
        meta.users = meta.users.filter((u: Row) => u.id !== uid)
        data = true
      } else if (req.method() === 'DELETE' && path.startsWith('admin/roles/')) {
        const code = decodeURIComponent(path.split('/')[2])
        meta.roles = meta.roles.filter((r: Row) => r.code !== code)
        data = true
      } else if (path === 'admin/users/batch-roles') {
        const ids = new Set((body.ids as string[]) || []),
          targetRoles = new Set((body.roles as string[]) || []),
          activeCodes = new Set(
            (meta.roles as Row[]).filter((r) => r.active).map((r) => r.code as string),
          )
        let updated = 0,
          skipped = 0
        for (const user of meta.users as Row[]) {
          if (!ids.has(user.id)) continue
          const current = [...(user.roles || []), ...(user.inactiveRoles || [])]
          const next =
            body.operation === 'add'
              ? [...new Set([...current, ...targetRoles])]
              : body.operation === 'remove'
                ? current.filter((code: string) => !targetRoles.has(code))
                : [...targetRoles]
          if ([...current].sort().join(',') === [...next].sort().join(',')) {
            skipped++
            continue
          }
          updated++
          user.roles = next.filter((code: string) => activeCodes.has(code))
          user.inactiveRoles = next.filter((code: string) => !activeCodes.has(code))
          user.canOwn = user.roles.some((code: string) =>
            ['ADMIN', 'OWNER', 'TEAM'].includes(code),
          )
        }
        data = { updated, skipped }
      } else if (path === 'admin/roles') {
        if (body.code) {
          const index = meta.roles.findIndex((r: Row) => r.code === body.code)
          meta.roles[index] = { ...meta.roles[index], ...body }
          data = meta.roles[index]
        } else {
          data = {
            ...body,
            code: 'custom-role-' + (meta.roles.length + 1),
            builtin: false,
            userCount: 0,
            loginReferenced: false,
          }
          meta.roles.push(data)
        }
      } else if (path === 'notifications/read-all') {
        const unread = notifications.filter((n) => !n.readAt)
        unread.forEach((n) => {
          n.readAt = time(0)
        })
        data = { count: unread.length }
      } else if (path.startsWith('notifications/') && path.endsWith('/read')) {
        const id = path.split('/')[1],
          target = notifications.find((n) => n.id === id)
        if (target && !target.readAt) target.readAt = time(0)
        data = { id, readAt: target?.readAt || time(0) }
      } else if (path === 'requirements/intake-analysis') {
        data = analysis?.intake?.(body) ?? { fields: {}, analysis: {} }
      } else if (path === 'requirements') {
        data = { id: '5', reqNo: row.reqNo }
      } else if (path === 'requirements/5/follow-ups') {
        data = { ...row, version: row.version + 1, entryId: '10' }
      } else if (path === 'requirements/5/analyze') {
        analysis?.onAnalyze?.()
        data = { id: 'task-1', state: 'QUEUED' }
      } else data = path === 'admin/tokens' && !body.id ? { token: 'rs_test_only' } : true
    }
    await route.fulfill({ json: { code: 'OK', data } })
  })
  return updates
}
const open = async (page: Page, path: string) => {
  await page.goto('/' + path)
  await expect(page.locator('h1')).toBeVisible()
  await expect(page.locator('.admin-grid,.mobile-admin,.reminder-settings')).toBeVisible()
}
for (const width of [1440, 1280, 768, 390]) {
  test('管理页布局 ' + width, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await mock(page)
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    for (const path of paths) {
      await open(page, path)
      if (path === 'dict') await page.getByRole('tab', { name: /状态/ }).click()
      if (path === 'tokens')
        for (const value of ['正常', '即将过期', '已过期', '停用'])
          await expect(page.locator('.rs-status').getByText(value, { exact: true }).first()).toBeVisible()
      await page.waitForTimeout(260)
      expect(await page.evaluate(() => document.body.scrollWidth), path).toBeLessThanOrEqual(width)
      await page.screenshot({ path: 'output/playwright/admin/' + path + '-' + width + '.png' })
    }
    expect(errors).toEqual([])
  })
}
test('缺少 randomUUID 时可录入、编辑、记进展和导入，重试复用同一标识', async ({ page }) => {
  await mock(page, false, { detail: () => ({ canEdit: true, canProgress: true, canSeeInternal: true }) })
  // 回环地址通常属于安全上下文，显式模拟内网 HTTP 页面的浏览器能力。
  await page.addInitScript(() => Object.defineProperty(crypto, 'randomUUID', { value: undefined }))
  const keys: string[] = []
  page.on('request', (req) => {
    if (req.method() === 'POST' && /\/requirements(?:\/5\/follow-ups|\/batch)?$/.test(req.url()))
      keys.push(req.headers()['idempotency-key'])
  })
  await page.goto('/')
  await page.route('**/api/v1/requirements', (route) =>
    route.fulfill({ status: 503, json: { message: '请重试提交' } }), { times: 1 })
  await page.getByRole('button', { name: '新增需求' }).click()
  const modal = page.locator('.ant-modal:visible')
  await modal.locator('#title').fill('内网录入')
  const save = modal.getByRole('button', { name: '保存入池' })
  await save.click()
  await expect(page.getByText('请重试提交')).toBeVisible()
  await save.click()
  await expect(modal).toBeHidden()
  expect(keys).toHaveLength(2)
  expect(keys[0]).toBe(keys[1])

  await page.goto('/requirements/5')
  await page.locator('.detail').getByRole('button', { name: /编\s*辑/ }).click()
  await modal.locator('#title').fill('内网编辑')
  await modal.getByRole('button', { name: '保存修改' }).click()
  await expect(modal).toBeHidden()
  await page.getByRole('button', { name: '记进展', exact: true }).click()
  await page.getByLabel('进展内容').fill('已完成内网验证')
  await page.getByRole('button', { name: '保存进展' }).click()
  await expect(page.getByText('进展已记录')).toBeVisible()

  await page.goto('/all')
  await page.route('**/api/v1/requirements/import', (route) =>
    route.fulfill({ json: { data: [{ row: 2, item: { title: '内网导入' } }] } }),
  )
  await page.getByRole('button', { name: '批量导入' }).click()
  await modal.locator('input[type=file]').setInputFiles({
    name: '需求.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from('预检样例'),
  })
  await modal.getByRole('button', { name: '导入有效行（1）' }).click()
  await expect(modal).toBeHidden()
  expect(keys).toHaveLength(4)
  expect(new Set(keys).size).toBe(3)
  for (const key of keys) expect(key).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/)
})

test('新增需求标题必填，提报人默认当前登录用户', async ({ page }) => {
  const updates = await mock(page)
  await page.goto('/')
  await page.getByRole('button', { name: /新增需求/ }).click()
  const modal = page.locator('.ant-modal').filter({ hasText: '新增需求' })
  await expect(modal).toBeVisible()
  await expect(modal.getByText(/^(完整录入|快速录入)$/)).toHaveCount(0)
  await expect(modal.locator('.ant-form-item:visible label')).toHaveText([
    '需求标题',
    '提报账号',
    '需求提出人',
    '所属业务板块',
  ])
  for (const label of ['AI整理', '已有进展', '提醒我', '更多信息'])
    await expect(modal.getByRole('button', { name: new RegExp(label) })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
  for (const id of ['intake-original', 'intake-progress', 'intake-reminder', 'intake-details'])
    await expect(modal.locator('#' + id)).toBeHidden()
  const ai = modal.getByRole('button', { name: /AI整理/ })
  const title = modal.locator('#title')
  const rest = modal.locator('.intake-slots.intake-rest .intake-slot')
  await expect(rest).toHaveText([/已有进展/, /提醒我/, /更多信息/])
  const aiBox = (await ai.boundingBox())!
  const titleBox = (await title.boundingBox())!
  const restBox = (await rest.first().boundingBox())!
  expect(aiBox.y + aiBox.height).toBeLessThanOrEqual(titleBox.y)
  expect(titleBox.y + titleBox.height).toBeLessThanOrEqual(restBox.y)
  await ai.click()
  await expect(modal.locator('#intake-original')).toBeVisible()
  await expect(title).toBeVisible()
  const originalBox = (await modal.locator('#intake-original').boundingBox())!
  const expandedTitleBox = (await title.boundingBox())!
  expect(originalBox.y).toBeGreaterThan(aiBox.y + aiBox.height)
  expect(originalBox.y + originalBox.height).toBeLessThanOrEqual(expandedTitleBox.y + 1)
  await ai.click()
  await expect(modal.locator('#intake-original')).toBeHidden()
  const submitter = modal.locator('.ant-form-item').filter({ hasText: '提报账号' })
  await expect(submitter.locator('.ant-select-selection-item')).toHaveText('系统管理员')
  await expect(modal.locator('#submitterName')).toHaveValue('系统管理员')
  await expect(modal.getByRole('button', { name: '添加附件' })).toBeVisible()
  await modal.screenshot({ path: 'output/playwright/intake-desktop.png', animations: 'disabled' })
  await modal.getByRole('button', { name: '保存入池' }).click()
  await expect(modal.getByText('请填写需求标题')).toBeVisible()
  await modal.locator('#title').fill('默认提报人验证')
  await modal.getByRole('button', { name: /保存入池/ }).click()
  await expect.poll(() => updates.some((u) => u.path === 'requirements')).toBeTruthy()
  const created = updates.find((u) => u.path === 'requirements')!
  expect(created.body).toMatchObject({
    title: '默认提报人验证',
    submitterId: '1',
    submitterName: '系统管理员',
  })
  expect(created.body).not.toHaveProperty('originalContent')
})
test('新增需求按用途分组，滚动长表单时保留附件和保存操作', async ({ page }) => {
  await mock(page)
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/')
  await page.getByRole('button', { name: '新增需求' }).click()
  const modal = page.locator('.intake-modal')
  await expect(modal.locator('#title')).toBeVisible()
  await modal.getByRole('button', { name: /更多信息/ }).click()
  const details = modal.locator('#intake-details')
  await expect(details.getByRole('heading')).toHaveText(['需求信息', '跟进安排', '补充说明'])
  await expect(details.locator('.ant-form-item-label label')).toHaveText([
    '需求类型',
    '优先级',
    '期望上线日期',
    '标签',
    '负责人',
    '协同人',
    '风险等级',
    '风险说明',
    '整理描述',
    '业务目标',
    '备注',
  ])
  const body = modal.locator('.ant-modal-body')
  const footer = modal.locator('.ant-modal-footer')
  await expect(footer).toBeInViewport({ ratio: 1 })
  // 等待弹窗的缩放动画结束，再比较滚动前后的底栏位置。
  await modal.evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((animation) => animation.finished))
  })
  const top = (await footer.boundingBox())!.y
  await body.evaluate((el) => {
    el.scrollTop = el.scrollHeight
  })
  expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
  expect((await footer.boundingBox())!.y).toBeCloseTo(top, 0)
  await expect(footer.getByRole('button', { name: '添加附件' })).toBeInViewport()
  await expect(footer.getByRole('button', { name: '保存入池' })).toBeInViewport()
  await modal.screenshot({ path: 'output/playwright/intake-groups.png', animations: 'disabled' })
  await page.setViewportSize({ width: 1440, height: 1750 })
  await modal.screenshot({ path: 'output/playwright/intake-expanded.png', animations: 'disabled' })
})
test('手机代录切换账号、手填姓名和清空回退，折叠不丢失草稿', async ({ page }) => {
  const updates = await mock(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: '新增需求' }).click()
  const modal = page.locator('.ant-modal')
  const name = modal.locator('#submitterName')
  const account = modal.locator('.ant-form-item').filter({ hasText: '提报账号' })
  await modal.locator('#title').fill('草稿内容')
  await modal.getByRole('button', { name: /AI整理/ }).click()
  await modal.getByPlaceholder(/粘贴聊天/).fill('代录测试原文')
  await name.fill('无账号同事')
  await expect(account.locator('.ant-select-selection-item')).toHaveText('系统管理员')
  await modal.screenshot({ path: 'output/playwright/intake-mobile.png', animations: 'disabled' })
  await account.locator('.ant-select').click()
  await page.locator('.ant-select-item-option').filter({ hasText: '林晓然' }).click()
  await expect(name).toHaveValue('林晓然')
  await name.fill('  ')
  await expect(name).toHaveAttribute('placeholder', '留空时使用林晓然')
  await expect(account.locator('.ant-select-selection-item')).toHaveText('林晓然')
  await modal.getByRole('button', { name: /已有进展/ }).click()
  await modal.getByLabel('进展内容').fill('已确认需求范围')
  await modal.getByRole('button', { name: /已有进展/ }).click()
  await modal.getByRole('button', { name: /已有进展/ }).click()
  await expect(modal.getByLabel('进展内容')).toHaveValue('已确认需求范围')
  await modal.getByRole('button', { name: /提醒我/ }).click()
  await modal.getByLabel('下一步内容').fill('确认排期')
  await modal.getByRole('button', { name: /明\s*天/ }).click()
  await expect(modal.locator('#nextFollowUpAt')).toHaveValue(shift(1))
  await modal.getByRole('button', { name: /提醒我/ }).click()
  await modal.getByRole('button', { name: /提醒我/ }).click()
  await expect(modal.getByLabel('下一步内容')).toHaveValue('确认排期')
  await expect(modal.locator('#nextFollowUpAt')).toHaveValue(shift(1))
  await modal.getByRole('button', { name: /AI整理/ }).click()
  await modal.getByRole('button', { name: /AI整理/ }).click()
  await expect(modal.getByPlaceholder(/粘贴聊天/)).toHaveValue('代录测试原文')
  await modal.getByRole('button', { name: /更多信息/ }).click()
  await modal.locator('#remark').fill('手机端备注')
  await expect(modal.getByRole('button', { name: '保存入池' })).toBeInViewport()
  await modal.screenshot({ path: 'output/playwright/intake-mobile-expanded.png', animations: 'disabled' })
  expect(
    await modal.locator('.ant-modal-body').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1)
  expect(await modal.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await modal.getByRole('button', { name: /更多信息/ }).click()
  await modal.getByRole('button', { name: '保存入池' }).click()
  await expect.poll(() => updates.length).toBe(1)
  expect(updates[0].body).toMatchObject({
    title: '草稿内容',
    originalContent: '代录测试原文',
    initialProgress: { content: '已确认需求范围', occurredOn: day() },
    nextStep: '确认排期',
    nextFollowUpAt: shift(1),
    priority: 'P2',
    remark: '手机端备注',
  })
  expect(updates[0].body.submitterId).toBe('2')
  expect(updates[0].body).not.toHaveProperty('submitterName')
})
test('新增需求支持开始AI解析回填空白字段并展示整理建议', async ({ page }) => {
  const fields = {
    title: '按公司汇总供应商未付款金额',
    domainId: '2',
    type: 'T1',
    tagIds: ['1'],
    description: '财务希望月底按公司查看各供应商未付款金额。',
    goal: '按公司核对供应商未付款余额\n区分审批中与已支付款项',
  }
  const analysis = {
    suggestedTitle: fields.title,
    summary: fields.description,
    goals: fields.goal.split('\n'),
    questions: ['以哪种单据作为统计依据？'],
    tags: ['重点项目'],
  }
  const updates = await mock(page, false, { intake: () => ({ fields, analysis }) })
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/')
  await page.getByRole('button', { name: '新增需求' }).click()
  const modal = page.locator('.intake-modal')
  await modal.getByRole('button', { name: /AI整理/ }).click()
  const start = modal.getByRole('button', { name: /开始AI解析/ })
  await expect(start).toBeDisabled()
  await modal.getByPlaceholder(/粘贴聊天/).fill('希望按公司汇总每月付款')
  await expect(start).toBeEnabled()
  await start.click()
  await expect.poll(() => updates.some((u) => u.path === 'requirements/intake-analysis')).toBeTruthy()
  expect(updates.find((u) => u.path === 'requirements/intake-analysis')!.body).toEqual({
    originalContent: '希望按公司汇总每月付款',
  })
  await expect(modal.locator('#title')).toHaveValue(fields.title)
  await expect(
    modal.locator('.ant-form-item').filter({ hasText: '所属业务板块' }).locator('.ant-select-selection-item'),
  ).toHaveText('数据中台')
  await expect(page.locator('.ant-message')).toContainText('已填充：需求标题、整理描述、业务目标、业务板块、需求类型、标签')
  const report = modal.locator('#intake-original .ai-report')
  await expect(report).toBeVisible()
  await expect(report).toContainText(fields.title)
  await expect(report).toContainText(fields.description)
  await expect(report).toContainText('待确认问题')
  await expect(report).toContainText('以哪种单据作为统计依据？')
  await expect(report).toContainText('建议标签　重点项目')
  await modal.getByRole('button', { name: /更多信息/ }).click()
  const details = modal.locator('#intake-details')
  await expect(
    details.locator('.ant-form-item').filter({ hasText: '需求类型' }).locator('.ant-select-selection-item'),
  ).toHaveText('数据报表')
  await expect(
    details.locator('.ant-form-item').filter({ hasText: '标签' }).locator('.ant-select-selection-item'),
  ).toHaveText('重点项目')
  await expect(details.locator('#description')).toHaveValue(fields.description)
  await expect(details.locator('#goal')).toHaveValue(fields.goal)
  await modal.screenshot({ path: 'output/playwright/intake-ai-parse.png', animations: 'disabled' })
})
test('开始AI解析不覆盖人工填写内容', async ({ page }) => {
  const fields = {
    title: 'AI标题',
    domainId: '2',
    type: 'T1',
    tagIds: ['1'],
    description: 'AI描述',
    goal: 'AI目标',
  }
  const updates = await mock(page, false, {
    intake: () => ({
      fields,
      analysis: { summary: fields.description, goals: [fields.goal], questions: [] },
    }),
  })
  await page.goto('/')
  await page.getByRole('button', { name: '新增需求' }).click()
  const modal = page.locator('.intake-modal')
  await modal.locator('#title').fill('人工标题')
  await modal.getByRole('button', { name: /AI整理/ }).click()
  await modal.getByPlaceholder(/粘贴聊天/).fill('需求原文内容')
  const start = modal.getByRole('button', { name: /开始AI解析/ })
  await start.click()
  await expect(
    modal.locator('.ant-form-item').filter({ hasText: '所属业务板块' }).locator('.ant-select-selection-item'),
  ).toHaveText('数据中台')
  await expect(modal.locator('#title')).toHaveValue('人工标题')
  expect(updates.find((u) => u.path === 'requirements/intake-analysis')!.body).toEqual({
    originalContent: '需求原文内容',
    title: '人工标题',
  })
  await modal.getByRole('button', { name: /更多信息/ }).click()
  await modal.locator('#description').fill('人工整理描述')
  await start.click()
  await expect(page.locator('.ant-message')).toContainText('已保留当前填写内容')
  await expect(modal.locator('#title')).toHaveValue('人工标题')
  await expect(modal.locator('#description')).toHaveValue('人工整理描述')
  await expect(modal.locator('#goal')).toHaveValue('AI目标')
  const calls = updates.filter((u) => u.path === 'requirements/intake-analysis')
  await expect.poll(() => calls.length).toBe(2)
  expect(calls[1].body).toMatchObject({ title: '人工标题', description: '人工整理描述' })
})
test('AI未启用时开始AI解析禁用并说明原因', async ({ page }) => {
  await mock(page, false, { aiDisabled: 'AI 分析未启用' })
  await page.goto('/')
  await page.getByRole('button', { name: '新增需求' }).click()
  const modal = page.locator('.intake-modal')
  await modal.getByRole('button', { name: /AI整理/ }).click()
  await modal.getByPlaceholder(/粘贴聊天/).fill('需求原文')
  const start = modal.getByRole('button', { name: /开始AI解析/ })
  await expect(start).toBeDisabled()
  await start.locator('..').hover()
  await expect(page.getByRole('tooltip')).toContainText('AI 分析未启用')
})
test('手机端开始AI解析回填后不横向溢出', async ({ page }) => {
  const summary = '财务希望月底按公司查看各供应商未付款金额，核对审批中与已支付款项的统计口径。'
  await mock(page, false, {
    intake: () => ({
      fields: {
        title: '按公司汇总供应商未付款金额',
        domainId: '2',
        type: 'T1',
        tagIds: ['1'],
        description: summary,
        goal: '按公司核对供应商未付款余额',
      },
      analysis: { summary, goals: ['按公司核对供应商未付款余额'], questions: [summary], tags: ['重点项目'] },
    }),
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: '新增需求' }).click()
  const modal = page.locator('.intake-modal')
  await modal.getByRole('button', { name: /AI整理/ }).click()
  await modal.getByPlaceholder(/粘贴聊天/).fill('希望按公司汇总每月付款')
  await modal.getByRole('button', { name: /开始AI解析/ }).click()
  await expect(modal.locator('#intake-original .ai-report')).toBeVisible()
  await expect(modal.locator('#title')).toHaveValue('按公司汇总供应商未付款金额')
  expect(
    await modal.locator('.ant-modal-body').evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1)
  expect(await modal.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await modal.screenshot({ path: 'output/playwright/intake-ai-parse-mobile.png', animations: 'disabled' })
})
test('负责人不匹配时自动展开更多信息并保留填写内容', async ({ page }) => {
  await mock(page)
  await page.route('**/api/v1/requirements', (route) =>
    route.fulfill({ status: 400, json: { message: '负责人未获该板块授权' } }),
  )
  await page.goto('/')
  await page.getByRole('button', { name: '新增需求' }).click()
  const modal = page.locator('.ant-modal')
  await modal.locator('#title').fill('修改板块')
  await modal.getByRole('button', { name: /AI整理/ }).click()
  await modal.getByPlaceholder(/粘贴聊天/).fill('修改板块原文')
  await modal.getByRole('button', { name: /更多信息/ }).click()
  await modal.locator('#ownerId').click()
  await page.locator('.ant-select-item-option').filter({ hasText: '林晓然' }).click()
  await modal.getByRole('button', { name: /更多信息/ }).click()
  await modal.locator('#domainId').click()
  await page.locator('.ant-select-item-option').filter({ hasText: '资财税采购' }).click()
  await modal.getByRole('button', { name: '保存入池' }).click()
  await expect(modal.getByText('负责人未获该板块授权')).toBeVisible()
  await expect(modal.locator('#intake-details')).toBeVisible()
  await expect(modal.locator('#intake-details')).toContainText('林晓然')
  await expect(modal.locator('#title')).toHaveValue('修改板块')
  await expect(modal.getByPlaceholder(/粘贴聊天/)).toHaveValue('修改板块原文')
})
test('筛选、用户新增、板块编辑、密钥与恢复确认', async ({ page }) => {
  const updates = await mock(page)
  await open(page, 'users')
  await page.getByPlaceholder('搜索姓名、登录账号、邮箱').fill('lin.xr')
  await expect(page.locator('.ant-table-row')).toHaveCount(1)
  await page.getByText('新增用户').click()
  await page.getByPlaceholder('请输入姓名').fill('新成员')
  await page.getByPlaceholder('请输入登录账号').fill('new.user')
  await page.getByPlaceholder('请输入 12 至 64 位密码').fill('mock-only-12345')
  await page.getByText('确认新增').click()
  await expect.poll(() => updates.length).toBe(1)
  expect(updates[0].body.roles).toEqual(['SUBMITTER'])
  await open(page, 'domains')
  await page.locator('.ant-table-row button').first().click()
  await page.locator('.ant-modal #name').fill('采购')
  await page.getByText('保存修改').click()
  await expect.poll(() => updates.length).toBe(2)
  expect(updates[1].body).toMatchObject({ name: '采购', id: '1', active: true })
  await open(page, 'tokens')
  await page.getByText('新增密钥').click()
  await page.locator('.ant-modal #name').fill('报表助手')
  await page.locator('.ant-modal #expiresAt').fill('2099-01-01')
  await page.locator('.ant-modal #global').click()
  await page.locator('.ant-modal .ant-select-selector').click()
  await page.locator('.ant-select-item-option').first().click()
  await page.keyboard.press('Escape')
  await page.getByText('确认新增').click()
  await expect(page.getByText('rs_test_only')).toBeVisible()
  expect(updates[2].body.scopes).toEqual(['read'])
  await open(page, 'trash')
  await page.locator('.restore-action').click()
  await expect(page.getByText('恢复这条需求？')).toBeVisible()
  expect(updates.length).toBe(3)
  await page.locator('.ant-popconfirm .ant-btn-primary').click()
  await expect(page.getByText('回收站为空')).toBeVisible()
  expect(updates[3].body).toEqual({ version: 3 })
})
test('已停用用户可删除，启用用户与当前账号不可删除', async ({ page }) => {
  const updates = await mock(page)
  await open(page, 'users')
  const search = page.getByPlaceholder('搜索姓名、登录账号、邮箱')
  await search.fill('liu.chang')
  await expect(page.locator('.ant-table-row')).toHaveCount(1)
  const remove = page.locator('.ant-table-row').getByRole('button', { name: /删\s*除/ })
  await expect(remove).toBeEnabled()
  await remove.click()
  const pop = page.locator('.ant-popconfirm:visible')
  await expect(pop).toContainText('确认删除用户？')
  await expect(pop).toContainText('刘畅（liu.chang）')
  await pop.locator('.ant-btn-default').click()
  await expect(pop).toHaveCount(0)
  await expect(page.locator('.ant-table-row')).toHaveCount(1)
  await remove.click()
  await pop.getByText('确认删除', { exact: true }).click()
  await expect(page.getByText('用户已删除')).toBeVisible()
  await expect(page.locator('.ant-table-row')).toHaveCount(0)
  expect(updates.filter((u) => u.path === 'admin/users/5')).toHaveLength(1)

  await search.fill('lin.xr')
  await expect(page.locator('.ant-table-row')).toHaveCount(1)
  const blocked = page.locator('.ant-table-row').getByRole('button', { name: /删\s*除/ })
  await expect(blocked).toBeDisabled()
  await blocked.hover({ force: true })
  await expect(page.getByRole('tooltip')).toContainText('请先停用该账号后再删除')

  await search.fill('admin')
  await expect(page.locator('.ant-table-row')).toHaveCount(1)
  await expect(page.locator('.ant-table-row').getByRole('button', { name: /删\s*除/ })).toHaveCount(
    0,
  )
  expect(updates.filter((u) => u.path.startsWith('admin/users/'))).toHaveLength(1)
})
test('批量角色：邮箱搜索、跨页勾选、全选排除本人并追加角色', async ({ page }) => {
  const updates = await mock(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, 'users')
  const search = page.getByPlaceholder('搜索姓名、登录账号、邮箱')
  const adminRow = page.locator('.ant-table-row').filter({ hasText: '系统管理员' })
  await expect(adminRow.locator('.ant-checkbox-input')).toBeDisabled()
  await expect(page.locator('.bulk-count')).toHaveText('已选 0 人')
  await expect(page.getByRole('button', { name: '批量调整角色' })).toBeDisabled()
  await page.locator('.ant-table-row').filter({ hasText: '林晓然' }).locator('.ant-checkbox-input').check()
  await expect(page.locator('.bulk-count')).toHaveText('已选 1 人')
  await page.locator('.admin-footer .ant-pagination-item-2').click()
  const secondPageRow = page.locator('.ant-table-row').filter({ hasText: '成员十一' })
  await expect(secondPageRow).toBeVisible()
  await secondPageRow.locator('.ant-checkbox-input').check()
  await expect(page.locator('.bulk-count')).toHaveText('已选 2 人')
  await page.locator('.admin-footer .ant-pagination-item-1').click()
  await expect(
    page.locator('.ant-table-row').filter({ hasText: '林晓然' }).locator('.ant-checkbox-input'),
  ).toBeChecked()

  await page.getByRole('button', { name: '批量调整角色' }).click()
  const modal = page.locator('.ant-modal').filter({ hasText: '批量调整角色' })
  await expect(modal).toBeVisible()
  await expect(modal).toContainText('已选择 2 位用户')
  await expect(modal.getByRole('button', { name: '确认调整' })).toBeDisabled()
  await modal.locator('.ant-select-selector').click()
  await page
    .locator('.ant-select-dropdown:visible:not([class*="-leave"]) .ant-select-item-option')
    .filter({ hasText: '产研团队' })
    .click()
  await modal.locator('.batch-summary').click()
  await modal.getByRole('button', { name: '确认调整' }).click()
  await expect.poll(() => updates.some((u) => u.path === 'admin/users/batch-roles')).toBeTruthy()
  expect(updates.find((u) => u.path === 'admin/users/batch-roles')!.body).toEqual({
    ids: ['2', '11'],
    operation: 'add',
    roles: ['TEAM'],
  })
  await expect(page.getByText('已调整 2 人，0 人无需变更')).toBeVisible()
  await expect(modal).toBeHidden()
  await expect(page.locator('.bulk-count')).toHaveText('已选 0 人')
  await expect(page.locator('.ant-table-row').filter({ hasText: '林晓然' })).toContainText('产研团队')

  await page.locator('.ant-table-row').filter({ hasText: '周明' }).locator('.ant-checkbox-input').check()
  await expect(page.locator('.bulk-count')).toHaveText('已选 1 人')
  await search.fill('lin.xr@example.com')
  await expect(page.locator('.ant-table-row')).toHaveCount(1)
  await expect(page.locator('.ant-table-row')).toContainText('林晓然')
  await expect(page.locator('.bulk-count')).toHaveText('已选 0 人')
  await search.fill('')
  await expect(page.locator('.ant-table-row')).toHaveCount(10)
  await page.getByRole('button', { name: '全选当前筛选结果' }).click()
  await expect(page.locator('.bulk-count')).toHaveText('已选 10 人')
  await page.getByRole('button', { name: '清空选择' }).click()
  await expect(page.locator('.bulk-count')).toHaveText('已选 0 人')
})
test('批量角色弹窗支持移除停用角色、替换与失败重试', async ({ page }) => {
  let failures = 1
  const updates = await mock(page, false, {
    batchFailure: () => (failures-- > 0 ? '角色已停用，请重新选择' : undefined),
  })
  await page.setViewportSize({ width: 1440, height: 900 })
  await open(page, 'users')
  const search = page.getByPlaceholder('搜索姓名、登录账号、邮箱')
  await search.fill('team.member@example.com')
  await expect(page.locator('.ant-table-row')).toHaveCount(1)
  const selectUser = () =>
    page.locator('.ant-table-row').filter({ hasText: '产研成员' }).locator('.ant-checkbox-input').check()
  await selectUser()
  await page.getByRole('button', { name: '批量调整角色' }).click()
  const modal = page.locator('.ant-modal').filter({ hasText: '批量调整角色' })
  await expect(modal).toBeVisible()
  await modal.locator('.ant-radio-button-wrapper').filter({ hasText: /^移除$/ }).click()
  await modal.locator('.ant-select-selector').click()
  const dropdown = page.locator('.ant-select-dropdown:visible:not([class*="-leave"])')
  await expect(dropdown.locator('.ant-select-item-option')).toHaveCount(2)
  await expect(dropdown).toContainText('历史角色（已停用）')
  await dropdown
    .locator('.ant-select-item-option')
    .filter({ hasText: '历史角色（已停用）' })
    .click()
  await modal.locator('.batch-summary').click()
  await modal.getByRole('button', { name: '确认调整' }).click()
  await expect(page.getByText('角色已停用，请重新选择')).toBeVisible()
  await expect(modal).toBeVisible()
  await modal.getByRole('button', { name: '确认调整' }).click()
  await expect.poll(() => updates.some((u) => u.path === 'admin/users/batch-roles')).toBeTruthy()
  expect(updates.find((u) => u.path === 'admin/users/batch-roles')!.body).toEqual({
    ids: ['8'],
    operation: 'remove',
    roles: ['LEGACY'],
  })
  await expect(page.getByText('已调整 1 人，0 人无需变更')).toBeVisible()
  await expect(modal).toBeHidden()

  await selectUser()
  await page.getByRole('button', { name: '批量调整角色' }).click()
  const replaceModal = page.locator('.ant-modal').filter({ hasText: '批量调整角色' })
  await replaceModal.locator('.ant-radio-button-wrapper').filter({ hasText: /^替换$/ }).click()
  await replaceModal.locator('.ant-select-selector').click()
  const replaceDropdown = page.locator('.ant-select-dropdown:visible:not([class*="-leave"])')
  await expect(replaceDropdown.locator('.ant-select-item-option').filter({ hasText: '历史角色' })).toHaveCount(0)
  await replaceDropdown.locator('.ant-select-item-option').filter({ hasText: '提报人' }).click()
  await replaceModal.locator('.batch-summary').click()
  await replaceModal.getByRole('button', { name: '确认调整' }).click()
  await expect.poll(() => updates.filter((u) => u.path === 'admin/users/batch-roles').length).toBe(2)
  expect(updates.filter((u) => u.path === 'admin/users/batch-roles')[1].body).toEqual({
    ids: ['8'],
    operation: 'replace',
    roles: ['SUBMITTER'],
  })
  await expect(page.getByText('已调整 1 人，0 人无需变更').last()).toBeVisible()
  await expect(replaceModal).toBeHidden()
  await expect(page.locator('.ant-table-row').filter({ hasText: '产研成员' })).toContainText('提报人')
})
test('手机端批量调整角色选择与弹窗不横向溢出', async ({ page }) => {
  const updates = await mock(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await open(page, 'users')
  await expect(page.getByRole('checkbox', { name: '选择 系统管理员' })).toBeDisabled()
  await page.getByRole('checkbox', { name: '选择 林晓然' }).check()
  await expect(page.locator('.bulk-count')).toHaveText('已选 1 人')
  await expect.poll(() => page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  await page.getByRole('button', { name: '批量调整角色' }).click()
  const modal = page.locator('.ant-modal').filter({ hasText: '批量调整角色' })
  await expect(modal).toBeVisible()
  await modal.locator('.ant-select-selector').click()
  await page
    .locator('.ant-select-dropdown:visible:not([class*="-leave"]) .ant-select-item-option')
    .filter({ hasText: '产研团队' })
    .click()
  await modal.locator('.batch-summary').click()
  expect(await modal.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1)
  await modal.getByRole('button', { name: '确认调整' }).click()
  await expect.poll(() => updates.some((u) => u.path === 'admin/users/batch-roles')).toBeTruthy()
  expect(updates.find((u) => u.path === 'admin/users/batch-roles')!.body).toEqual({
    ids: ['2'],
    operation: 'add',
    roles: ['TEAM'],
  })
  await expect(page.getByText('已调整 1 人，0 人无需变更')).toBeVisible()
  await expect(modal).toBeHidden()
  await expect.poll(() => page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
})

test('产研团队角色筛选、权限范围、负责人候选与只读详情', async ({ page }) => {
  await mock(page, false, {
    detail: () => ({ canEdit: true, canProgress: true, canSeeInternal: true }),
  })
  await open(page, 'users')
  await page.locator('.admin-tools .ant-select').first().click()
  await page
    .locator('.ant-select-dropdown:visible:not([class*="-leave"]) .ant-select-item-option')
    .filter({ hasText: '产研团队' })
    .click()
  await expect(page.locator('.ant-table-row')).toHaveCount(1)
  await expect(page.locator('.ant-table-row')).toContainText('产研成员')
  await expect(page.locator('.ant-table-row')).toContainText('产研团队')
  await expect(page.locator('.ant-table-row')).toContainText('全需求池')

  await page.goto('/requirements/5')
  await page.getByRole('button', { name: /编\s*辑/ }).click()
  const editModal = page.locator('.ant-modal')
  await editModal
    .locator('.ant-form-item')
    .filter({ hasText: '负责人' })
    .locator('.ant-select-selector')
    .click()
  await expect(
    page
      .locator('.ant-select-dropdown:visible:not([class*="-leave"]) .ant-select-item-option')
      .filter({ hasText: '产研成员' }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')

  await page.goto('/login')
  await page.getByRole('button', { name: '新增登录方式' }).click()
  const loginModal = page.locator('.ant-modal')
  await loginModal
    .locator('.ant-form-item')
    .filter({ hasText: '未绑定账号的处理方式' })
    .locator('.ant-select-selector')
    .click()
  await page
    .locator('.ant-select-dropdown:visible:not([class*="-leave"]) .ant-select-item-option')
    .filter({ hasText: '自动创建新账号' })
    .click()
  const defaultRoles = loginModal.locator('.ant-form-item').filter({ hasText: '自动开通的默认角色' })
  await expect(defaultRoles).toContainText('提报人')
  await defaultRoles.locator('.ant-select-selector').click()
  await expect(
    page
      .locator('.ant-select-dropdown:visible:not([class*="-leave"]) .ant-select-item-option')
      .filter({ hasText: '产研团队' }),
  ).toBeVisible()
})

test('角色管理独立菜单、配置保护与增删', async ({ page }) => {
  const updates = await mock(page)
  await open(page, 'roles')
  await expect(page.getByRole('link', { name: '角色管理' })).toHaveAttribute('href', '/roles')
  await expect(page.locator('.admin-grid,.mobile-admin')).toContainText('管理员')
  await expect(page.locator('.admin-grid,.mobile-admin')).toContainText('已引用')
  const adminRow = page.locator('.ant-table-row').filter({ hasText: '管理员' }).first()
  await expect(adminRow.getByRole('button', { name: '删除' })).toHaveCount(0)
  await adminRow.getByRole('button', { name: /编\s*辑/ }).click()
  const adminModal = page.locator('.ant-modal')
  await expect(adminModal.locator('#role-active')).toBeDisabled()
  await expect(adminModal.getByText('管理员角色不能停用')).toBeVisible()
  await expect(adminModal.locator('label').filter({ hasText: '系统管理' }).locator('input')).toBeDisabled()
  await adminModal.locator('.ant-modal-close').click()
  await expect(page.locator('.ant-modal')).toBeHidden()

  await page.getByRole('button', { name: /新增角色/ }).click()
  const modal = page.locator('.ant-modal')
  await modal.locator('#name').fill('业务管理员')
  await modal.locator('#sort').fill('15')
  await modal.getByText('查看全需求池', { exact: true }).click()
  await modal.getByRole('button', { name: /确认新增/ }).click()
  await expect.poll(() => updates.length).toBe(1)
  expect(updates[0].path).toBe('admin/roles')
  expect(updates[0].body).toMatchObject({ name: '业务管理员', sort: 15 })
  expect(updates[0].body.permissions).toEqual(expect.arrayContaining(['submit', 'view_all']))
  const customRow = page.locator('.ant-table-row').filter({ hasText: '业务管理员' })
  await expect(customRow).toContainText('查看全需求池')
  await customRow.getByRole('button', { name: '删除' }).click()
  await page.locator('.ant-popconfirm:visible .ant-btn-primary').click()
  await expect.poll(() => updates.length).toBe(2)
  expect(updates[1].path).toMatch(/^admin\/roles\//)
  await expect(page.locator('.ant-table-row').filter({ hasText: '业务管理员' })).toHaveCount(0)

  await open(page, 'dict')
  await expect(page.getByRole('tab', { name: /标签/ })).toBeVisible()
  await expect(page.getByRole('tab', { name: /角色/ })).toHaveCount(0)
})

test('产研团队非负责人详情不出现管理操作', async ({ page }) => {
  await mock(page, false, {
    detail: () => ({
      canManage: false,
      canEdit: false,
      canProgress: false,
      canSeeInternal: false,
      moves: [],
      results: [],
      followUps: [],
      timeline: [],
      risk: null,
      riskDesc: null,
      workload: null,
      evaluationSummary: null,
    }),
  })
  await page.goto('/requirements/5')
  await expect(page.locator('.detail h2')).toContainText('采购分析报表增加账期维度')
  await expect(page.locator('.detail').getByRole('button', { name: /编\s*辑/ })).toHaveCount(0)
  await expect(page.locator('.detail').getByRole('button', { name: '记进展' })).toHaveCount(0)
  await expect(page.locator('.detail').getByRole('button', { name: /认\s*领/ })).toHaveCount(0)
  await expect(page.locator('.detail').getByRole('button', { name: /转为|验收|退回/ })).toHaveCount(0)
})

test('提醒设置校验、恢复默认值和保存', async ({ page }) => {
  const updates = await mock(page)
  await open(page, 'config')
  const save = page.getByText('保存设置').locator('..')
  await expect(save).toBeDisabled()
  const input = page.locator('#soon')
  await input.fill('0')
  await expect(save).toBeDisabled()
  await input.fill('5')
  await expect(page.getByText(/不超过 5 天/)).toBeVisible()
  await page.getByText('恢复默认值').click()
  await expect(save).toBeDisabled()
  await input.fill('6')
  await save.click()
  await expect.poll(() => updates.length).toBe(1)
  expect(updates[0].body).toEqual({ soon: 6, stale: 7 })
  await expect(save).toBeDisabled()
})
test('状态预览、颜色同步及重置', async ({ page }) => {
  const updates = await mock(page)
  await open(page, 'dict')
  const edit = async () => {
    await page.getByRole('tab', { name: /状态/ }).click()
    await page.locator('.ant-table-row button').first().click()
  }
  await edit()
  await page.locator('.ant-color-picker-trigger').click()
  await page.locator('.ant-color-picker-presets .ant-color-picker-presets-color').last().click()
  await page.keyboard.press('Escape')
  const dot = page.locator('.color-sample i')
  const color = await dot.evaluate((e) => getComputedStyle(e).backgroundColor)
  await page.getByText('保存修改').click()
  await expect.poll(() => updates.length).toBe(1)
  expect(updates[0].body.color).toMatch(/^#[a-f0-9]{6}$/i)
  for (const path of ['all', 'board', 'requirements/5', 'trash']) {
    await page.goto('/' + path)
    await expect(page.locator('.rs-status').filter({ hasText: '待跟进' }).first().locator('i')).toHaveCSS(
      'background-color',
      color,
    )
  }
  await open(page, 'dict')
  await edit()
  await page.getByText('恢复默认', { exact: true }).click()
  await page.getByText('保存修改').click()
  await expect.poll(() => updates.length).toBe(2)
  expect(updates[1].body.color).toBeNull()
})

test.describe('报告正文复制', () => {
  const draft = '修改后尚未保存的正文\n第二行'
  test.beforeEach(async ({ page }) => {
    await mock(page)
    const report = {
      id: '7',
      title: '内网周报',
      version: 1,
      state: 'READY',
      body: '旧内容',
      createdAt: new Date(),
      takenAt: new Date(),
      revisions: [],
      sources: [],
    }
    await page.route('**/api/v1/recaps?*', (route) =>
      route.fulfill({ json: { data: { items: [], counts: {}, takenAt: report.takenAt } } }),
    )
    await page.route('**/api/v1/reports', (route) => route.fulfill({ json: { data: [report] } }))
    await page.route('**/api/v1/reports/7', (route) => route.fulfill({ json: { data: report } }))
  })

  async function openDraft(page: Page, origin = '') {
    await page.goto(origin + '/recaps')
    await page.getByRole('tab', { name: '我的报告' }).click()
    await page.getByRole('button', { name: '查看草稿' }).click()
    await page.getByLabel('报告正文').fill(draft)
  }

  test('内网 HTTP 页面没有 Clipboard API 时通过选区复制当前草稿', async ({ page, baseURL }) => {
    // 用本机静态资源响应普通 HTTP 域名，避免回环地址被浏览器视为安全上下文。
    await page.route('http://reqstack.test/**', async (route) => {
      const url = new URL(route.request().url())
      if (url.pathname.startsWith('/api/')) return route.fallback()
      await route.fulfill({ response: await page.request.get(new URL(url.pathname, baseURL).href) })
    })
    await openDraft(page, 'http://reqstack.test')
    const fieldCount = await page.locator('body > textarea').count()
    expect(await page.evaluate(() => [isSecureContext, typeof navigator.clipboard])).toEqual([
      false,
      'undefined',
    ])
    await page.evaluate(() => {
      document.addEventListener(
        'copy',
        (event) => {
          event.preventDefault()
          const field = document.activeElement as HTMLTextAreaElement
          document.body.dataset.copied = field.value.slice(field.selectionStart, field.selectionEnd)
        },
        { once: true },
      )
    })
    await page.getByRole('button', { name: '复制正文' }).click()
    await expect(page.getByText('已复制', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.body.dataset.copied)).toBe(draft)
    await expect(page.locator('body > textarea')).toHaveCount(fieldCount)
  })

  test('优先使用 Clipboard API，报告权限复核失败时停止复制', async ({ page }) => {
    const errors: Error[] = []
    page.on('pageerror', (error) => errors.push(error))
    await openDraft(page)
    await page.evaluate(() => {
      navigator.clipboard.writeText = async (text) => {
        document.body.dataset.copied = text
      }
    })
    const copy = page.getByRole('button', { name: '复制正文' })
    await page.route(
      '**/api/v1/reports/7',
      (route) => route.fulfill({ status: 403, json: { message: '报告权限已收回' } }),
      { times: 1 },
    )
    await copy.click()
    await expect(page.getByText('报告权限已收回')).toBeVisible()
    expect(await page.evaluate(() => document.body.dataset.copied)).toBeUndefined()
    await copy.click()
    await expect(page.getByText('已复制', { exact: true })).toBeVisible()
    expect(await page.evaluate(() => document.body.dataset.copied)).toBe(draft)
    expect(errors).toEqual([])
  })

  test('剪贴板权限被拒绝且选区复制失败时，选中正文提示手动复制', async ({ page }) => {
    await openDraft(page)
    const fieldCount = await page.locator('body > textarea').count()
    await page.evaluate(() => {
      navigator.clipboard.writeText = async () => {
        throw new DOMException('拒绝写入', 'NotAllowedError')
      }
      document.execCommand = (command) => {
        document.body.dataset.command = command
        return false
      }
    })
    await page.getByRole('button', { name: '复制正文' }).click()
    await expect(page.getByText('自动复制失败，请手动复制已选中的正文')).toBeVisible()
    await expect(page.getByText('已复制', { exact: true })).toHaveCount(0)
    await expect(page.locator('body')).toHaveAttribute('data-command', 'copy')
    await expect(page.locator('body > textarea')).toHaveCount(fieldCount)
    const editor = page.getByLabel('报告正文')
    await expect(editor).toBeFocused()
    expect(
      await editor.evaluate((el: HTMLTextAreaElement) => el.value.slice(el.selectionStart, el.selectionEnd)),
    ).toBe(draft)
  })
})

test('标签修改、密钥轮换与停用、日志复制', async ({ page, context }) => {
  const updates = await mock(page)
  await open(page, 'dict')
  await page.locator('.ant-table-row button').first().click()
  await page.locator('.ant-modal #name').fill('季度重点')
  await page.locator('.ant-modal #active').click()
  await page.getByText('保存修改').click()
  await expect.poll(() => updates.length).toBe(1)
  expect(updates[0]).toEqual({ path: 'admin/tags', body: { id: '1', name: '季度重点', active: false } })
  await open(page, 'tokens')
  const first = page.locator('.ant-table-row').first()
  await first.getByRole('button', { name: '轮换' }).click()
  await expect(page.getByText('确认轮换密钥？')).toBeVisible()
  await page.locator('.ant-popconfirm .ant-btn-primary').click()
  await expect.poll(() => updates.length).toBe(2)
  expect(updates[1].body).toEqual({ id: '1', rotate: true })
  await first.getByRole('button', { name: '停用' }).click()
  await expect(page.getByText('确认停用密钥？')).toBeVisible()
  await page.locator('.ant-popconfirm:visible .ant-btn-primary').last().click()
  await expect.poll(() => updates.length).toBe(3)
  expect(updates[2].body).toEqual({ id: '1' })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page, 'logs')
  const method = page.getByText('DELETE', { exact: true })
  expect(await method.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy()
  await page.locator('.ant-typography-copy').first().click()
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe('bd69f244-a03b-4d54-820a-96bcfe5dc1c0')
})

test('工作台视野切换位于需求列表上方并保持移动端布局', async ({ page }) => {
  await mock(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  const initial = page.waitForRequest(
    (request) => request.url().includes('dashboard') && request.url().includes('view=owned'),
  )
  await page.goto('/')
  await initial
  const scope = page.locator('.workspace-scope')
  await expect(scope).toBeVisible()
  const [scopeBox, tabsBox, deskBox] = await Promise.all([
    scope.boundingBox(),
    page.locator('.agenda-tabs').boundingBox(),
    page.locator('.desk').boundingBox(),
  ])
  expect(Math.abs(scopeBox!.x - deskBox!.x)).toBeLessThanOrEqual(2)
  expect(scopeBox!.y).toBeLessThan(tabsBox!.y)
  expect(tabsBox!.y).toBeLessThan(deskBox!.y)
  await expect(scope.locator('.ant-segmented-item')).toHaveText(['我负责的', '与我相关', '全部可见'])
  await expect(scope.locator('.ant-segmented-item-selected')).toContainText('我负责的')
  const scoped = page.waitForRequest(
    (request) => request.url().includes('dashboard') && request.url().includes('view=collaborating'),
  )
  await scope.getByText('与我相关', { exact: true }).click()
  await scoped
  await page.setViewportSize({ width: 390, height: 844 })
  await page.reload()
  await expect(scope).toBeVisible()
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
})

test('站内信筛选、全部已读与移动端布局', async ({ page }) => {
  const updates = await mock(page)
  await page.goto('/')
  const bell = page.getByRole('link', { name: '站内信，1 条未读' })
  await expect(bell).toBeVisible()
  await bell.click()
  await expect(page.locator('h1')).toHaveText('站内信')
  await expect(page.locator('.notice-item')).toHaveCount(2)
  await expect(page.locator('.notice-item.unread')).toHaveCount(1)
  await page.locator('.notice-head .ant-segmented-item').filter({ hasText: '未读' }).click()
  await expect(page.locator('.notice-item')).toHaveCount(1)
  await expect(page.locator('.notice-item')).toContainText('请确认时间')
  await page.getByRole('button', { name: /全部已读/ }).click()
  await expect.poll(() => updates.some((u) => u.path === 'notifications/read-all')).toBeTruthy()
  await expect(page.locator('.notice-item')).toHaveCount(0)
  await expect(page.getByText('暂无未读站内信')).toBeVisible()
  await page.locator('.notice-head .ant-segmented-item').filter({ hasText: '全部' }).click()
  await expect(page.locator('.notice-item')).toHaveCount(2)
  await expect(page.locator('.notice-item.unread')).toHaveCount(0)
  await expect(page.getByRole('link', { name: '站内信', exact: true })).toBeVisible()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('.notice-item').first()).toBeVisible()
  await expect.poll(() => page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
})
test('移动端点击未读站内信标记已读并跳转需求', async ({ page }) => {
  const updates = await mock(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/notifications')
  await expect(page.locator('.notice-item.unread')).toHaveCount(1)
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  await page.locator('.notice-item.unread').click()
  await expect(page).toHaveURL(/\/requirements\/5$/)
  await expect(page.locator('.detail h2')).toContainText('采购分析报表增加账期维度')
  expect(updates).toContainEqual({ path: 'notifications/1/read', body: {} })
  await page.goto('/notifications')
  await expect(page.locator('.notice-item.unread')).toHaveCount(0)
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
})
test('记进展选择协同人并随进展保存发送站内信', async ({ page }) => {
  const updates = await mock(page, false, {
    detail: () => ({
      canEdit: true,
      canProgress: true,
      canSeeInternal: true,
      canPlan: true,
      participants: [
        { reqId: '5', userId: '1', kind: 'collaborator' },
        { reqId: '5', userId: '2', kind: 'collaborator' },
        { reqId: '5', userId: '4', kind: 'collaborator' },
        { reqId: '5', userId: '5', kind: 'collaborator' },
        { reqId: '5', userId: '3', kind: 'stakeholder' },
      ],
    }),
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/requirements/5')
  await page.getByRole('button', { name: '记进展', exact: true }).click()
  await page.getByLabel('进展内容').fill('请协同确认口径')
  const notify = page.locator('.notify-line').getByRole('button', { name: /通知协同人/ })
  await expect(notify).toBeEnabled()
  await notify.click()
  const modal = page.locator('.ant-modal').filter({ hasText: '通知协同人' })
  await expect(modal).toBeVisible()
  await expect(modal.locator('.ant-checkbox-wrapper')).toHaveText(['全选', '林晓然', '张子岚'])
  await modal.getByText('林晓然', { exact: true }).click()
  await expect(modal).toContainText('已选择：林晓然')
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  await modal.getByRole('button', { name: /确\s*定/ }).click()
  await expect(modal).toBeHidden()
  await expect(notify).toContainText('通知协同人（1）')
  await expect(page.locator('.notify-line')).toContainText('已选择：林晓然')
  await page.getByRole('button', { name: '保存进展', exact: true }).click()
  await expect.poll(() => updates.some((u) => u.path === 'requirements/5/follow-ups')).toBeTruthy()
  const saved = updates.find((u) => u.path === 'requirements/5/follow-ups')!
  expect(saved.body).toMatchObject({ content: '请协同确认口径', notifyUserIds: ['2'] })
  await expect(page.getByText('进展已记录，已通知 1 位协同人')).toBeVisible()
})
test('无可用协同人时禁用通知按钮', async ({ page }) => {
  await mock(page, false, {
    detail: () => ({
      canEdit: true,
      canProgress: true,
      canSeeInternal: true,
      participants: [
        { reqId: '5', userId: '1', kind: 'collaborator' },
        { reqId: '5', userId: '5', kind: 'collaborator' },
        { reqId: '5', userId: '3', kind: 'stakeholder' },
      ],
    }),
  })
  await page.goto('/requirements/5')
  await page.getByRole('button', { name: '记进展', exact: true }).click()
  await expect(page.locator('.notify-line').getByRole('button', { name: /通知协同人/ })).toBeDisabled()
  await expect(page.locator('.notify-line')).toContainText('当前需求暂无可通知的协同人')
})
test('工作台、风险、跟进与 Agent 采纳标识', async ({ page }) => {
  await mock(page)
  await page.goto('/')
  const state = page.locator('.agenda-item').getByText('跟进中')
  await expect(state).toBeVisible()
  expect(await state.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy()
  await expect(page.locator('.agenda-item').getByText('逾期 2 天')).toBeVisible()
  await page.goto('/requirements/5')
  await expect(page.locator('.detail').getByRole('tab')).toHaveText([
    '跟进',
    '需求信息',
    '资料',
    'Agent 分析',
  ])
  await page.getByRole('tab', { name: '需求信息' }).click()
  await expect(page.locator('.detail .rs-status').getByText('未评估')).toBeVisible()
  await page.getByRole('tab', { name: '跟进' }).click()
  const events = page.locator('.detail .event')
  await expect(events).toHaveCount(1)
  await expect(events.getByText('请确认时间')).toBeVisible()
  await expect(page.locator('.detail .progress-tools')).toContainText('全部动态 · 3')
  const expandHistory = page.getByRole('button', { name: /展开历史动态（2）/ })
  await expect(expandHistory).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByText('初次沟通范围')).toHaveCount(0)
  await expandHistory.click()
  await expect(events).toHaveCount(3)
  await expect(events.nth(1)).toContainText('待跟进 → 跟进中')
  await expect(events.nth(2)).toContainText('初次沟通范围')
  const collapseHistory = page.getByRole('button', { name: '收起历史动态' })
  await expect(collapseHistory).toHaveAttribute('aria-expanded', 'true')
  await collapseHistory.click()
  await expect(events).toHaveCount(1)
  await expect(expandHistory).toHaveAttribute('aria-expanded', 'false')
  await page.setViewportSize({ width: 390, height: 844 })
  await expandHistory.click()
  await expect(events).toHaveCount(3)
  expect(
    await page.locator('.detail div.progress').evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBeTruthy()
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  await collapseHistory.click()
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.getByRole('tab', { name: 'Agent 分析' }).click()
  await expect(page.locator('.detail .rs-status').getByText('已采纳')).toBeVisible()
  await expect(page.locator('.pi-action')).toContainText('待确认')
  await page.getByRole('button', { name: '确认执行' }).click()
  await expect(page.locator('.ant-popconfirm')).toContainText('ReqStack')
})

test('Agent 分析过程轮询更新、终态刷新与新任务隔离', async ({ page }) => {
  let phase: 'idle' | 'queued' | 'running' | 'done' = 'idle'
  let taskId = 'task-1'
  let polls = 0
  const created = new Date().toISOString()
  const task = (state: string, extra: Row = {}) => ({
    id: taskId,
    state,
    sourceVersion: 3,
    current: true,
    createdAt: created,
    elapsedMs: null,
    durationMs: null,
    error: null,
    runs: [],
    ...extra,
  })
  const businessCalls = [
    {
      id: '1',
      name: 'dictionary',
      effect: 'READ',
      state: 'SUCCESS',
      startedAt: created,
      elapsedMs: null,
      durationMs: 120,
    },
    {
      id: '2',
      name: 'prioritize',
      effect: 'WRITE',
      state: 'PROPOSED',
      startedAt: created,
      elapsedMs: null,
      durationMs: 80,
    },
  ]
  await mock(page, false, {
    detail: () =>
      phase === 'idle'
        ? { aiState: 'IDLE', results: [], _count: { results: 0 } }
        : phase === 'done'
          ? {
              aiState: 'SUCCESS',
              _count: { results: 1 },
              results: [
                {
                  id: 'a',
                  analysisId: 'finished-result',
                  payload: { suggestedPriority: 'P1' },
                  sourceVersion: 3,
                  adopted: [],
                  createdAt: created,
                },
              ],
            }
          : { aiState: phase === 'queued' ? 'QUEUED' : 'RUNNING' },
    onAnalyze: () => {
      phase = 'queued'
    },
    progress: () => {
      polls++
      if (phase === 'idle') return { aiState: 'IDLE', task: null }
      if (phase === 'queued')
        return {
          aiState: 'QUEUED',
          task: task('QUEUED', { elapsedMs: 1200, runs: [] }),
        }
      if (phase === 'running')
        return {
          aiState: 'RUNNING',
          task: task('RUNNING', {
            elapsedMs: 2500,
            runs: [
              {
                scene: 'business',
                state: 'RUNNING',
                agentName: '需求分析助手',
                modelName: 'qwen-plus',
                startedAt: created,
                elapsedMs: 1800,
                durationMs: null,
                error: null,
                calls: businessCalls,
              },
            ],
          }),
        }
      return {
        aiState: 'SUCCESS',
        task: task('SUCCESS', {
          durationMs: 4200,
          runs: [
            {
              scene: 'business',
              state: 'SUCCESS',
              agentName: '需求分析助手',
              modelName: 'qwen-plus',
              startedAt: created,
              elapsedMs: null,
              durationMs: 2100,
              error: null,
              calls: businessCalls,
            },
            {
              scene: 'internal',
              state: 'SUCCESS',
              agentName: '内部评估助手',
              modelName: 'qwen-plus',
              startedAt: created,
              elapsedMs: null,
              durationMs: 2000,
              error: null,
              calls: [],
            },
          ],
        }),
      }
    },
  })
  await page.goto('/requirements/5')
  await page.getByRole('tab', { name: 'Agent 分析' }).click()
  const button = page.getByRole('button', { name: '开始分析' })
  await expect(button).toBeEnabled()
  await button.click()
  const card = page.locator('.ai-progress')
  await expect(card).toContainText('排队中')
  await expect(card).toContainText('已创建分析任务')
  await expect(card).toContainText('等待可用执行名额')
  phase = 'running'
  await expect(card).toContainText('业务分析')
  await expect(card).toContainText('需求分析助手 · qwen-plus')
  await expect(card).toContainText('调用工具：dictionary')
  await expect(card).toContainText('写入建议：prioritize')
  await expect(card).toContainText('待确认')
  phase = 'done'
  await expect(card).toContainText('已完成')
  await expect(card).toContainText('4.2 秒')
  await expect(card).not.toContainText('内部评估')
  await page.getByRole('button', { name: '展开执行过程' }).click()
  await expect(card).toContainText('内部评估')
  await expect(page.getByText('finished-result')).toBeVisible()
  await expect(page.getByText('分析完成')).toBeVisible()
  await page.waitForTimeout(1800)
  const settled = polls
  await page.waitForTimeout(2000)
  expect(polls).toBe(settled)
  taskId = 'task-2'
  phase = 'idle'
  await page.getByRole('button', { name: '重新分析' }).click()
  await expect(card).toContainText('排队中')
  await expect(card).toContainText('已创建分析任务')
  await expect(card).not.toContainText('业务分析')
  await expect(card).not.toContainText('内部评估')
})
test('部分完成说明默认展开且状态标签有解释', async ({ page }) => {
  const created = new Date().toISOString()
  const error = '内部评估输出不是合法 JSON'
  await mock(page, false, {
    detail: () => ({
      aiState: 'PARTIAL',
      results: [
        {
          id: 'a',
          analysisId: 'partial-result',
          payload: { suggestedPriority: 'P1' },
          sourceVersion: 3,
          adopted: [],
          createdAt: created,
        },
      ],
    }),
    progress: () => ({
      aiState: 'PARTIAL',
      task: {
        id: 'partial-task',
        state: 'PARTIAL',
        sourceVersion: 3,
        current: true,
        createdAt: created,
        elapsedMs: null,
        durationMs: 3200,
        error,
        runs: [
          {
            scene: 'business',
            state: 'SUCCESS',
            agentName: '需求分析助手',
            modelName: 'qwen-plus',
            startedAt: created,
            elapsedMs: null,
            durationMs: 1500,
            error: null,
            calls: [],
          },
          {
            scene: 'internal',
            state: 'FAILED',
            agentName: '内部评估助手',
            modelName: 'qwen-plus',
            startedAt: created,
            elapsedMs: null,
            durationMs: 1400,
            error,
            calls: [],
          },
        ],
      },
    }),
  })
  await page.goto('/requirements/5')
  await page.getByRole('tab', { name: 'Agent 分析' }).click()
  const badge = page.locator('.ai-toolbar .rs-status').filter({ hasText: '部分完成' })
  await expect(badge).toBeVisible()
  await badge.hover()
  await expect(page.locator('.ant-tooltip')).toContainText('内部评估未完成')
  const card = page.locator('.ai-progress')
  await expect(card).toContainText('部分完成')
  await expect(card).toContainText('业务分析已完成，业务结果可用；内部评估未完成。')
  await expect(card).toContainText('内部评估')
  await expect(card).toContainText('未完成')
  await expect(card).toContainText(error)
  await expect(page.getByText('partial-result')).toBeVisible()
})
test('移动端分析过程长文本不产生横向滚动', async ({ page }) => {
  const created = new Date().toISOString()
  await page.setViewportSize({ width: 390, height: 844 })
  await mock(page, false, {
    detail: () => ({ aiState: 'RUNNING' }),
    progress: () => ({
      aiState: 'RUNNING',
      task: {
        id: 'mobile-task',
        state: 'RUNNING',
        sourceVersion: 3,
        current: true,
        createdAt: created,
        elapsedMs: 2200,
        durationMs: null,
        error: null,
        runs: [
          {
            scene: 'business',
            state: 'RUNNING',
            agentName: '需求分析助手-超长智能体名称用于测试移动端换行',
            modelName: 'qwen-plus-very-long-model-name-for-mobile-layout-check-1234567890',
            startedAt: created,
            elapsedMs: 1800,
            durationMs: null,
            error: null,
            calls: [
              {
                id: 'long-call',
                name: 'mcp_very_long_tool_name_that_should_wrap_without_horizontal_scroll_1234567890',
                effect: 'READ',
                state: 'RUNNING',
                startedAt: created,
                elapsedMs: 900,
                durationMs: null,
              },
            ],
          },
        ],
      },
    }),
  })
  await page.goto('/requirements/5')
  await page.getByRole('tab', { name: 'Agent 分析' }).click()
  const card = page.locator('.ai-progress')
  await expect(card).toBeVisible()
  await expect(card).toContainText('mcp_very_long_tool_name')
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBeTruthy()
})
test('登录方式与模型服务商配置弹窗', async ({ page }) => {
  const updates = await mock(page)
  await page.setViewportSize({ width: 1440, height: 960 })
  await page.goto('/login')
  await expect(page.locator('h1')).toHaveText('登录方式')
  await expect(page.locator('.login-provider-card strong', { hasText: '企业统一登录' })).toBeVisible()
  await expect(page.getByText('https://reqstack.example.com/api/v1/auth/oauth/1/callback')).toBeVisible()
  await page.getByRole('switch', { name: '允许账号密码登录' }).click()
  await expect.poll(() => updates.length).toBe(1)
  expect(updates[0]).toEqual({ path: 'admin/auth-settings', body: { localEnabled: false } })
  await page.getByRole('button', { name: '新增登录方式' }).click()
  const loginModal = page.locator('.ant-modal')
  await loginModal.locator('#name').fill('备用 OIDC')
  await loginModal.locator('#issuer').fill('https://idp2.example.com')
  await loginModal.locator('#clientId').fill('reqstack-2')
  await loginModal.locator('#secret').fill('secret-2')
  await page.getByRole('button', { name: '确认新增' }).click()
  await expect.poll(() => updates.length).toBe(2)
  expect(updates[1].path).toBe('admin/auth-providers')
  expect(updates[1].body).toMatchObject({
    type: 'OIDC',
    name: '备用 OIDC',
    config: { issuer: 'https://idp2.example.com', clientId: 'reqstack-2' },
    secret: 'secret-2',
  })
  await page.goto('/ai')
  await expect(page.locator('h1')).toHaveText('AI 智能体配置')
  await expect(page.locator('.login-provider-card strong', { hasText: '默认百炼服务' })).toBeVisible()
  await expect(page.locator('.login-provider-card')).toContainText(
    'https://dashscope.aliyuncs.com/compatible-mode/v1',
  )
  await page.getByRole('button', { name: '新增服务商' }).click()
  const aiModal = page.locator('.ant-modal')
  await aiModal.locator('#name').fill('备用平台')
  await aiModal.locator('.ant-select').first().click()
  await page.locator('.ant-select-item-option').filter({ hasText: '阿里云百炼' }).click()
  await expect(aiModal.locator('#baseUrl')).toHaveValue('https://dashscope.aliyuncs.com/compatible-mode/v1')
  await expect(aiModal.locator('#model, #businessModel, #internalModel')).toHaveCount(0)
  await aiModal.locator('#secret').fill('secret-3')
  await page.getByRole('button', { name: '确认新增' }).click()
  await expect.poll(() => updates.length).toBe(3)
  expect(updates[2].path).toBe('ai/providers')
  expect(Object.keys(updates[2].body.config).sort()).toEqual(['baseUrl', 'jsonMode'])
  expect(updates[2].body).toMatchObject({
    type: 'BAILIAN',
    name: '备用平台',
    config: {
      baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      jsonMode: true,
    },
    secret: 'secret-3',
  })
  await page.goto('/login')
  await page.getByRole('button', { name: '新增登录方式' }).click()
  const oauthModal = page.locator('.ant-modal')
  await oauthModal.locator('.ant-form-item:has(#type) .ant-select-selector').click()
  await page
    .locator('.ant-select-dropdown:visible:not([class*="-leave"]) .ant-select-item-option')
    .filter({ hasText: 'OAuth2 标准登录' })
    .click()
  await oauthModal.locator('#clientId').fill('oauth-client')
  await oauthModal.locator('#authorizationEndpoint').fill('http://sso.example.com/authorize')
  await oauthModal.locator('#tokenEndpoint').fill('http://sso.example.com/token')
  await oauthModal.locator('#userinfoEndpoint').fill('http://sso.example.com/userinfo')
  await oauthModal.locator('.ant-form-item:has(#userinfoAuth) .ant-select-selector').click()
  await page
    .locator('.ant-select-dropdown:visible:not([class*="-leave"]) .ant-select-item-option')
    .filter({ hasText: 'x-auth-token 请求头' })
    .click()
  await page.getByRole('button', { name: '确认新增' }).click()
  await expect.poll(() => updates.length).toBe(4)
  expect(updates[3].path).toBe('admin/auth-providers')
  expect(updates[3].body).toMatchObject({
    type: 'OAUTH2',
    name: '企业 OAuth2',
    config: {
      clientId: 'oauth-client',
      userinfoAuth: 'x-auth-token',
      authorizationEndpoint: 'http://sso.example.com/authorize',
      tokenEndpoint: 'http://sso.example.com/token',
      userinfoEndpoint: 'http://sso.example.com/userinfo',
    },
  })
})

test('登录页按配置展示外部登录并处理回调错误', async ({ page }) => {
  let returnTo = ''
  await page.route('**/api/**', async (route) => {
    const req = route.request(),
      path = new URL(req.url()).pathname.replace('/api/v1/', '')
    if (req.method() === 'GET' && path === 'auth/config') {
      await route.fulfill({
        json: {
          code: 'OK',
          data: {
            localEnabled: true,
            providers: [{ id: '1', type: 'OIDC', name: '企业统一登录', buttonLabel: '企业登录' }],
          },
        },
      })
      return
    }
    if (req.method() === 'POST' && path === 'auth/oauth/1/start') {
      returnTo = req.postDataJSON()?.returnTo || ''
      await route.fulfill({
        json: { code: 'OK', data: { authorizeUrl: 'https://idp.example.com/authorize?state=1' } },
      })
      return
    }
    await route.fulfill({ status: 404, json: { code: 'HTTP_404', message: '未模拟', data: null } })
  })
  await page.route('https://idp.example.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<h1>IdP</h1>' }),
  )
  await page.goto('/')
  await expect(page.getByPlaceholder('请输入密码')).toBeVisible()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.screenshot({ path: 'output/playwright/login-desktop.png', animations: 'disabled' })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: 'output/playwright/login-mobile.png', animations: 'disabled' })
  await page.getByRole('button', { name: '企业登录' }).click()
  await expect(page).toHaveURL(/idp\.example\.com/)
  expect(returnTo).toBe('/')
  await page.goto('/auth/callback?error=1&message=' + encodeURIComponent('账号尚未绑定'))
  await expect(page.locator('.ant-message')).toContainText('账号尚未绑定')
  await expect(page.getByPlaceholder('请输入密码')).toBeVisible()
  await expect(page.getByRole('button', { name: '企业登录' })).toBeVisible()
})

test('按名称和模型标识搜索，保留自定义名称，标识去重并隔离服务商', async ({ page }) => {
  const updates = await mock(page, true)
  const options = [
    { name: 'DeepSeek V3', modelKey: 'deepseek-v3' },
    { name: 'DeepSeek R1', modelKey: 'deepseek-r1' },
    { name: '深度求索 · 推理模型', modelKey: 'deepseek-reasoner' },
    { name: '通义千问', modelKey: 'qwen-plus' },
  ]
  await page.route('**/ai/providers/*/models', (route) =>
    route.fulfill({
      json: {
        code: 'OK',
        data: {
          items: route.request().url().includes('/1/')
            ? options
            : [{ name: '私有模型', modelKey: 'deepseek-v3' }],
        },
      },
    }),
  )
  await page.goto('/ai')
  await page.getByText('新增模型', { exact: true }).click()
  const editor = page.locator('.pi-editor')
  const search = editor.locator('#modelKey')
  const name = editor.locator('#name')
  const option = page.locator('.ant-select-dropdown:visible .pi-model-option')
  const choose = async (label: string) => {
    await editor.locator('.ant-select').first().click()
    await page
      .locator('.ant-select-dropdown:visible .ant-select-item-option')
      .filter({ hasText: label })
      .click()
  }
  await expect(search).toBeDisabled()
  await choose('默认百炼服务')
  await search.fill('deepseek')
  await expect(option).toHaveCount(3)
  await expect(option.first()).toContainText('已添加')
  await expect(page.locator('.ant-select-item-option-disabled:visible')).toHaveCount(1)
  const activeDropdown = page.locator('.ant-select-dropdown:visible:not([class*="-leave"])')
  await expect(activeDropdown).toHaveCount(1)
  await expect(activeDropdown).toHaveCSS('opacity', '1')
  await page.screenshot({
    path: 'output/playwright/model-search.png',
    clip: (await editor.boundingBox()) ?? undefined,
  })
  await option.filter({ hasText: 'deepseek-r1' }).click()
  await expect(name).toHaveValue('DeepSeek R1')
  await search.fill('推理')
  await expect(option).toHaveCount(1)
  await option.first().click()
  await expect(name).toHaveValue('深度求索 · 推理模型')
  await name.fill('财务需求分析模型')
  await search.fill('QWEN')
  await option.first().click()
  await expect(name).toHaveValue('财务需求分析模型')
  await choose('自建网关')
  await expect(editor.locator('.pi-model-picker .ant-select-selection-item')).toHaveCount(0)
  await search.fill('无匹配')
  await expect(page.getByText('未找到匹配型号，可切换为手动输入')).toBeVisible()
  await search.fill('v3')
  await expect(option).toHaveCount(1)
  await option.filter({ hasText: '私有模型' }).click()
  await editor.getByText('保存配置').click()
  await expect.poll(() => updates.length).toBe(1)
  expect(updates[0]).toMatchObject({
    path: 'ai/models',
    body: { providerId: '2', name: '财务需求分析模型', modelKey: 'deepseek-v3' },
  })
})

test('列表失败可刷新，空列表可手动添加，手动输入也阻止重复', async ({ page }) => {
  const updates = await mock(page, true)
  let count = 0
  await page.route('**/ai/providers/1/models', (route) =>
    route.fulfill(
      ++count === 1
        ? { status: 502, json: { message: '服务商未提供列表' } }
        : { json: { data: { items: [] } } },
    ),
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/ai')
  await page.getByText('新增模型', { exact: true }).click()
  const editor = page.locator('.pi-editor')
  await editor.locator('.ant-select').first().click()
  await page.locator('.ant-select-item-option').filter({ hasText: '默认百炼服务' }).click()
  await expect(editor).toContainText('服务商未提供列表')
  await editor.getByRole('button', { name: '刷新模型列表' }).click()
  await expect(editor).toContainText('服务商没有返回模型')
  await editor.getByText('手动输入', { exact: true }).click()
  await editor.locator('#modelKey').fill('DEEPSEEK-V3')
  await editor.locator('#name').fill('备用模型')
  await editor.getByText('保存配置').click()
  await expect(editor).toContainText('该模型已添加到当前服务商')
  expect(updates).toHaveLength(0)
  await editor.locator('#modelKey').fill('private-chat')
  await editor.getByText('保存配置').click()
  await expect.poll(() => updates.length).toBe(1)
  expect(updates[0].body).toMatchObject({ modelKey: 'private-chat', name: '备用模型', providerId: '1' })
})

test('切换服务商后迟到的列表不会覆盖当前结果，搜索词不能直接保存', async ({ page }) => {
  const updates = await mock(page, true)
  let release!: () => void
  const waiting = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/ai/providers/1/models', async (route) => {
    await waiting
    await route.fulfill({ json: { data: { items: [{ modelKey: 'stale', name: '旧服务型号' }] } } })
  })
  await page.route('**/ai/providers/2/models', (route) =>
    route.fulfill({ json: { data: { items: [{ modelKey: 'latest', name: '当前型号' }] } } }),
  )
  await page.goto('/ai')
  await page.getByText('新增模型', { exact: true }).click()
  const editor = page.locator('.pi-editor')
  const provider = editor.locator('.ant-select').first()
  await provider.click()
  await page.locator('.ant-select-item-option').filter({ hasText: '默认百炼服务' }).click()
  await expect(editor).toContainText('正在获取模型列表')
  await provider.click()
  await page.locator('.ant-select-item-option').filter({ hasText: '自建网关' }).click()
  const search = editor.locator('#modelKey')
  await search.fill('型号')
  await expect(page.locator('.pi-model-option')).toContainText('当前型号')
  const end = page.waitForResponse('**/ai/providers/1/models')
  release()
  await end
  await expect(page.locator('.pi-model-option')).toHaveCount(1)
  await expect(page.locator('.pi-model-option')).toContainText('当前型号')
  await editor.locator('#name').fill('自定义名称')
  await editor.getByText('保存配置').click()
  await expect(editor).toContainText('请选择模型，或切换为手动输入')
  expect(updates).toHaveLength(0)
})
