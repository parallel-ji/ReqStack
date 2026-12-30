import { it, expect, afterAll, beforeAll, describe } from 'vitest'
import request from 'supertest'
import { application } from '../apps/api/src/app'
import { db } from '../apps/api/src/core'
import { nextTime, periodRange } from '../apps/api/src/recap'
import { ReportWorker } from '../apps/api/src/reports'
import { shift, Row } from '../packages/shared'
it('按上海时区在跨年周及月末计算原周期', () => {
  expect(periodRange('week', new Date('2026-01-01T00:00Z'))).toEqual({ from: '2025-12-29', to: '2026-01-04' })
  expect(periodRange('month', new Date('2024-01-31T16:01Z'))).toEqual({
    from: '2024-02-01',
    to: '2024-02-29',
  })
  for (const weekday of [0, 31])
    expect(nextTime({ period: 'month', weekday, clock: '17:00' }, new Date('2024-02-02')).toISOString()).toBe(
      '2024-02-29T09:00:00.000Z',
    )
  expect(
    nextTime({ period: 'week', weekday: 5, clock: '17:00' }, new Date('2024-02-02T09:00:00Z')).toISOString(),
  ).toBe('2024-02-09T09:00:00.000Z')
})
describe.skipIf(process.env.REQSTACK_TEST !== '1')('协作与报告验收', () => {
  let app: Awaited<ReturnType<typeof application>>,
    admin: string,
    partner: string,
    submitter: string,
    partnerId: string,
    submitterId: string,
    ownerId: string,
    domainId: string
  const login = async (username: string, password: string) =>
    (await request(app.getHttpServer()).post('/api/v1/auth/login').send({ username, password }).expect(201))
      .body.data.token
  const api = (token: string) => ({
    get: (p: string) =>
      request(app.getHttpServer())
        .get('/api/v1/' + p)
        .set('Authorization', 'Bearer ' + token),
    post: (p: string, b: Row) =>
      request(app.getHttpServer())
        .post('/api/v1/' + p)
        .set('Authorization', 'Bearer ' + token)
        .send(b),
    postKey: (p: string, b: Row, key: string) =>
      request(app.getHttpServer())
        .post('/api/v1/' + p)
        .set('Authorization', 'Bearer ' + token)
        .set('Idempotency-Key', key)
        .send(b),
    patch: (p: string, b: Row) =>
      request(app.getHttpServer())
        .patch('/api/v1/' + p)
        .set('Authorization', 'Bearer ' + token)
        .send(b),
    del: (p: string, b: Row) =>
      request(app.getHttpServer())
        .delete('/api/v1/' + p)
        .set('Authorization', 'Bearer ' + token)
        .send(b),
  })
  const user = async (role = 'SUBMITTER') => {
    const username = crypto.randomUUID(),
      password = crypto.randomUUID()
    await api(admin)
      .post('admin/users', { username, password, roles: [role], domains: [], name: username })
      .expect(201)
    const token = await login(username, password)
    return [token, (await api(token).get('meta')).body.data.me.id]
  }
  beforeAll(async () => {
    app = await application()
    admin = await login('admin', process.env.ADMIN_PASSWORD!)
    const meta = (await api(admin).get('meta')).body.data
    ownerId = meta.me.id
    domainId = meta.domains[0].id
    ;[partner, partnerId] = await user()
    ;[submitter, submitterId] = await user()
  })
  afterAll(async () => {
    await app.close()
    await db.$disconnect()
  })
  const create = async (opts: Row = {}) =>
    'requirements/' +
    (
      await api(admin)
        .post('requirements', {
          title: '付款核对',
          originalContent: '付款核对' + crypto.randomUUID(),
          domainId,
          ownerId,
          submitterId,
          collaboratorIds: [partnerId],
          nextFollowUpAt: shift(3),
          autoAnalyze: false,
          ...opts,
        })
        .expect(201)
    ).body.data.id
  it('普通用户可代录和修改需求提出人，不能借姓名转移账号或赋权', async () => {
    const name = (await api(partner).get('meta')).body.data.me.name
    const body = { title: '普通用户代录', originalContent: '普通用户代录', submitterName: name, autoAnalyze: false }
    await api(submitter)
      .post('requirements', { ...body, submitterId: partnerId })
      .expect(403)
    const row = (await api(submitter).post('requirements', body).expect(201)).body.data
    expect(row).toMatchObject({ submitterId, submitterName: name, creator: 'user:' + submitterId })
    const p = 'requirements/' + row.id
    const filter = 'requirements?view=submitted&submitterName=' + encodeURIComponent(name)
    expect((await api(submitter).get(filter).expect(200)).body.data.items).toMatchObject([{ id: row.id }])
    expect((await api(partner).get(filter).expect(200)).body.data.total).toBe(0)
    await api(partner).get(p).expect(404)
    await api(submitter).patch(p, { version: 1, submitterId: null }).expect(403)
    await api(submitter).patch(p, { version: 1, submitterId: partnerId }).expect(403)
    await api(submitter).patch(p, { version: 1, submitterName: '  李敏  ' }).expect(200)
    expect((await api(submitter).get(p)).body.data).toMatchObject({ submitterId, submitterName: '李敏' })
    await api(submitter).patch(p, { version: 2, submitterName: '  ' }).expect(200)
    expect((await api(submitter).get(p)).body.data).toMatchObject({
      submitterId,
      submitterName: (await api(submitter).get('meta')).body.data.me.name,
    })
  })
  it('新增需求标题必填、原文可选，可同时录入已有进展与提醒', async () => {
    await api(admin).post('requirements', { originalContent: '缺少标题' }).expect(400)
    await api(admin)
      .post('requirements', {
        title: '未来进展',
        domainId,
        initialProgress: { content: '不应保存', occurredOn: shift(1) },
      })
      .expect(400)
    const empty = (
      await api(submitter)
        .post('requirements', {
          title: '仅标题',
          nextStep: '先确认范围',
          nextFollowUpAt: shift(2),
          autoAnalyze: false,
        })
        .expect(201)
    ).body.data
    expect(empty).toMatchObject({
      title: '仅标题',
      originalContent: '',
      status: 'PENDING',
      submitterId,
    })
    expect(empty.nextStep).toBeUndefined()
    expect(empty.nextFollowUpAt).toBeUndefined()
    expect((await api(admin).get('requirements/' + empty.id)).body.data).toMatchObject({
      nextStep: '先确认范围',
      nextFollowUpAt: shift(2),
    })
    const progress = (
      await api(admin)
        .post('requirements', {
          title: '带进展',
          domainId,
          ownerId,
          submitterId,
          initialProgress: { content: '已完成需求澄清', occurredOn: shift(-1) },
          nextStep: '确认排期',
          nextFollowUpAt: shift(2),
          autoAnalyze: false,
        })
        .expect(201)
    ).body.data
    expect(progress).toMatchObject({
      title: '带进展',
      originalContent: '',
      status: 'IN_PROGRESS',
      nextStep: '确认排期',
      nextFollowUpAt: shift(2),
    })
    const detail = (await api(admin).get('requirements/' + progress.id)).body.data
    expect(detail.followUps).toHaveLength(1)
    expect(detail.followUps[0]).toMatchObject({
      content: '已完成需求澄清',
      occurredOn: shift(-1),
      ownerAt: ownerId,
      domainAt: domainId,
      nextStep: '确认排期',
      nextFollowUpAt: shift(2),
    })
    expect(detail.history.filter((h: any) => h.changes?.autoStart)).toHaveLength(1)
    expect(detail.history.find((h: any) => h.changes?.autoStart)?.action).toBe(
      '待跟进 → 跟进中（首次进展）',
    )
  })
  it('并发追加、独立提醒、跨期补录及权限收回', async () => {
    const p = await create()
    const add = (content: string) =>
      api(partner)
        .post(p + '/follow-ups', { version: 1, content, occurredOn: shift(-32) })
        .expect(201)
    await Promise.all([add('内部A'), add('内部B')])
    const data = (await api(admin).get(p)).body.data
    expect(data.followUps).toHaveLength(2)
    expect(data.status).toBe('IN_PROGRESS')
    expect(data.history.filter((h: any) => h.changes.autoStart)).toHaveLength(1)
    expect(data.nextFollowUpAt).toBe(shift(3))
    expect(data.version).toBe(3)
    await api(partner)
      .patch(p + '/follow-up-plan', { version: 3, nextStep: '无权' })
      .expect(403)
    await api(admin)
      .patch(p + '/follow-up-plan', { version: 2, nextStep: '冲突' })
      .expect(409)
    await api(admin)
      .patch(p + '/follow-up-plan', { version: 3, nextStep: '计划' })
      .expect(200)
    const after = (await api(admin).get(p)).body.data
    expect(after.nextFollowUpAt).toBe(shift(3))
    expect(after.lastFollowUpAt).toBe(data.lastFollowUpAt)
    const query = 'recaps?from=' + shift(-32) + '&to=' + shift(-32)
    const recap = (await api(partner).get(query).expect(200)).body.data
    expect(recap.counts.move).toBe(1)
    expect(recap.items[0].events).toHaveLength(2)
    expect((await api(submitter).get(query)).body.data.items).toHaveLength(0)
    await api(admin).patch(p, { version: 4, collaboratorIds: [] }).expect(200)
    await api(partner).get(p).expect(404)
    await api(partner)
      .get(p + '/timeline')
      .expect(404)
    await api(admin)
      .get(p + '/reviews')
      .expect(404)
  })
  it('分享前后正文、下载和审计同时隔离', async () => {
    const p = await create({ submitterName: '业务同事' })
    expect((await api(submitter).get(p)).body.data).toMatchObject({ submitterId, submitterName: '业务同事' })
    const e = (
      await api(partner)
        .post(p + '/follow-ups', { version: 1, content: '内部样表' })
        .expect(201)
    ).body.data
    const file = (
      await request(app.getHttpServer())
        .post('/api/v1/' + p + '/attachments')
        .set('Authorization', 'Bearer ' + partner)
        .field('followUpId', e.entryId)
        .field('version', '2')
        .attach('file', Buffer.from('demo'), 'secret.txt')
        .expect(201)
    ).body.data
    const filePath = p + '/attachments/' + file.id
    await api(submitter).get(filePath).expect(404)
    for (const key of ['', '/history', '/timeline', '/context', '/attachments', '/follow-ups']) {
      const result = (
        await api(submitter)
          .get(p + key)
          .expect(200)
      ).body.data
      expect(JSON.stringify(result)).not.toMatch(/内部样表|secret.txt/)
    }
    const path = p + '/follow-ups/' + e.entryId + '/share'
    await api(partner).post(path, { version: 3 }).expect(403)
    await api(admin).post(path, { version: 3 }).expect(201)
    await api(submitter).get(filePath).expect(200)
    const timeline = (await api(submitter).get(p + '/timeline?pageSize=1')).body.data
    expect(timeline.items[0].content).toBe('内部样表')
    expect(timeline.items[0].files[0].filename).toBe('secret.txt')
    expect(
      (await api(submitter).get(p + '/timeline?cursor=' + timeline.nextCursor)).body.data.items[0].kind,
    ).toBe('event')
    await api(admin).patch(p, { version: 4, submitterName: '财务同事' }).expect(200)
    const updated = (await api(submitter).get(p).expect(200)).body.data
    expect(updated).toMatchObject({ submitterId, submitterName: '财务同事', creator: 'user:' + ownerId })
    expect(updated.followUps[0].content).toBe('内部样表')
    await api(submitter).get(filePath).expect(200)
    await api(admin).patch(p, { version: 5, submitterId: ownerId }).expect(200)
    await api(submitter).get(filePath).expect(404)
    expect((await api(admin).get(p)).body.data.followUps[0].sharedAt).toBeNull()
  })
  it('产研团队回顾对非本人负责需求只展示公开投影', async () => {
    const [team, teamId] = await user('TEAM')
    const marker = '回顾边界' + crypto.randomUUID()
    const created = (
      await api(admin)
        .post('requirements', {
          title: '回顾边界',
          originalContent: marker,
          domainId,
          ownerId,
          submitterId,
          priority: 'P1',
          risk: 'HIGH',
          riskDesc: '内部风险' + marker,
          workload: 3,
          evaluationSummary: '内部评估' + marker,
          autoAnalyze: false,
        })
        .expect(201)
    ).body.data
    const p = 'requirements/' + created.id
    const followed = (
      await api(admin)
        .post(p + '/follow-ups', {
          version: created.version,
          content: '内部进展' + marker,
          nextStep: '内部计划' + marker,
        })
        .expect(201)
    ).body.data
    const query = 'recaps?from=' + shift(0) + '&to=' + shift(0)
    const publicItem = (await api(team).get(query).expect(200)).body.data.items.find(
      (x: Row) => String(x.id) === String(created.id),
    )
    expect(publicItem).toBeTruthy()
    expect(publicItem.access).toBe('basic')
    expect(publicItem.risk).toBeNull()
    expect(publicItem.riskDesc).toBeNull()
    expect(publicItem.nextStep).toBeNull()
    expect(JSON.stringify(publicItem)).not.toContain('内部进展' + marker)
    expect(JSON.stringify(publicItem)).not.toContain('内部风险' + marker)
    await api(admin).patch(p, { version: followed.version, ownerId: teamId }).expect(200)
    const ownedItem = (await api(team).get(query).expect(200)).body.data.items.find(
      (x: Row) => String(x.id) === String(created.id),
    )
    expect(ownedItem.access).toBe('manage')
    expect(ownedItem.risk).toBe('HIGH')
    expect(ownedItem.riskDesc).toBe('内部风险' + marker)
    expect(ownedItem.nextStep).toBe('内部计划' + marker)
    expect(ownedItem.events.some((x: Row) => String(x.text).includes('内部进展' + marker))).toBe(true)
  })
  it('站内信随进展创建、校验通知对象并支持单条与全部已读', async () => {
    const [other, otherId] = await user()
    const p = await create({ collaboratorIds: [partnerId, otherId] })
    const reqId = p.split('/')[1]
    await api(partner)
      .post(p + '/follow-ups', { version: 1, content: '非法通知', notifyUserIds: [submitterId] })
      .expect(400)
    expect((await api(admin).get(p)).body.data.version).toBe(1)
    await api(partner)
      .post(p + '/follow-ups', { version: 1, content: '仅通知自己', notifyUserIds: [partnerId] })
      .expect(201)
    expect((await api(other).get('notifications/count')).body.data.unread).toBe(0)
    await api(partner)
      .post(p + '/follow-ups', {
        version: 2,
        content: '请协助核对账期',
        notifyUserIds: [otherId, otherId],
      })
      .expect(201)
    expect((await api(other).get('notifications/count').expect(200)).body.data.unread).toBe(1)
    const all = (await api(other).get('notifications?filter=all').expect(200)).body.data
    expect(all.total).toBe(1)
    expect(all.items).toHaveLength(1)
    const n = all.items[0]
    expect(String(n.reqId)).toBe(reqId)
    expect(n.actorName).toBeTruthy()
    expect(n.title).toBeTruthy()
    expect(n.snippet).toBe('请协助核对账期')
    expect(n.readAt).toBeNull()
    expect((await api(other).get('notifications?filter=unread').expect(200)).body.data.items).toHaveLength(1)
    await api(admin)
      .post('notifications/' + n.id + '/read', {})
      .expect(404)
    const read = (
      await api(other)
        .post('notifications/' + n.id + '/read', {})
        .expect(201)
    ).body.data
    expect(read.readAt).toBeTruthy()
    const again = (
      await api(other)
        .post('notifications/' + n.id + '/read', {})
        .expect(201)
    ).body.data
    expect(again.readAt).toBe(read.readAt)
    expect((await api(other).get('notifications/count')).body.data.unread).toBe(0)
    expect((await api(other).get('notifications?filter=unread')).body.data.total).toBe(0)
    await api(partner)
      .post(p + '/follow-ups', { version: 3, content: '再次提醒', notifyUserIds: [otherId] })
      .expect(201)
    expect((await api(other).get('notifications?filter=all')).body.data.unread).toBe(1)
    expect((await api(other).post('notifications/read-all', {}).expect(201)).body.data.count).toBe(1)
    const final = (await api(other).get('notifications?filter=all')).body.data
    expect(final.items.every((x: Row) => !!x.readAt)).toBe(true)
    expect(final.unread).toBe(0)
  })
  it('进展重试不重复发送站内信', async () => {
    const [other, otherId] = await user()
    const p = await create({ collaboratorIds: [partnerId, otherId] })
    const body = { version: 1, content: '幂等通知', notifyUserIds: [otherId] },
      key = crypto.randomUUID()
    const first = (
      await api(partner)
        .postKey(p + '/follow-ups', body, key)
        .expect(201)
    ).body.data
    const second = (
      await api(partner)
        .postKey(p + '/follow-ups', body, key)
        .expect(201)
    ).body.data
    expect(second.entryId).toBe(first.entryId)
    const list = (await api(other).get('notifications?filter=all')).body.data
    expect(list.items.filter((x: Row) => String(x.reqId) === p.split('/')[1])).toHaveLength(1)
    await api(other).post('notifications/read-all', {}).expect(201)
  })
  it('不能通知非活跃协同人', async () => {
    const [, leftId] = await user()
    const p = await create({ collaboratorIds: [partnerId, leftId] })
    await db.user.update({ where: { id: BigInt(leftId) }, data: { active: false } })
    await api(admin)
      .post(p + '/follow-ups', { version: 1, content: '通知停用账号', notifyUserIds: [leftId] })
      .expect(400)
    expect((await api(admin).get(p)).body.data.version).toBe(1)
  })
  it('失去需求权限或进入回收站后站内信不再可见', async () => {
    const p1 = await create()
    await api(admin)
      .post(p1 + '/follow-ups', { version: 1, content: '移除后隐藏', notifyUserIds: [partnerId] })
      .expect(201)
    const req1 = p1.split('/')[1]
    const before = (await api(partner).get('notifications?filter=all&pageSize=100')).body.data
    const target = before.items.find((x: Row) => String(x.reqId) === req1)
    expect(target).toBeTruthy()
    await api(admin).patch(p1, { version: 2, collaboratorIds: [] }).expect(200)
    await api(partner)
      .post('notifications/' + target.id + '/read', {})
      .expect(404)
    const after = (await api(partner).get('notifications?filter=all&pageSize=100')).body.data
    expect(after.items.some((x: Row) => String(x.reqId) === req1)).toBe(false)

    const p2 = await create()
    await api(admin)
      .post(p2 + '/follow-ups', { version: 1, content: '回收站隐藏', notifyUserIds: [partnerId] })
      .expect(201)
    const req2 = p2.split('/')[1]
    expect(
      (await api(partner).get('notifications?filter=all&pageSize=100')).body.data.items.some(
        (x: Row) => String(x.reqId) === req2,
      ),
    ).toBe(true)
    await api(admin).del(p2, { version: 2 }).expect(200)
    expect(
      (await api(partner).get('notifications?filter=all&pageSize=100')).body.data.items.some(
        (x: Row) => String(x.reqId) === req2,
      ),
    ).toBe(false)
  })
  it('提报人仅在进展同步后继续看到站内信', async () => {
    const p = await create({ submitterId, collaboratorIds: [submitterId] }),
      reqId = p.split('/')[1]
    const entry = (
      await api(admin)
        .post(p + '/follow-ups', { version: 1, content: '仅内部先看', notifyUserIds: [submitterId] })
        .expect(201)
    ).body.data
    expect(
      (await api(submitter).get('notifications?filter=all&pageSize=100')).body.data.items.some(
        (x: Row) => String(x.reqId) === reqId,
      ),
    ).toBe(true)
    await api(admin).patch(p, { version: 2, collaboratorIds: [] }).expect(200)
    expect(
      (await api(submitter).get('notifications?filter=all&pageSize=100')).body.data.items.some(
        (x: Row) => String(x.reqId) === reqId,
      ),
    ).toBe(false)
    expect((await api(submitter).get('notifications/count')).body.data.unread).toBe(0)
    await api(admin)
      .post(p + '/follow-ups/' + entry.entryId + '/share', { version: 3 })
      .expect(201)
    expect(
      (await api(submitter).get('notifications?filter=all&pageSize=100')).body.data.items.some(
        (x: Row) => String(x.reqId) === reqId,
      ),
    ).toBe(true)
  })
  it('定时补跑按原周期去重、未配置场景可重试、报告仅本人可见', async () => {
    const s = (
      await api(partner)
        .post('report-schedules', { period: 'week', scope: 'mine', weekday: 5, clock: '17:00' })
        .expect(201)
    ).body.data
    const friday = new Date('2025-01-03T09:00Z')
    await db.reportSchedule.update({ where: { id: BigInt(s.id) }, data: { nextAt: friday } })
    const worker = app.get(ReportWorker)
    for (let n = 0; n < 2; n++) await worker.tick(new Date('2025-01-06T00:00Z'))
    const rows = (await api(partner).get('reports')).body.data
    expect(rows).toHaveLength(1)
    expect(rows[0].title).toContain('2024-12-30')
    expect(rows[0].state).toBe('FAILED')
    await api(admin)
      .get('reports/' + rows[0].id)
      .expect(404)
    await api(partner)
      .post('report-schedules', { ...s, enabled: false })
      .expect(201)
  })
})
