import { workflow, day } from '../packages/shared'
import { it, expect, afterAll, beforeAll, describe } from 'vitest'
import request from 'supertest'
import { application } from '../apps/api/src/app'
import { AuthService } from '../apps/api/src/auth/service'
import { db } from '../apps/api/src/core'
import { randomUUID } from 'node:crypto'
import { Workbook } from 'exceljs'
describe.skipIf(process.env.REQSTACK_TEST !== '1')('独立 MySQL 接口验收', () => {
  let app: Awaited<ReturnType<typeof application>>, admin: string, domainId: string, other: string, me: string
  const key = randomUUID()
  const api = (token = admin) => ({
    remove: (path: string) =>
      request(app.getHttpServer())
        .delete('/api/v1/' + path)
        .set('Authorization', 'Bearer ' + token),
    get: (path: string) =>
      request(app.getHttpServer())
        .get('/api/v1/' + path)
        .set('Authorization', 'Bearer ' + token),
    post: (path: string, body: any, idem = '') =>
      request(app.getHttpServer())
        .post('/api/v1/' + path)
        .set('Authorization', 'Bearer ' + token)
        .set('Idempotency-Key', idem)
        .send(body),
    edit: (path: string, body: any) =>
      request(app.getHttpServer())
        .patch('/api/v1/' + path)
        .set('Authorization', 'Bearer ' + token)
        .send(body),
  })
  const login = async (username: string, password: string) =>
    (await api('').post('auth/login', { username, password }).expect(201)).body.data.token
  beforeAll(async () => {
    app = await application()
    admin = await login('admin', process.env.ADMIN_PASSWORD!)
    const meta = (await api().get('meta').expect(200)).body.data
    domainId = meta.domains[0].id
    other = meta.domains[1].id
    me = meta.me.id
  })
  afterAll(async () => {
    await app?.close()
    await db.$disconnect()
  })
  it('流程配置独立生效，补齐、自动开始、挂起和重开均由服务端约束', async () => {
    const before = (await api().get('meta')).body.data.config
    const original = workflow(before)
    const rules = {
      ...original,
      autoStart: false,
      directDone: false,
      allowLinks: false,
      reopen: false,
      requireHoldReason: false,
      requireReviewDate: false,
      requireNote: true,
      requiredFields: ['title'],
    }
    const created = (await api().post('requirements', { title: '流程规则' }).expect(201)).body.data
    const p = 'requirements/' + created.id
    const finish = { status: 'DONE', completionType: 'CANCELLED', reason: '无需继续' }
    try {
      await api()
        .post('admin/workflow', { ...rules, requiredFields: ['bad'] })
        .expect(400)
      await api().post('admin/workflow', rules).expect(201)
      await api().post('admin/config', { stale: before.stale, soon: before.soon }).expect(201)
      expect(workflow((await api().get('meta')).body.data.config)).toEqual(rules)
      await api()
        .post(p + '/transitions', { version: 1, ...finish })
        .expect(400)
      await api()
        .post(p + '/follow-ups', { version: 1, content: '仅记录' })
        .expect(201)
      expect((await api().get(p)).body.data.status).toBe('PENDING')
      await api()
        .edit(p + '/hold', { version: 2, isHeld: true })
        .expect(200)
      await api()
        .post(p + '/transitions', { version: 3, status: 'IN_PROGRESS' })
        .expect(201)
      await api()
        .post(p + '/external-links', { version: 4, ticket: 'X', url: 'https://example.invalid' })
        .expect(400)
      await api()
        .post(p + '/transitions', { version: 4, ...finish, reason: ' ' })
        .expect(400)
      const done = (
        await api()
          .post(p + '/transitions', { version: 4, ...finish })
          .expect(201)
      ).body.data
      expect(done).toMatchObject({ status: 'DONE', isHeld: false, deliveredAt: null, todos: [], moves: [] })
      await api()
        .post(p + '/transitions', { version: 5, status: 'IN_PROGRESS' })
        .expect(400)
    } finally {
      await api().post('admin/workflow', original).expect(201)
    }
  })
  it('直接完成、改名停用及重复办结后回顾按最后一次类型去重', async () => {
    const board = (
      await api()
        .post('admin/domains', { name: '办结统计' + key })
        .expect(201)
    ).body.data.id
    const kind = (
      await api().post('admin/dict', { kind: 'completion', name: '流程终止', delivery: false }).expect(201)
    ).body.data
    const period = '?domainId=' + board + '&from=' + day() + '&to=' + day()
    const create = async () =>
      'requirements/' +
      (
        await api()
          .post('requirements', {
            domainId: board,
            ownerId: me,
            type: 'T1',
            title: '当日办结',
            originalContent: '当日办结',
            submitterName: '甲',
          })
          .expect(201)
      ).body.data.id
    const p = await create()
    const normal = { status: 'DONE', completionType: 'NORMAL', version: 1 }
    await api()
      .post(p + '/transitions', normal)
      .expect(201)
    await api()
      .post(p + '/transitions', { status: 'IN_PROGRESS', version: 2 })
      .expect(201)
    await api()
      .post(p + '/transitions', { ...normal, version: 3, completionType: kind.code })
      .expect(201)
    await api().post('admin/dict', { id: kind.id, name: '改名', delivery: true, active: false }).expect(201)
    await api()
      .remove('admin/dict/' + kind.id)
      .expect(409)
    expect((await api().get(p)).body.data).toMatchObject({
      completionName: '流程终止',
      countsAsDelivery: false,
    })
    const next = await create()
    await api()
      .post(next + '/transitions', { ...normal, completionType: kind.code })
      .expect(400)
    await api()
      .post(next + '/transitions', normal)
      .expect(201)
    const recap = (
      await api()
        .get('recaps' + period)
        .expect(200)
    ).body.data
    expect(recap.counts).toMatchObject({ closed: 2, delivered: 1, other: 1 })
    const file = await api()
      .get('recaps/export' + period)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = []
        res.on('data', (c) => chunks.push(c))
        res.on('end', () => cb(null, Buffer.concat(chunks)))
      })
      .expect(200)
    const xlsx = new Workbook()
    await xlsx.xlsx.load(file.body)
    expect(xlsx.worksheets[0].getRow(2).values).toEqual([, 2, 1, 1, 2, 1, 0])
  })
  it('管理员可删除未使用的板块、标签和类型，固定字典及其他资源受保护', async () => {
    const pw = randomUUID(),
      username = 'user' + randomUUID()
    await api()
      .post('admin/users', { name: username, username, password: pw, roles: ['SUBMITTER'] })
      .expect(201)
    const user = api(await login(username, pw))
    await user.post('admin/workflow', workflow({})).expect(403)
    for (const kind of ['domains', 'tags', 'dict']) {
      const path = 'admin/' + kind
      const row = (
        await api()
          .post(path, { name: '临时' + kind + key })
          .expect(201)
      ).body.data
      await user.remove(path + '/' + row.id).expect(403)
      await api()
        .remove(path + '/' + row.id)
        .expect(200)
      await api()
        .remove(path + '/' + row.id)
        .expect(404)
      const meta = (await api().get('meta')).body.data
      expect(meta[kind].some((x: { id: string }) => x.id === row.id)).toBe(false)
    }
    const meta = (await api().get('meta')).body.data
    for (const kind of ['status', 'priority']) {
      const item = meta.dict.find((x: { kind: string }) => x.kind === kind)
      await api()
        .remove('admin/dict/' + item.id)
        .expect(400)
    }
    await api()
      .remove('admin/users/' + me)
      .expect(400)
    await api().remove('admin/tags/invalid').expect(400)
  })
  it('管理员仅可删除已停用且未被需求引用的用户', async () => {
    const make = async (tag: string) => {
      const username = 'del.' + tag + '.' + key
      const password = randomUUID()
      await api()
        .post('admin/users', {
          name: '待删除' + tag,
          username,
          password,
          roles: ['SUBMITTER'],
        })
        .expect(201)
      const list = (await api().get('admin/users').expect(200)).body.data
      return {
        username,
        password,
        id: list.find((u: { username: string }) => u.username === username).id,
      }
    }
    const disable = (u: { id: string }) =>
      api()
        .post('admin/users', { id: u.id, name: '已停用', roles: ['SUBMITTER'], domains: [], active: false })
        .expect(201)
    const active = await make('a')
    await api().remove('admin/users/' + active.id).expect(400)
    const referenced = await make('b')
    await api()
      .post('requirements', { title: '参与引用' + key, collaboratorIds: [referenced.id] })
      .expect(201)
    await disable(referenced)
    const blocked = await api().remove('admin/users/' + referenced.id).expect(409)
    expect(blocked.body.message).toContain('无法删除')
    const free = await make('c')
    const otherToken = await login(active.username, active.password)
    await api(otherToken).remove('admin/users/' + free.id).expect(403)
    await disable(free)
    await api().remove('admin/users/' + free.id).expect(200)
    await api().remove('admin/users/' + free.id).expect(404)
    const meta = (await api().get('meta')).body.data
    expect(meta.users.some((u: { id: string }) => u.id === free.id)).toBe(false)
    expect(meta.users.some((u: { id: string }) => u.id === active.id)).toBe(true)
  })
  it('管理员批量调整角色支持追加、移除、替换，校验本人、缺失用户与整批原子性', async () => {
    const make = async (tag: string) => {
      const username = 'batch.' + tag + '.' + key,
        password = randomUUID(),
        email = tag + '.' + key + '@example.com'
      await api()
        .post('admin/users', {
          name: '批量' + tag,
          username,
          password,
          email,
          roles: ['SUBMITTER'],
          domains: [domainId],
        })
        .expect(201)
      const row = (await api().get('admin/users').expect(200)).body.data.find(
        (u: any) => u.username === username,
      )
      return {
        id: row.id as string,
        name: row.name as string,
        username,
        password,
        email,
        row,
        token: await login(username, password),
      }
    }
    const find = async (id: string) =>
      (await api().get('admin/users').expect(200)).body.data.find((u: any) => u.id === id)
    const batch = (body: any) => api().post('admin/users/batch-roles', body)
    const a = await make('a'),
      b = await make('b'),
      c = await make('c')
    await api(a.token)
      .post('admin/users/batch-roles', { ids: [b.id], operation: 'add', roles: ['TEAM'] })
      .expect(403)
    for (const body of [
      { ids: [], operation: 'add', roles: ['TEAM'] },
      { ids: [a.id], operation: 'add', roles: [] },
      { ids: [a.id], operation: 'bad', roles: ['TEAM'] },
      { ids: ['abc'], operation: 'add', roles: ['TEAM'] },
      { ids: Array.from({ length: 201 }, (_, i) => String(i + 1)), operation: 'add', roles: ['TEAM'] },
      { ids: [a.id], operation: 'add', roles: ['NOT_EXIST_ROLE'] },
      { ids: [a.id], operation: 'remove', roles: ['NOT_EXIST_ROLE'] },
    ])
      await batch(body).expect(400)
    const self = await batch({ ids: [me, a.id], operation: 'add', roles: ['TEAM'] }).expect(400)
    expect(self.body.message).toContain('当前登录管理员')
    await batch({ ids: [a.id, '900000000000000000'], operation: 'add', roles: ['TEAM'] }).expect(400)
    expect((await find(a.id)).roles).toEqual(['SUBMITTER'])

    const before = await find(a.id)
    expect(
      (await batch({ ids: [a.id, b.id, c.id], operation: 'add', roles: ['TEAM'] }).expect(201)).body
        .data,
    ).toEqual({ updated: 3, skipped: 0 })
    const afterAdd = await find(a.id)
    expect([...afterAdd.roles].sort()).toEqual(['SUBMITTER', 'TEAM'])
    expect(afterAdd).toMatchObject({
      name: before.name,
      username: before.username,
      email: before.email,
      active: true,
      global: false,
      domains: before.domains,
      hasPassword: true,
      inactiveRoles: [],
      identities: before.identities,
    })
    await api(a.token).get('meta').expect(401)
    const tokenA = await login(a.username, a.password),
      tokenB = await login(b.username, b.password)
    expect(
      [...(await api(tokenA).get('meta').expect(200)).body.data.me.roles].sort(),
    ).toEqual(['SUBMITTER', 'TEAM'])

    expect(
      (await batch({ ids: [a.id, b.id], operation: 'add', roles: ['TEAM'] }).expect(201)).body.data,
    ).toEqual({ updated: 0, skipped: 2 })
    await api(tokenA).get('meta').expect(200)
    await api(tokenB).get('meta').expect(200)

    expect(
      (await batch({ ids: [a.id, b.id], operation: 'replace', roles: ['TEAM'] }).expect(201)).body
        .data,
    ).toEqual({ updated: 2, skipped: 0 })
    await api(tokenA).get('meta').expect(401)
    expect((await find(a.id)).roles).toEqual(['TEAM'])

    const atomic = await batch({ ids: [b.id, c.id], operation: 'remove', roles: ['TEAM'] }).expect(400)
    expect(atomic.body.message).toContain('至少保留一个角色')
    expect((await find(b.id)).roles).toEqual(['TEAM'])
    expect([...(await find(c.id)).roles].sort()).toEqual(['SUBMITTER', 'TEAM'])
    await batch({ ids: [a.id], operation: 'remove', roles: ['TEAM'] }).expect(400)
    expect((await find(a.id)).roles).toEqual(['TEAM'])

    expect(
      (await batch({ ids: [c.id], operation: 'remove', roles: ['TEAM'] }).expect(201)).body.data,
    ).toEqual({ updated: 1, skipped: 0 })
    expect((await find(c.id)).roles).toEqual(['SUBMITTER'])
    await batch({ ids: [a.id], operation: 'add', roles: ['SUBMITTER'] }).expect(201)
    expect([...(await find(a.id)).roles].sort()).toEqual(['SUBMITTER', 'TEAM'])
    const tokenA2 = await login(a.username, a.password)
    expect(
      (await batch({ ids: [a.id], operation: 'remove', roles: ['TEAM'] }).expect(201)).body.data,
    ).toEqual({ updated: 1, skipped: 0 })
    expect((await find(a.id)).roles).toEqual(['SUBMITTER'])
    await api(tokenA2).get('meta').expect(401)
  })
  it('批量移除可清理已停用角色，但追加或替换不能选择停用角色', async () => {
    const suffix = randomUUID().slice(0, 8)
    const custom = (
      await api()
        .post('admin/roles', { name: '停用角色' + suffix, permissions: ['submit'] })
        .expect(201)
    ).body.data
    const username = 'inactive.' + suffix,
      password = randomUUID()
    await api()
      .post('admin/users', {
        name: '停用角色用户' + suffix,
        username,
        password,
        roles: ['SUBMITTER', custom.code],
        domains: [domainId],
      })
      .expect(201)
    const userId = (await api().get('admin/users').expect(200)).body.data.find(
      (u: any) => u.username === username,
    ).id
    await db.role.update({ where: { code: custom.code }, data: { active: false } })
    const listed = (await api().get('admin/users').expect(200)).body.data.find(
      (u: any) => u.id === userId,
    )
    expect(listed.roles).toEqual(['SUBMITTER'])
    expect(listed.inactiveRoles).toEqual([custom.code])
    try {
      await api()
        .post('admin/users/batch-roles', { ids: [userId], operation: 'add', roles: [custom.code] })
        .expect(400)
      await api()
        .post('admin/users/batch-roles', {
          ids: [userId],
          operation: 'replace',
          roles: [custom.code],
        })
        .expect(400)
      expect(
        (
          await api()
            .post('admin/users/batch-roles', {
              ids: [userId],
              operation: 'remove',
              roles: [custom.code],
            })
            .expect(201)
        ).body.data,
      ).toEqual({ updated: 1, skipped: 0 })
      const after = (await api().get('admin/users').expect(200)).body.data.find(
        (u: any) => u.id === userId,
      )
      expect(after.roles).toEqual(['SUBMITTER'])
      expect(after.inactiveRoles).toEqual([])
    } finally {
      await api()
        .post('admin/users', {
          id: userId,
          name: '停用角色用户' + suffix,
          username,
          roles: ['SUBMITTER'],
          domains: [domainId],
          active: true,
          global: false,
        })
        .expect(201)
      await api().remove('admin/roles/' + custom.code).expect(200)
    }
  })
  it('关联需求进入回收站后仍保护板块、标签及需求类型', async () => {
    const create = async (kind: string) =>
      (
        await api()
          .post('admin/' + kind, { name: '保留' + kind + key })
          .expect(201)
      ).body.data
    const d = await create('domains'),
      tag = await create('tags'),
      type = await create('dict')
    const req = (
      await api()
        .post('requirements', {
          title: '保留关联',
          originalContent: '保留关联',
          domainId: d.id,
          type: type.code,
          tagIds: [tag.id],
        })
        .expect(201)
    ).body.data
    const verify = async () => {
      for (const [kind, item] of [
        ['domains', d],
        ['tags', tag],
        ['dict', type],
      ]) {
        const res = await api()
          .remove('admin/' + kind + '/' + item.id)
          .expect(409)
        expect(res.body.message).toContain('回收站')
      }
    }
    await verify()
    await api()
      .remove('requirements/' + req.id)
      .send({ version: req.version })
      .expect(200)
    await verify()
  })
  it('业务板块不能删除仍在授权的范围，已删除的板块不能再分配给密钥', async () => {
    const create = async (suffix: string) =>
      (
        await api()
          .post('admin/domains', { name: key + suffix })
          .expect(201)
      ).body.data.id as string
    const check = async (id: string, label: string) => {
      expect(
        (
          await api()
            .remove('admin/domains/' + id)
            .expect(409)
        ).body.message,
      ).toContain(label)
    }
    const d = await create('用户')
    const username = 'owner' + randomUUID()
    await api()
      .post('admin/users', {
        name: username,
        username,
        password: randomUUID(),
        roles: ['OWNER'],
        domains: [d],
      })
      .expect(201)
    await check(d, '用户授权')
    const t = await create('密钥')
    const token = (domain: string) =>
      api().post('admin/tokens', {
        name: key,
        domains: [domain],
        scopes: ['read'],
        expiresAt: new Date(Date.now() + 600000),
      })
    await token(t).expect(201)
    await check(t, 'API 密钥')
    const oid = await create('登录')
    const provider = await db.authProvider.create({
      data: { name: key, type: 'OIDC', config: { provisioning: { defaultDomains: [oid] } } },
    })
    try {
      await check(oid, '登录方式')
    } finally {
      await db.authProvider.delete({ where: { id: provider.id } })
    }
    await api()
      .remove('admin/domains/' + oid)
      .expect(200)
    await token(oid).expect(400)
    const toolDomain = await create('工具')
    const tool = await db.aiTool.create({
      data: {
        name: key,
        toolKey: key,
        description: '测试工具',
        inputSchema: {},
        schemaHash: key,
        effect: 'READ',
        permission: 'READ',
        scenes: ['internal'],
        domains: [toolDomain],
      },
    })
    try {
      await check(toolDomain, '工具授权')
    } finally {
      await db.aiTool.delete({ where: { id: tool.id } })
    }
  })
  it('快速代录、认领、缺项跟进、挂起、工单、完成、重开及恢复', async () => {
    const body = { title: '原始标题', originalContent: '  原始标题\n详细背景', submitterName: '外部同事' }
    const created = (await api().post('requirements', body, key).expect(201)).body.data
    expect(created.title).toBe('原始标题')
    expect(created.submitterId).toBeNull()
    expect((await api().post('requirements', body, key)).body.data.id).toBe(created.id)
    const p = 'requirements/' + created.id
    const claims = await Promise.all([1, 2].map(() => api().post(p + '/claim', { version: 1 })))
    expect(claims.map((r) => r.status).sort()).toEqual([201, 409])
    const transition = (version: number, status: string, args = {}) =>
      api().post(p + '/transitions', { version, status, ...args })
    await transition(2, 'EVALUATING').expect(400)
    await transition(2, 'IN_PROGRESS').expect(201)
    await transition(3, 'DONE', { completionType: 'NORMAL' }).expect(400)
    await api().edit(p, { version: 3, domainId, type: 'T1' }).expect(200)
    await api()
      .post(p + '/external-links', { version: 4, ticket: 'TASK-1', url: 'https://example.invalid/tasks/1' })
      .expect(201)
    await api()
      .edit(p + '/follow-up-plan', { version: 5, plannedOnlineDate: '2030-01-01' })
      .expect(200)
    await api()
      .edit(p + '/hold', { version: 6, isHeld: true })
      .expect(400)
    await api()
      .edit(p + '/hold', { version: 6, isHeld: true, holdReason: '等待回传', nextFollowUpAt: '2099-01-01' })
      .expect(200)
    await api().edit(p, { version: 7, nextFollowUpAt: null }).expect(400)
    await api()
      .edit(p + '/hold', { version: 7, isHeld: false })
      .expect(200)
    const done = (await transition(8, 'DONE', { completionType: 'NORMAL' }).expect(201)).body.data
    expect(done.countsAsDelivery).toBe(true)
    expect(done.todos).toEqual([])
    const reopened = (await transition(9, 'IN_PROGRESS').expect(201)).body.data
    expect(reopened.closedAt).toBeNull()
    expect(reopened.completionType).toBeNull()
    await api()
      .edit(p + '/follow-up-plan', { version: 10, plannedOnlineDate: null })
      .expect(200)
    await transition(11, 'DONE', { completionType: 'DECLINED', reason: '不符合业务要求' }).expect(201)
    await api().edit(p, { version: 12, title: '禁止' }).expect(400)
    await request(app.getHttpServer())
      .delete('/api/v1/' + p)
      .set('Authorization', 'Bearer ' + admin)
      .send({ version: 12 })
      .expect(200)
    await api().get(p).expect(404)
    await api()
      .post(p + '/restore', { version: 13 })
      .expect(201)
    expect((await api().get(p + '/history')).body.data.length).toBe(14)
  })
  it('板块隔离、附件、导出、Agent 幂等与人工采纳', async () => {
    const token = async (d: string) =>
      (
        await api()
          .post('admin/tokens', {
            name: key,
            domains: [d],
            scopes: ['read', 'create', 'analyze', 'export'],
            expiresAt: new Date(Date.now() + 600000),
          })
          .expect(201)
      ).body.data.token
    const agent = api(await token(domainId)),
      blocked = api(await token(other))
    const row = (await agent.post('requirements', { title: key, originalContent: key, domainId }).expect(201)).body.data
    const p = 'requirements/' + row.id
    await blocked.get(p).expect(404)
    await blocked
      .post(p + '/agent-results', { analysisId: key, schemaVersion: '1.0', sourceVersion: 1 })
      .expect(404)
    expect((await blocked.get('requirements?q=' + key)).body.data.total).toBe(0)
    const sheet = await blocked
      .get('requirements/export?q=' + key)
      .buffer(true)
      .parse(binary)
      .expect(200)
    const book = new Workbook()
    await book.xlsx.load(sheet.body)
    expect(book.worksheets[0].rowCount).toBe(1)
    const file = (
      await request(app.getHttpServer())
        .post('/api/v1/' + p + '/attachments')
        .set('Authorization', 'Bearer ' + admin)
        .field('version', '1')
        .attach('file', Buffer.from('abc'), 'demo.txt')
        .expect(201)
    ).body.data
    await blocked.get(p + '/attachments/' + file.id).expect(404)
    expect(row.lastFollowUpAt).toBeUndefined()
    const beforeAnalysis = (await api().get(p)).body.data
    const payload = { analysisId: key, sourceVersion: 2, schemaVersion: '1.0', suggestedPriority: 'P0' }
    const result = (await agent.post(p + '/agent-results', payload).expect(201)).body.data
    await agent.post(p + '/agent-results', payload).expect(201)
    await agent.edit(p, { version: 2, priority: 'P0' }).expect(403)
    const current = (await api().get(p + '/context')).body.data
    expect(current.results.length).toBe(1)
    expect(current.priority).toBe('P2')
    expect(current.lastFollowUpAt).toBe(beforeAnalysis.lastFollowUpAt)
    await api()
      .post(p + '/agent-results/' + result.id + '/adopt', { fields: ['priority'], version: 2 })
      .expect(201)
    expect((await api().get(p)).body.data.priority).toBe('P0')
  })
  it('多角色分派、受邀协同、本人跟进和越权拦截', async () => {
    const make = async (role: string, domains: string[] = []) => {
      const username = role + randomUUID(),
        password = randomUUID()
      await api()
        .post('admin/users', { name: username, username, password, roles: [role], domains })
        .expect(201)
      const session = api(await login(username, password))
      const user = (await session.get('meta')).body.data.me
      return { session, user }
    }
    const { session: owner, user: o } = await make('OWNER', [domainId])
    const { session: submitter, user: s } = await make('SUBMITTER')
    const { session: partner, user: colleague } = await make('SUBMITTER')
    const row = (await submitter.post('requirements', { title: '分派测试' }).expect(201)).body.data
    const p = 'requirements/' + row.id
    expect(row.submitterId).toBe(s.id)
    await owner.get(p).expect(404)
    await partner.get(p).expect(404)
    await submitter.edit(p, { version: 1, ownerId: o.id }).expect(403)
    await api()
      .edit(p, { version: 1, domainId, type: 'T1', collaboratorIds: [colleague.id], stakeholderIds: [s.id] })
      .expect(200)
    await owner.post(p + '/claim', { version: 2 }).expect(201)
    await owner.post(p + '/transitions', { version: 3, status: 'IN_PROGRESS' }).expect(201)
    await submitter.edit(p, { version: 4, title: '无权编辑' }).expect(403)
    expect(
      (await partner.get('requirements?view=collaborating')).body.data.items.map((v: any) => v.id),
    ).toContain(row.id)
    await partner
      .post(p + '/follow-ups', { version: 4, content: '协作核对', nextFollowUpAt: '2027-01-01' })
      .expect(403)
    await partner.post(p + '/follow-ups', { version: 4, content: '协作核对' }).expect(201)
    expect(JSON.stringify((await submitter.get(p)).body.data)).not.toContain('协作核对')
    await owner
      .edit(p + '/hold', { version: 5, isHeld: true, holdReason: '缺少资料', nextFollowUpAt: '2099-01-01' })
      .expect(200)
    await owner.edit(p + '/hold', { version: 6, isHeld: false }).expect(200)
    await owner.edit(p + '/follow-up-plan', { version: 7, plannedOnlineDate: '2027-01-01' }).expect(200)
    await owner
      .post(p + '/external-links', { version: 8, ticket: 'TEST-1', url: 'https://example.org/issue' })
      .expect(201)
    await submitter
      .post(p + '/transitions', { version: 9, status: 'DONE', completionType: 'NORMAL' })
      .expect(403)
    await owner.post(p + '/transitions', { version: 9, status: 'DONE', completionType: 'NORMAL' }).expect(201)
    await partner.get('admin/tokens').expect(403)
  })
  it('产研团队可查看全池，仅能管理本人负责需求，且不能越权', async () => {
    const username = 'TEAM' + randomUUID(),
      password = randomUUID()
    await api()
      .post('admin/users', { name: username, username, password, roles: ['TEAM'] })
      .expect(201)
    const teamToken = await login(username, password),
      team = api(teamToken),
      teamMe = (await team.get('meta').expect(200)).body.data.me
    expect(teamMe.roles).toContain('TEAM')
    expect(teamMe.viewAll).toBe(true)
    expect(teamMe.handleOwn).toBe(true)
    expect(teamMe.manager).toBe(false)

    const marker = key + randomUUID()
    const created = (
      await api()
        .post('requirements', { title: marker, originalContent: marker, domainId: other, type: 'T1', priority: 'P1' })
        .expect(201)
    ).body.data
    const p = 'requirements/' + created.id
    let current = (
      await api()
        .edit(p, {
          version: created.version,
          ownerId: me,
          risk: 'HIGH',
          riskDesc: '内部风险',
          workload: 5,
          evaluationSummary: '内部评估',
        })
        .expect(200)
    ).body.data
    current = (
      await api()
        .post(p + '/follow-ups', {
          version: current.version,
          content: '内部进展',
          nextStep: '内部计划',
          nextFollowUpAt: '2027-01-01',
        })
        .expect(201)
    ).body.data
    const adminFile = (
      await request(app.getHttpServer())
        .post('/api/v1/' + p + '/attachments')
        .set('Authorization', 'Bearer ' + admin)
        .field('version', String(current.version))
        .attach('file', Buffer.from('secret'), 'internal.txt')
        .expect(201)
    ).body.data

    expect((await team.get('requirements?q=' + marker).expect(200)).body.data.total).toBe(1)
    expect((await team.get('requirements?q=' + marker + '&risk=HIGH').expect(200)).body.data.total).toBe(0)
    const readOnly = (await team.get(p).expect(200)).body.data
    expect(readOnly.canManage).toBe(false)
    expect(readOnly.canSeeInternal).toBe(false)
    for (const field of ['risk', 'riskDesc', 'workload', 'evaluationSummary'])
      expect(readOnly[field]).toBeUndefined()
    expect(readOnly.followUps).toHaveLength(0)
    expect(readOnly.attachments).toHaveLength(0)
    await team.get(p + '/attachments/' + adminFile.id).expect(404)
    await team.edit(p, { version: readOnly.version, title: '越权编辑' }).expect(403)
    await team
      .post(p + '/transitions', { version: readOnly.version, status: 'DONE', completionType: 'NORMAL' })
      .expect(403)
    await team.post(p + '/follow-ups', { version: readOnly.version, content: '越权进展' }).expect(403)
    await team.edit(p, { version: readOnly.version, collaboratorIds: [teamMe.id] }).expect(403)

    const assigned = (await api().edit(p, { version: readOnly.version, ownerId: teamMe.id }).expect(200)).body
      .data
    expect(assigned.canManage).toBe(true)
    expect((await team.get('requirements?q=' + marker + '&risk=HIGH').expect(200)).body.data.total).toBe(1)
    let owned = (await team.get(p).expect(200)).body.data
    expect(owned.canManage).toBe(true)
    expect(owned.canSeeInternal).toBe(true)
    expect(owned.risk).toBe('HIGH')
    expect(owned.riskDesc).toBe('内部风险')
    expect(owned.workload).toBe(5)
    expect(owned.evaluationSummary).toBe('内部评估')
    expect(owned.followUps.some((f: { content: string }) => f.content === '内部进展')).toBe(true)
    expect(owned.attachments.some((f: { filename: string }) => f.filename === 'internal.txt')).toBe(true)

    owned = (await team.edit(p, { version: owned.version, title: marker + '已编辑' }).expect(200)).body.data
    expect(owned.status).toBe('IN_PROGRESS')
    owned = (
      await team
        .edit(p + '/follow-up-plan', { version: owned.version, plannedOnlineDate: '2027-02-01' })
        .expect(200)
    ).body.data
    await team
      .post(p + '/external-links', {
        version: owned.version,
        ticket: 'TEAM-1',
        url: 'https://example.org/team',
      })
      .expect(201)
    owned = (await team.get(p).expect(200)).body.data
    owned = (
      await team
        .post(p + '/follow-ups', {
          version: owned.version,
          content: '产研进展',
          nextStep: '产研下一步',
          nextFollowUpAt: '2027-01-15',
        })
        .expect(201)
    ).body.data
    await request(app.getHttpServer())
      .post('/api/v1/' + p + '/attachments')
      .set('Authorization', 'Bearer ' + teamToken)
      .field('version', String(owned.version))
      .attach('file', Buffer.from('team'), 'team.txt')
      .expect(201)
    owned = (await team.get(p).expect(200)).body.data
    const agentToken = (
      await api()
        .post('admin/tokens', {
          name: key,
          domains: [other],
          scopes: ['read', 'analyze'],
          expiresAt: new Date(Date.now() + 600000),
        })
        .expect(201)
    ).body.data.token
    const result = (
      await api(agentToken)
        .post(p + '/agent-results', {
          analysisId: key,
          sourceVersion: owned.version,
          schemaVersion: '1.0',
          suggestedPriority: 'P0',
        })
        .expect(201)
    ).body.data
    await team
      .post(p + '/agent-results/' + result.id + '/adopt', {
        version: owned.version,
        fields: ['priority'],
      })
      .expect(201)
    expect((await team.get(p).expect(200)).body.data.priority).toBe('P0')

    const latest = (await team.get(p).expect(200)).body.data
    await request(app.getHttpServer())
      .delete('/api/v1/' + p)
      .set('Authorization', 'Bearer ' + teamToken)
      .send({ version: latest.version })
      .expect(403)
    await team.get('requirements?view=trash').expect(403)
    await team.get('admin/tokens').expect(403)

    const replayReq = (
      await api()
        .post('requirements', {
          title: '幂等重放' + randomUUID(),
          originalContent: '幂等重放',
          domainId: other,
          type: 'T1',
          ownerId: teamMe.id,
        })
        .expect(201)
    ).body.data
    const p2 = 'requirements/' + replayReq.id,
      replayKey = 'team-replay-' + randomUUID(),
      replayBody = { version: replayReq.version, content: '幂等进展' }
    const replayed = (await team.post(p2 + '/follow-ups', replayBody, replayKey).expect(201)).body.data
    expect(replayed.canManage).toBe(true)
    await api().edit(p2, { version: replayed.version, ownerId: me }).expect(200)
    await team.post(p2 + '/follow-ups', replayBody, replayKey).expect(403)
  })
  it('Excel 新旧表头可导入，导出保留需求提出人姓名', async () => {
    const x = new Workbook()
    await x.xlsx.load((await api().get('requirements/template').buffer(true).parse(binary)).body)
    const name = '采购同事' + key
    expect(x.worksheets[0].getCell('E1').text).toBe('需求提出人')
    x.worksheets[0].addRow(['', '导入测试', '', '', name])
    x.worksheets[0].addRow(['只有原文', ''])
    const preview = async () =>
      (
        await request(app.getHttpServer())
          .post('/api/v1/requirements/import')
          .set('Authorization', 'Bearer ' + admin)
          .attach('file', Buffer.from(await x.xlsx.writeBuffer()), 'test.xlsx')
          .expect(201)
      ).body.data
    const rows = await preview()
    expect(rows[0].item.submitterName).toBe(name)
    expect(rows[1].error).toBeTruthy()
    x.worksheets[0].getCell('E1').value = '提报人姓名'
    expect(await preview()).toEqual(rows)
    const imported = (
      await api()
        .post('requirements/batch', { items: [rows[0].item], excel: true })
        .expect(201)
    ).body.data[0]
    expect(imported).toMatchObject({
      title: '导入测试',
      originalContent: '',
      submitterId: null,
      submitterName: name,
    })
    const book = new Workbook()
    await book.xlsx.load(
      (
        await api()
          .get('requirements/export?submitterName=' + encodeURIComponent(name))
          .buffer(true)
          .parse(binary)
          .expect(200)
      ).body,
    )
    expect(book.worksheets[0].getCell('E1').text).toBe('需求提出人')
    expect(book.worksheets[0].getCell('E2').text).toBe(name)
  })
  it('角色可视化配置、保护规则与动态权限生效', async () => {
    const suffix = suffixOf(key)
    const roles = (await api().get('admin/roles').expect(200)).body.data
    expect(roles.map((r: any) => r.code)).toEqual(
      expect.arrayContaining(['ADMIN', 'OWNER', 'SUBMITTER', 'TEAM']),
    )
    const builtin = roles.find((r: any) => r.code === 'SUBMITTER')
    expect(builtin).toMatchObject({ name: '提报人', active: true, builtin: true })
    expect(builtin.permissions).toEqual(['submit'])
    const originalAdmin = roles.find((r: any) => r.code === 'ADMIN')

    const custom = (
      await api()
        .post('admin/roles', {
          name: '全池协同' + suffix,
          color: '#123ABC',
          sort: 55,
          active: true,
          permissions: ['submit', 'view_all', 'handle_own'],
        })
        .expect(201)
    ).body.data
    expect(custom).toMatchObject({
      name: '全池协同' + suffix,
      color: '#123abc',
      sort: 55,
      active: true,
      builtin: false,
      permissions: ['submit', 'view_all', 'handle_own'],
      userCount: 0,
      loginReferenced: false,
    })
    expect(custom.code).toBeTruthy()
    const listed = (await api().get('meta').expect(200)).body.data.roles
    expect(listed.find((r: any) => r.code === custom.code)).toMatchObject({
      name: custom.name,
      color: custom.color,
      permissions: custom.permissions,
    })
    await api()
      .post('admin/roles', { name: custom.name, permissions: ['submit'] })
      .expect(400)
    await api()
      .post('admin/roles', { name: '空权限' + suffix, permissions: [] })
      .expect(400)
    await api()
      .post('admin/roles', { name: '未知权限' + suffix, permissions: ['root'] })
      .expect(400)

    const inactive = (
      await api()
        .post('admin/roles', { name: '停用角色' + suffix, active: false, permissions: ['submit'] })
        .expect(201)
    ).body.data
    expect(inactive.active).toBe(false)
    const inactiveUser = 'inactive' + suffix
    await api()
      .post('admin/users', {
        name: inactiveUser,
        username: inactiveUser,
        password: randomUUID(),
        roles: [inactive.code],
      })
      .expect(400)

    const refRole = (
      await api()
        .post('admin/roles', { name: '自动开通' + suffix, permissions: ['submit'] })
        .expect(201)
    ).body.data
    const providerConfig = (mode: string, defaultRoles: string[]) => ({
      clientId: 'reqstack',
      scopes: ['profile'],
      clientAuth: 'basic',
      authorizationEndpoint: 'https://idp.example.com/authorize',
      tokenEndpoint: 'https://idp.example.com/token',
      userinfoEndpoint: 'https://idp.example.com/userinfo',
      provisioning: {
        mode,
        defaultRoles,
        defaultDomains: [],
        allowedEmailDomains: [],
        allowUnverifiedEmail: false,
      },
    })
    const providerName = '角色测试' + suffix
    for (const [mode, defaultRoles] of [
      ['auto', []],
      ['auto', ['ADMIN']],
      ['auto', ['不存在的角色']],
      ['auto', [inactive.code]],
    ] as [string, string[]][]) {
      await api()
        .post('admin/auth-providers', {
          type: 'OAUTH2',
          name: providerName + defaultRoles.join('-') + mode,
          enabled: false,
          sort: 0,
          config: providerConfig(mode, defaultRoles),
        })
        .expect(400)
    }
    await api()
      .remove('admin/roles/' + inactive.code)
      .expect(200)
    const provider = (
      await api()
        .post('admin/auth-providers', {
          type: 'OAUTH2',
          name: providerName,
          enabled: false,
          sort: 0,
          config: providerConfig('auto', [refRole.code]),
        })
        .expect(201)
    ).body.data
    expect(provider.config.provisioning.defaultRoles).toEqual([refRole.code])
    await api()
      .post('admin/roles', { ...refRole, active: false })
      .expect(400)
    await api()
      .post('admin/roles', { ...refRole, permissions: ['submit', 'admin'] })
      .expect(400)
    await api()
      .remove('admin/roles/' + refRole.code)
      .expect(409)

    const auth = app.get(AuthService)
    const externalUsername = 'ext' + suffix
    const provisioned = await auth.resolveUser(
      { id: BigInt(provider.id), type: provider.type },
      provider.config,
      {
        subject: 'sub-' + suffix,
        name: '外部用户',
        email: externalUsername + '@example.com',
        username: externalUsername,
        emailVerified: true,
      },
    )
    const autoUser = (await api().get('admin/users').expect(200)).body.data.find(
      (u: any) => u.id === String(provisioned.id),
    )
    expect(autoUser.roles).toEqual([refRole.code])
    await expect(
      auth.resolveUser(
        { id: BigInt(provider.id), type: provider.type },
        {
          provisioning: {
            mode: 'auto',
            defaultRoles: ['不存在的角色'],
            defaultDomains: [],
            allowedEmailDomains: [],
            allowUnverifiedEmail: false,
          },
        },
        { subject: 'missing-' + suffix, name: '缺失角色', username: 'miss' + suffix },
      ),
    ).rejects.toThrow('自动开通的默认角色不存在')
    await expect(
      auth.resolveUser(
        { id: BigInt(provider.id), type: provider.type },
        {
          provisioning: {
            mode: 'auto',
            defaultRoles: ['ADMIN'],
            defaultDomains: [],
            allowedEmailDomains: [],
            allowUnverifiedEmail: false,
          },
        },
        { subject: 'admin-' + suffix, name: '越权角色', username: 'adm' + suffix },
      ),
    ).rejects.toThrow('自动开通不能选择拥有系统管理权限的角色')
    await api()
      .post('admin/auth-providers', {
        id: provider.id,
        type: provider.type,
        name: provider.name,
        enabled: false,
        sort: 0,
        config: providerConfig('bind', ['SUBMITTER']),
      })
      .expect(201)
    await api()
      .post('admin/users', {
        id: String(provisioned.id),
        name: autoUser.name,
        roles: ['SUBMITTER'],
        active: true,
        global: false,
        domains: [],
      })
      .expect(201)
    await api()
      .remove('admin/roles/' + refRole.code)
      .expect(200)

    const username = 'custom' + suffix,
      password = randomUUID()
    await api()
      .post('admin/users', {
        name: username,
        username,
        password,
        roles: [custom.code],
        domains: [domainId],
      })
      .expect(201)
    const session = api(await login(username, password))
    let meView = (await session.get('meta').expect(200)).body.data
    expect(meView.me.roles).toEqual([custom.code])
    expect(meView.me.viewAll).toBe(true)
    expect(meView.me.handleOwn).toBe(true)
    expect(meView.me.manager).toBe(false)
    const userId = meView.me.id
    let adminUsers = (await api().get('admin/users').expect(200)).body.data
    expect(adminUsers.find((u: any) => u.id === userId).canOwn).toBe(true)

    const edited = (
      await api()
        .post('admin/roles', {
          ...custom,
          name: '板块管理' + suffix,
          color: '#654321',
          permissions: ['manage', 'submit'],
        })
        .expect(201)
    ).body.data
    expect(edited).toMatchObject({
      code: custom.code,
      name: '板块管理' + suffix,
      color: '#654321',
      permissions: ['manage', 'submit'],
    })
    meView = (await session.get('meta').expect(200)).body.data
    expect(meView.me.roles).toEqual([custom.code])
    expect(meView.me.manager).toBe(true)
    expect(meView.me.viewAll).toBe(false)
    expect(meView.me.handleOwn).toBe(false)
    const ownable = (
      await api()
        .post('requirements', {
          title: '板块负责人可负责',
          domainId,
        })
        .expect(201)
    ).body.data
    await api()
      .edit('requirements/' + ownable.id, { version: ownable.version, ownerId: userId })
      .expect(200)
    const otherReq = (
      await api()
        .post('requirements', {
          title: '越权负责人不应可负责',
          domainId: other,
        })
        .expect(201)
    ).body.data
    const denied = await api()
      .edit('requirements/' + otherReq.id, { version: otherReq.version, ownerId: userId })
      .expect(400)
    expect(denied.body.message).toContain('负责人未获该板块授权')

    await api()
      .post('admin/roles', { ...edited, permissions: ['submit'] })
      .expect(201)
    meView = (await session.get('meta').expect(200)).body.data
    expect(meView.me.manager).toBe(false)
    adminUsers = (await api().get('admin/users').expect(200)).body.data
    expect(adminUsers.find((u: any) => u.id === userId).canOwn).toBe(false)
    const thirdReq = (
      await api()
        .post('requirements', {
          title: '无管理权限不可负责',
          domainId,
        })
        .expect(201)
    ).body.data
    await api()
      .edit('requirements/' + thirdReq.id, { version: thirdReq.version, ownerId: userId })
      .expect(400)
    await api()
      .post('admin/roles', { ...edited, permissions: ['submit'], active: false })
      .expect(400)
    await api()
      .remove('admin/roles/' + custom.code)
      .expect(409)
    await api()
      .post('admin/users', {
        id: userId,
        name: username,
        roles: ['SUBMITTER'],
        active: true,
        global: false,
        domains: [domainId],
      })
      .expect(201)
    await api()
      .remove('admin/roles/' + custom.code)
      .expect(200)

    await api().remove('admin/roles/OWNER').expect(400)
    await api()
      .post('admin/roles', { ...originalAdmin, active: false })
      .expect(400)
    await api()
      .post('admin/roles', { ...originalAdmin, permissions: ['manage', 'submit'] })
      .expect(400)
    const adminName = '系统管理员' + suffix
    try {
      const renamed = (
        await api()
          .post('admin/roles', {
            code: originalAdmin.code,
            name: adminName,
            color: '#112233',
            sort: originalAdmin.sort,
            active: true,
            permissions: originalAdmin.permissions,
          })
          .expect(201)
      ).body.data
      expect(renamed).toMatchObject({
        code: 'ADMIN',
        name: adminName,
        color: '#112233',
        permissions: originalAdmin.permissions,
      })
      const refreshed = (await api().get('admin/roles').expect(200)).body.data
      expect(refreshed.find((r: any) => r.code === 'ADMIN')).toMatchObject({
        name: adminName,
        color: '#112233',
      })
    } finally {
      await api()
        .post('admin/roles', {
          code: originalAdmin.code,
          name: originalAdmin.name,
          color: originalAdmin.color,
          sort: originalAdmin.sort,
          active: true,
          permissions: originalAdmin.permissions,
        })
        .expect(201)
    }
  })
})
function suffixOf(value: string) {
  return value
    .replace(/[^a-z0-9]/gi, '')
    .slice(0, 10)
    .toLowerCase()
}
function binary(res: any, done: any) {
  const parts: Buffer[] = []
  res.on('data', (x: Buffer) => parts.push(x))
  res.on('end', () => done(null, Buffer.concat(parts)))
}
