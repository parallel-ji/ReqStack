import { Body, Controller, Get, Inject, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common'
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger'
import { Workbook } from 'exceljs'
import type { Response } from 'express'
import { z } from 'zod'
import {
  Actor,
  allow,
  Current,
  Guard,
  human,
  db,
  found,
  need,
  conflict,
  digest,
  visible,
  canManageRequirement,
  id,
  json,
  includeUser,
  userActor,
  version,
} from './core'
import { inside, submitted } from './progress'
import { range, periodRange, recap, nextTime, scheduleSchema, scopeFilter } from './recap'
import { Row } from '../../../packages/shared'
import { AiService } from './ai'
import { safeError, AiProviderError } from './ai/contract'
import { agentInclude, resolvePlan, snapshot } from './ai/catalog'

async function account(userId: bigint): Promise<Actor> {
  const u = found(await db.user.findFirst({ where: { id: userId, active: true }, include: includeUser }))
  return userActor(u)
}
async function permitted(a: Actor, sources: Row[]) {
  if (!sources.length) return true
  const rows = await db.requirement.findMany({
    where: { ...visible(a), id: { in: sources.map((s) => BigInt(s.id)) } },
    select: { id: true, submitterId: true, ownerId: true, domainId: true, participants: true },
  })
  const current = new Map(rows.map((r) => [String(r.id), r]))
  return sources.every((s) => {
    const r = current.get(String(s.id))
    if (!r || String(r.domainId) !== String(s.domainId)) return false
    if (s.access === 'submit') return submitted(a, r)
    if (s.access === 'manage') return canManageRequirement(a, r)
    if (s.access === 'team') return inside(a, r)
    return s.access === 'basic'
  })
}
async function owned(a: Actor, rid: string) {
  human(a)
  const row = found(
    await db.report.findFirst({
      where: { id: BigInt(id.parse(rid)), userId: BigInt(a.id) },
      include: { revisions: { orderBy: { version: 'desc' } } },
    }),
  )
  allow(await permitted(a, row.sources as Row[]))
  return row
}
const scopeKey = (filters: Row) => digest(JSON.stringify(range.parse(filters)))
const title = (q: Row) => (q.period === 'week' ? '工作周报' : '工作月报') + ' · ' + q.from + ' — ' + q.to
const reportData = (userId: bigint, q: Row) => ({
  userId,
  title: title(q),
  filters: json(q),
  scopeKey: scopeKey(q),
  state: 'QUEUED',
  sources: [],
  body: '',
})
const message = '服务运行期间任务中断，请核对后手动重试'
export class ReportWorker {
  private timer?: NodeJS.Timeout
  private busy = false
  constructor(private ai: AiService) {}
  async onApplicationBootstrap() {
    await db.report.updateMany({ where: { state: 'RUNNING' }, data: { state: 'FAILED', error: message } })
    this.timer = setInterval(() => this.wake(), 30000)
    this.timer.unref()
    this.wake()
  }
  onModuleDestroy() {
    clearInterval(this.timer)
  }
  wake() {
    void this.tick().catch(() => console.error('周期报告调度异常，将在下一轮重试'))
  }
  async tick(now = new Date()) {
    if (this.busy) return
    this.busy = true
    try {
      // 每轮限制补跑数量，避免长时间停机后阻塞其他请求。
      for (let i = 0; i < 32; i++) {
        const s = await db.reportSchedule.findFirst({
          where: { enabled: true, nextAt: { lte: now } },
          orderBy: { nextAt: 'asc' },
        })
        if (!s) break
        const q = range.parse({ ...(s.filters as Row), period: s.period, ...periodRange(s.period, s.nextAt) })
        const slot = s.id + ':' + q.from
        await db.$transaction(async (tx) => {
          const user = await tx.user.findFirst({ where: { id: s.userId, active: true } })
          const claim = await tx.reportSchedule.updateMany({
            where: { id: s.id, enabled: true, nextAt: s.nextAt, version: s.version },
            data: { enabled: !!user, nextAt: nextTime(s, s.nextAt) },
          })
          if (!claim.count || !user) return
          if (
            await tx.report.count({
              where: {
                userId: s.userId,
                OR: [{ slot }, { scopeKey: scopeKey(q), state: { not: 'FAILED' } }],
              },
            })
          )
            return
          await tx.report.create({ data: { ...reportData(s.userId, q), slot } })
        })
      }
      for (let i = 0; i < 32; i++) {
        const job = await db.report.findFirst({ where: { state: 'QUEUED' }, orderBy: { id: 'asc' } })
        if (!job) break
        const takenAt = job.slot
          ? new Date(Math.min(Date.now(), +new Date((job.filters as Row).to + 'T23:59:59.999+08:00')))
          : new Date()
        if (
          !(
            await db.report.updateMany({
              where: { id: job.id, state: 'QUEUED' },
              data: { state: 'RUNNING', takenAt },
            })
          ).count
        )
          continue
        try {
          const a = await account(job.userId)
          const { items, counts } = await recap(a, job.filters as Row, takenAt)
          if (!items.length) throw new AiProviderError('本期暂无可见动态，请调整周期或范围')
          const sources = items.map(({ id, access, domainId, reqNo, title }) => ({
            id,
            access,
            domainId,
            reqNo,
            title,
          }))
          const binding = await db.aiScene.findFirst({
            where: { scene: 'report', enabled: true },
            include: { agent: { include: agentInclude } },
          })
          if (!binding || !(await this.ai.settings()).enabled)
            throw new AiProviderError('请启用 AI 并绑定周期工作总结智能体')
          const plan = snapshot(binding.agent, 'report', binding.revision)
          const verify = async () => {
            if (!(await permitted(await account(job.userId), sources)) || !(await this.ai.settings()).enabled)
              throw new AiProviderError('权限或配置已变化，请重新生成')
            await resolvePlan(plan)
          }
          const lines = [
            job.title,
            '',
            '工作概览',
            '新增 ' +
              counts.new +
              ' 项，推进 ' +
              counts.move +
              ' 项，实际交付 ' +
              counts.delivered +
              ' 项，办结合计 ' +
              counts.closed +
              ' 项，其中其他办结 ' +
              counts.other +
              ' 项，需关注 ' +
              counts.attention +
              ' 项。',
          ]
          const buckets = new Map<string, Row[]>()
          for (const item of items)
            for (const event of item.events) {
              const bucket = buckets.get(event.domain) ?? []
              bucket.push({
                reqNo: item.reqNo,
                title: item.title,
                delivery: !!event.delivery,
                completionType: event.outcome,
                event: { date: event.date, label: event.label, text: event.text.slice(0, 1800) },
                currentStatus: item.state,
                nextStep: item.nextStep?.slice(0, 600),
                risk: item.riskDesc?.slice(0, 600),
              })
              buckets.set(event.domain, bucket)
            }
          let n = 0
          for (const [domain, rows] of buckets) {
            lines.push('', '板块 ' + domain)
            const groups = new Map<string, string[]>()
            for (let start = 0; start < rows.length; start += 12) {
              const records = rows.slice(start, start + 12)
              const output = await this.ai.summarize(
                a,
                plan,
                { period: job.filters, domain, records },
                verify,
              )
              for (const x of output.items) {
                const group = groups.get(x.section) ?? []
                group.push('• ' + x.text + ' 〔' + x.ref + '〕')
                groups.set(x.section, group)
              }
            }
            for (const section of ['工作进展', '交付成果', '待协调事项', '下期计划', '建议']) {
              const values = groups.get(section)
              if (values) lines.push(++n + '. ' + section, ...new Set(values))
            }
          }
          await verify()
          await db.report.update({
            where: { id: job.id },
            data: { state: 'READY', sources: json(sources), body: lines.join('\n'), error: null },
          })
        } catch (e) {
          await db.report.update({
            where: { id: job.id },
            data: {
              state: 'FAILED',
              error:
                e instanceof AiProviderError
                  ? safeError(e).slice(0, 180)
                  : '处理失败，请核对账号、模型与访问范围',
            },
          })
        }
      }
    } finally {
      this.busy = false
    }
  }
}

@ApiTags('团队回顾与私人报告')
@ApiBearerAuth()
@UseGuards(Guard)
@Controller()
export class Reports {
  constructor(@Inject(ReportWorker) private worker: ReportWorker) {}
  @Get('recaps') get(@Current() a: Actor, @Query() q: Row) {
    return recap(a, q)
  }
  @Get('recaps/export') async excel(@Current() a: Actor, @Query() q: Row, @Res() res: Response) {
    const data = await recap(a, q)
    const book = new Workbook(),
      sheet = book.addWorksheet('周期回顾')
    sheet.addRow(['新增', '推进', '实际交付', '办结合计', '其他办结', '需关注'])
    sheet.addRow(Object.values(data.counts))
    sheet.addRow(['板块', '编号', '标题', '日期', '操作人', '事件', '进展', '当前状态', '下一步'])
    for (const i of data.items)
      for (const e of i.events)
        sheet.addRow([e.domain, i.reqNo, i.title, e.date, e.actorName, e.label, e.text, i.state, i.nextStep])
    res.attachment('recap.xlsx').send(Buffer.from(await book.xlsx.writeBuffer()))
  }
  @Get('reports') async list(@Current() a: Actor) {
    human(a)
    return db.report.findMany({
      where: { userId: BigInt(a.id) },
      orderBy: { id: 'desc' },
      select: {
        id: true,
        title: true,
        version: true,
        createdAt: true,
        takenAt: true,
        state: true,
        error: true,
        slot: true,
      },
    })
  }
  @Post('reports') async generate(@Current() a: Actor, @Body() b: Row) {
    human(a)
    const q = range.parse(b)
    need(q.from <= q.to, '日期范围无效')
    const row = await db.report.create({ data: reportData(BigInt(a.id), q) })
    this.worker.wake()
    return { id: row.id, state: row.state }
  }
  @Get('reports/:id') async detail(@Current() a: Actor, @Param('id') rid: string) {
    return owned(a, rid)
  }
  @Get('reports/:id/export') async download(
    @Current() a: Actor,
    @Param('id') rid: string,
    @Res() res: Response,
  ) {
    const r = await owned(a, rid)
    need(r.state === 'READY')
    res.attachment('report-' + rid + '.txt').send(Buffer.from('\ufeff' + r.body))
  }
  @Patch('reports/:id') async save(@Current() a: Actor, @Param('id') rid: string, @Body() b: Row) {
    const r = await owned(a, rid)
    need(r.state === 'READY')
    if (r.version !== version.parse(b.version)) conflict()
    const body = z.string().trim().min(1).max(1000000).parse(b.body)
    return db.$transaction(async (tx) => {
      if (
        !(
          await tx.report.updateMany({
            where: { id: r.id, version: r.version },
            data: { version: { increment: 1 }, body },
          })
        ).count
      )
        conflict()
      return tx.reportRevision.create({ data: { reportId: r.id, body: r.body, version: r.version } })
    })
  }
  @Post('reports/:id/retry') async retry(@Current() a: Actor, @Param('id') rid: string) {
    human(a)
    const ok = await db.report.updateMany({
      where: { id: BigInt(id.parse(rid)), userId: BigInt(a.id), state: 'FAILED' },
      data: { state: 'QUEUED', error: null },
    })
    if (!ok.count) conflict()
    this.worker.wake()
    return { id: rid }
  }
  @Get('report-schedules') schedules(@Current() a: Actor) {
    human(a)
    return db.reportSchedule.findMany({ where: { userId: BigInt(a.id) }, orderBy: { id: 'desc' } })
  }
  @Post('report-schedules') async configure(@Current() a: Actor, @Body() b: Row) {
    human(a)
    const s = scheduleSchema.parse(b)
    need(s.period !== 'week' || (s.weekday >= 1 && s.weekday <= 7), '请选择周一到周日')
    const data = {
        period: s.period,
        clock: s.clock,
        weekday: s.weekday,
        enabled: s.enabled,
        filters: json(scopeFilter.parse(s)),
        nextAt: nextTime(s),
      },
      userId = BigInt(a.id)
    if (!b.id) return db.reportSchedule.create({ data: { ...data, userId } })
    const key = BigInt(id.parse(b.id))
    if (
      !(
        await db.reportSchedule.updateMany({
          where: { id: key, userId, version: version.parse(b.version) },
          data: { ...data, version: { increment: 1 } },
        })
      ).count
    )
      conflict()
    return { id: b.id }
  }
}
