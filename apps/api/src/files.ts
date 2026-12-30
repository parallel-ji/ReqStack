import { fileAccess } from './progress'
import { randomUUID } from 'node:crypto'
import { mkdir, writeFile, readFile, unlink } from 'node:fs/promises'
import { resolve } from 'node:path'
import { Workbook } from 'exceljs'
import type { Response } from 'express'
import { Row, states, day, risks } from '../../../packages/shared'
import { Actor, db, found, id, need, scope, visible, human } from './core'
import { change } from './requirements'
import { prepare } from './requirement-input'
import { search } from './query'
interface Storage {
  put(key: string, buf: Buffer): Promise<void>
  read(key: string): Promise<Buffer>
  remove(key: string): Promise<void>
}
const dir = resolve(process.env.UPLOAD_DIR || 'uploads')
const storage: Storage = {
  async put(key, buf) {
    await mkdir(dir, { recursive: true })
    await writeFile(resolve(dir, key), buf, { flag: 'wx' })
  },
  read: (key) => readFile(resolve(dir, key)),
  remove: (key) => unlink(resolve(dir, key)),
}
export async function attach(a: Actor, rid: string, b: Row, file: Express.Multer.File) {
  need(file?.size, '请选择文件')
  const filename = Buffer.from(file.originalname, 'latin1').toString('utf8')
  need(
    filename.length <= 180 && /\.(pdf|docx?|xlsx?|pptx?|csv|txt|png|jpe?g|webp|gif|zip)$/i.test(filename),
    '不支持此文件格式或文件名过长',
  )
  const storageKey = randomUUID()
  await storage.put(storageKey, file.buffer)
  try {
    return await change(a, rid, 'attachments', {
      version: Number(b.version),
      followUpId: b.followUpId,
      filename,
      size: file.size,
      storageKey,
    })
  } catch (e) {
    await storage.remove(storageKey)
    throw e
  }
}
export async function download(a: Actor, rid: string, fid: string, res: Response) {
  scope(a, 'read')
  const file = found(
    await db.attachment.findFirst({
      where: {
        reqId: BigInt(id.parse(rid)),
        id: BigInt(id.parse(fid)),
        deletedAt: null,
        requirement: visible(a),
      },
      include: { requirement: { include: { participants: true } }, followUp: true },
    }),
  )
  found(fileAccess(a, file.requirement, file, file.followUp) ? file : null)
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.attachment(file.filename).send(await storage.read(file.storageKey))
}
const headers = [
  '需求原文',
  '标题',
  '业务板块',
  '需求类型',
  '需求提出人',
  '优先级',
  '期望上线日期',
  '整理描述',
  '业务目标',
]
export async function workbook(a: Actor, q: Row, res: Response, template = false) {
  if (!template) scope(a, 'export')
  const book = new Workbook(),
    sheet = book.addWorksheet('需求池')
  sheet.addRow(
    template
      ? headers
      : [
          ...headers,
          '编号',
          '状态',
          '负责人',
          '计划上线日期',
          '风险',
          '工作量',
          '评估结论',
          '已发布业务反馈',
          '下次跟进',
          '逾期天数',
          '创建日期',
          '最近跟进',
          '最新进展',
          '下一步',
          '标签',
          '挂起',
          '完成类型',
          '完成日期',
          '实际交付',
        ],
  )
  if (!template) {
    const rows: Row[] = (await search(a, q, 'export')) as Row[]
    const domains = await db.domain.findMany(),
      dict = await db.dictionary.findMany(),
      users = await db.user.findMany({ select: { id: true, name: true } })
    for (const r of rows)
      sheet.addRow([
        r.originalContent.slice(0, 32767),
        r.title,
        domains.find((d) => d.id === r.domainId)?.name,
        dict.find((d) => d.kind === 'type' && d.code === r.type)?.name,
        r.submitterName,
        r.priority,
        r.expectedOnlineDate,
        r.description,
        r.goal,
        r.reqNo,
        dict.find((d) => d.kind === 'status' && d.code === r.status)?.name ?? states[r.status],
        users.find((u) => u.id === r.ownerId)?.name,
        r.plannedOnlineDate,
        risks[r.risk],
        r.workload,
        r.evaluationSummary,
        r.businessFeedback,
        r.nextFollowUpAt,
        r.overdueDays,
        day(r.createdAt),
        r.lastFollowUpAt ? day(r.lastFollowUpAt) : '',
        r.latestProgress,
        r.nextStep,
        r.tags.map((t: Row) => t.name).join(','),
        r.isHeld ? '是' : '否',
        r.completionName,
        r.closedAt ? day(r.closedAt) : '',
        r.closedAt ? (r.countsAsDelivery ? '是' : '否') : '',
      ])
  }
  sheet.columns.forEach((c) => (c.width = 22))
  sheet.getRow(1).font = { bold: true }
  sheet.views = [{ state: 'frozen', ySplit: 1 }]
  res
    .attachment(template ? 'template.xlsx' : 'reqstack-' + day() + '.xlsx')
    .send(Buffer.from(await book.xlsx.writeBuffer()))
}
export async function preview(a: Actor, file: Express.Multer.File) {
  human(a)
  need(file?.size && file.size <= 5 * 1024 * 1024, '请上传 5MB 以内的 xlsx')
  const book = new Workbook()
  try {
    await book.xlsx.load(file.buffer as any)
  } catch {
    need(false, '无法解析 Excel')
  }
  const s = book.worksheets[0]
  need(
    s &&
      s.rowCount <= 501 &&
      headers.every((h, i) => {
        const actual = s.getRow(1).getCell(i + 1).text
        return actual === h || (h === '需求提出人' && actual === '提报人姓名')
      }),
    '请使用模板，最多 500 行',
  )
  const domains = await db.domain.findMany(),
    types = await db.dictionary.findMany({ where: { kind: 'type' } })
  const result = []
  for (let i = 2; i <= s.rowCount; i++) {
    const row = s.getRow(i)
    if (!row.hasValues) continue
    const [originalContent, title, d, t, submitterName, priority, expectedOnlineDate, description, goal] =
      headers.map((_, i) => {
        const cell = row.getCell(i + 1)
        return cell.value instanceof Date ? day(cell.value) : cell.text.trim() || undefined
      })
    const domainId = domains.find((v) => v.name === d)?.id.toString(),
      type = types.find((v) => v.name === t)?.code
    const item = {
      originalContent,
      title,
      domainId,
      type,
      submitterName,
      priority,
      expectedOnlineDate,
      description,
      goal,
    }
    let error = ''
    try {
      need(!d || domainId, '未知板块')
      need(!t || type, '未知类型')
      await prepare(db, a, item)
    } catch (e) {
      error = e instanceof Error ? e.message : '校验失败'
    }
    result.push({ row: i, item, error })
  }
  return result
}
