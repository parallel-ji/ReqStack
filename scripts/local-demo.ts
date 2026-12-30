import { randomBytes, randomUUID } from 'node:crypto'
import { mkdir, writeFile, rename } from 'node:fs/promises'
import { resolve } from 'node:path'
import { hash } from 'bcryptjs'
import { Workbook } from 'exceljs'
import { db, json, type Tx } from '../apps/api/src/core'
import { day, states, moves } from '../packages/shared'
import { businessOutput, internalOutput } from '../apps/api/src/analysis-context'

// 仅供本地手动导入。固定编号独立于正常需求序列与浏览器测试数据。
type Example = [
  板块: string,
  类型: string,
  状态: 'PENDING' | 'IN_PROGRESS' | 'DONE',
  优先级: string,
  创建距今天数: number,
  最近动态距今天数: number,
  上线偏移: number | null,
  跟进偏移: number | null,
  标题: string,
  原文: string,
  进展?: string,
  下一步或原因?: string,
  风险?: string,
]
const cases: Example[] = [
  [
    '',
    '',
    'PENDING',
    'P2',
    0,
    0,
    null,
    null,
    '群里发来的对账截图需要汇总',
    '昨天群里的对账截图能不能集中放到一起？具体字段我下午再补。',
  ],
  [
    '协同办公',
    '新功能',
    'PENDING',
    'P1',
    1,
    1,
    3,
    null,
    '外出审批增加代理人',
    '同事出差后单据一直卡住，希望请假期间可以由部门代理人接收审批。',
  ],
  [
    '人力资源',
    '优化',
    'PENDING',
    'P3',
    0,
    0,
    8,
    null,
    '花名册增加试用期截止日筛选',
    '想快速筛选未来一个月即将转正的同事，方便提前通知直属主管。',
  ],
  [
    '财务数字化',
    '新功能',
    'IN_PROGRESS',
    'P1',
    8,
    0,
    6,
    0,
    '采购付款对账增加未付余额',
    '财务每周需要核对合同金额、已付和未付余额，希望按供应商和合同查询，支持导出。',
    '复核两笔部分付款样本，退款冲销与预付款抵扣仍需分开计算。',
    '请财务确认跨月退款如何归属。',
    '付款流水与合同存在多对多关系，直接汇总会重复计数。',
  ],
  [
    '数据仓库',
    '故障修复',
    'IN_PROGRESS',
    'P0',
    9,
    1,
    -2,
    -1,
    '夜间订单同步重复写入',
    '零点重跑后订单明细多了一批，影响次日经营日报。需要保证重复执行不会重复计数。',
    '已定位重跑任务没有按订单行去重，完成测试库回放。',
    '核对三个分区后补跑正式日报。',
    '历史重复记录可能影响结算，修正前需按分区留存原始数据。',
  ],
  [
    '数据应用',
    '优化',
    'IN_PROGRESS',
    'P1',
    7,
    0,
    2,
    0,
    '移动经营看板首屏提速',
    '大区经理在手机上打开看板需要等十几秒，请优先显示销售额、毛利率和客流。',
    '首屏已拆分为三个核心指标，其余明细改为按需加载。',
    '在弱网下复测并收集门店反馈。',
  ],
  [
    '流程中台',
    '新功能',
    'IN_PROGRESS',
    'P1',
    16,
    10,
    7,
    0,
    '跨部门用印增加会签规则',
    '区域与总部共同用印时，两边负责人都需确认。',
    '已整理总部与区域两套审批路径，冲突场景暂未定案。',
    '等待行政部门确认跨法人用印的最终授权矩阵。',
    '旧流程的在途单据需要独立处理。',
  ],
  [
    '数据分析',
    '调研分析',
    'IN_PROGRESS',
    'P2',
    20,
    12,
    12,
    2,
    '新店开业后客流转化分析',
    '请对比新店开业首周和成熟门店同期的客流转化情况，排除闭店时段。',
    '已选取同区域对照门店并标注节假日。',
    '请营运确认试营业日期是否纳入。',
  ],
  [
    '财务数字化',
    '优化',
    'DONE',
    'P1',
    12,
    0,
    0,
    null,
    '费用台账支持按组织导出',
    '需要将费用台账按组织和会计期间导出，导出时沿用现有权限。',
    '导出文件已核对三个组织的汇总金额，跨部门账号无法下载其他组织数据。',
    '已交付筛选及导出功能，本月样本核对通过。',
  ],
  [
    '人力资源',
    '新功能',
    'DONE',
    'P2',
    4,
    1,
    null,
    null,
    '申请导出全员考勤原始明细',
    '部门负责人想在月底汇总异常打卡情况，需要全部人员的打卡记录。',
    undefined,
    '缺少可见范围和必要字段，请改为本部门异常汇总后重提。',
  ],
  [
    '协同办公',
    '优化',
    'DONE',
    'P3',
    13,
    1,
    -2,
    null,
    '会议室预约支持冲突提示',
    '预约时间重叠时，希望能直接看到可替换的会议室。',
    '已验证重复预约、临时取消与跨天会议三类场景。',
    '业务已确认冲突提示和候选会议室显示正确。',
  ],
  [
    '财务数字化',
    '调研分析',
    'IN_PROGRESS',
    'P2',
    11,
    2,
    9,
    1,
    '发票匹配规则可行性分析',
    '财务想减少手工勾稽，请确认能否按税号、金额和开票日期匹配发票。',
    '抽取脱敏样本后发现红冲发票需要单独处理。',
    '整理无法自动匹配的例外清单。',
    '红冲发票与原发票不能按绝对值直接配对。',
  ],
  [
    '数据应用',
    '新功能',
    'PENDING',
    'P2',
    2,
    2,
    5,
    null,
    '门店待办增加库存预警入口',
    '店长希望在首页查看缺货商品，点击后可跳转到补货申请。',
  ],
  [
    '数据仓库',
    '优化',
    'IN_PROGRESS',
    'P2',
    14,
    5,
    4,
    -2,
    '会员标签宽表增加渠道来源',
    '营销希望区分自然到店与线上引流会员，支持分渠道统计。',
    '已检查现有渠道枚举，有两个历史渠道缺失映射。',
    '等待营销团队补充渠道映射表。',
  ],
  [
    '数据分析',
    '优化',
    'IN_PROGRESS',
    'P2',
    10,
    1,
    1,
    1,
    '同店同比剔除装修停业日',
    '商场经营月报要剔除装修停业日，同步修正对比期分母。',
    '已用三家停业门店对比新旧口径，验证结果与人工台账一致。',
    '更新指标说明并安排发布。',
  ],
  [
    '流程中台',
    '故障修复',
    'DONE',
    'P0',
    8,
    1,
    -1,
    null,
    '审批撤回后待办未清除',
    '撤回采购申请后，审批人还能看到待办，点进去提示单据不存在。',
    '已补齐撤回事件处理并清理残留待办。',
    '已交付撤回修复，复测待办已清除。',
  ],
  [
    '协同办公',
    '调研分析',
    'IN_PROGRESS',
    'P3',
    6,
    1,
    14,
    3,
    '内部知识库搜索无结果分析',
    '想了解哪些检索词没有命中文档，以便运营同事补齐常见问题。',
    '已对无结果关键词分组，排除了纯数字和空白输入。',
    '与运营确认每周补录知识的负责人。',
  ],
  [
    '人力资源',
    '优化',
    'IN_PROGRESS',
    'P1',
    9,
    1,
    5,
    0,
    '离职流程增加系统权限回收确认',
    '员工离职时，需要确认业务系统账号及共享文件夹权限已回收。',
    '已完成应用清单梳理，权限回收验证接入联调环境。',
    '与信息安全组核对回收失败的处理路径。',
    '部分外部系统没有实时回收回执，需保留人工核对。',
  ],
  [
    '数据分析',
    '新功能',
    'DONE',
    'P2',
    24,
    8,
    -9,
    null,
    '区域经营日报增加毛利率',
    '区域经理希望同时查看销售与毛利，日报保留去年同期数据。',
    '财务复核完成，日销售额与成本均按含税口径换算。',
    '区域经理已验收日报及同期对比。',
  ],
  [
    '数据仓库',
    '优化',
    'DONE',
    'P2',
    32,
    15,
    -16,
    null,
    '历史订单明细冷热分层',
    '希望缩短近期订单查询时间，历史订单保留按月查询能力。',
    '已完成历史分区迁移和抽样核对。',
    '近三个月和历史分区均已通过对账。',
  ],
  [
    '财务数字化',
    '故障修复',
    'DONE',
    'P1',
    49,
    34,
    -35,
    null,
    '月结凭证导出小数位修正',
    '月底凭证导出后个别行金额相差一分钱，请统一舍入时点。',
    '逐行核对尾差，已改为先汇总再按币种精度舍入。',
    '会计确认总账与导出明细一致。',
  ],
  [
    '数据应用',
    '新功能',
    'DONE',
    'P2',
    58,
    40,
    -41,
    null,
    '补货单增加在途库存提示',
    '店长填补货数量时需要同步查看尚未收货的调拨数量。',
    '在途库存已区分已发货及已签收状态。',
    '试点门店验收通过。',
  ],
  [
    '流程中台',
    '优化',
    'IN_PROGRESS',
    'P1',
    10,
    0,
    4,
    0,
    '合同变更单支持差异对比',
    '审批人需要快速识别合同变更前后的金额、期限及付款条件。',
    '已确认对比字段，历史合同附件缺少结构化条款。',
    '安排法务确认旧合同的回退展示方式。',
  ],
  [
    '数据分析',
    '调研分析',
    'PENDING',
    'P3',
    3,
    3,
    null,
    null,
    '促销周报临时副本',
    '这条是误提的促销周报需求，请移入回收站，供测试恢复。',
  ],
  [
    '数据仓库',
    '故障修复',
    'IN_PROGRESS',
    'P1',
    14,
    0,
    -1,
    0,
    '退货订单跨日归属修复',
    '夜间退款跨过零点后被归到次日，影响门店日结。',
    '复测发现跨时区门店仍有日期偏差，已记录失败样本。',
    '重新核实门店营业日的切分时间。',
    '跨时区退款可能导致日结与财务流水不符。',
  ],
  [
    '财务数字化',
    '新功能',
    'IN_PROGRESS',
    'P2',
    10,
    2,
    3,
    1,
    '供应商对账单增加付款进度',
    '采购希望在对账单中看到各笔应付对应的付款进度，标出部分支付的款项。',
    '已完成付款状态映射，部分付款和全额付款可分别筛选。',
    '请采购复核一笔分批付款的订单。',
  ],
  [
    '流程中台',
    '优化',
    'DONE',
    'P3',
    5,
    2,
    null,
    null,
    '临时会议审批简化',
    '本周临时活动原计划需要精简审批。',
    undefined,
    '活动取消，业务已确认。',
  ],
  [
    '数据应用',
    '新功能',
    'DONE',
    'P2',
    6,
    0,
    null,
    null,
    '追加付款对账余额',
    '采购同事希望在对账中查看未付金额。',
    undefined,
    '与 DEMO-L04 重复，合并跟进。',
  ],
  [
    '协同办公',
    '优化',
    'DONE',
    'P3',
    4,
    1,
    null,
    null,
    '预约会议室增加通知',
    '预订后提醒所有参会人。',
    undefined,
    '现有设置已支持，已告知开启方式。',
  ],
]
const now = new Date()
const date = (offset: number) => day(new Date(+now + offset * 86400000))
// 当天事件分布在已经过去的时间段，避免生成未来的动态。
function at(offset: number, hour: number) {
  const start = +new Date(date(offset) + 'T00:00:00+08:00')
  return new Date(start + Math.floor(((offset === 0 ? +now - start : 86400000) * hour) / 24))
}
const number = (i: number) => 'DEMO-L' + String(i).padStart(2, '0')
const names = ['demo_submit', 'demo_collab']
const out = resolve(process.env.REQSTACK_TEST === '1' ? 'output/three-demo-test' : 'output/local-demo')
const users = ['陈雨（测试提报）', '林舟（测试协同）']
type Person = { id: bigint; name: string }
const who = (u: Person) => ({ actor: 'user:' + u.id, actorName: u.name })
const fileOptions = { flag: 'wx', mode: 0o600 }

async function excel() {
  const book = new Workbook()
  const sheet = book.addWorksheet('需求导入')
  sheet.addRow([
    '需求原文',
    '标题',
    '业务板块',
    '需求类型',
    '提报人姓名',
    '优先级',
    '期望上线日期',
    '整理描述',
    '业务目标',
  ])
  sheet.addRow([
    '门店希望按周对比各收银渠道的退款比例。',
    'DEMO-导入 退款占比',
    '数据分析',
    '调研分析',
    '王可',
    'P2',
    date(10),
  ])
  sheet.addRow([
    '每张发票需要显示对应的凭证号。',
    'DEMO-导入 发票凭证联查',
    '财务数字化',
    '新功能',
    '刘雪',
    'P1',
    date(7),
  ])
  sheet.addRow(['DEMO-导入 这条仅有原文，稍后再补其他信息。'])
  sheet.addRow(['检查板块校验', 'DEMO-错误板块', '不存在的测试板块'])
  sheet.addRow(['检查优先级校验', 'DEMO-错误优先级', '流程中台', '优化', '陈雨', 'P9'])
  sheet.columns.forEach((c, i) => {
    c.width = i === 0 ? 48 : 24
  })
  sheet.getRow(1).font = { bold: true }
  await writeFile(resolve(out, '批量导入练习.xlsx'), Buffer.from(await book.xlsx.writeBuffer()), fileOptions)
}

async function populate(tx: Tx, admin: Person, submit: Person, partner: Person) {
  const domains = await tx.domain.findMany({ where: { active: true } })
  const dict = await tx.dictionary.findMany({ where: { kind: 'type', active: true } })
  const outcomes = await tx.dictionary.findMany({ where: { kind: 'completion', active: true } })
  const tags = await tx.tag.findMany({ where: { active: true } })
  const storage = resolve(process.env.UPLOAD_DIR || 'uploads')
  await mkdir(storage, { recursive: true })
  // 按最近更新时间依次写入，工作台最近活动也能展示新近记录。
  for (const { n, row } of cases.map((row, i) => ({ n: i + 1, row })).sort((a, b) => b.row[5] - a.row[5])) {
    const [
      board,
      kind,
      status,
      priority,
      age,
      ago,
      due,
      remind,
      title,
      originalContent,
      progress,
      next,
      riskDesc,
    ] = row
    const reqNo = number(n)
    const domainId = domains.find((d) => d.name === board)?.id ?? null
    const type = dict.find((d) => d.name === kind)?.code ?? null
    if ((board && !domainId) || (kind && !type))
      throw Error('需要启用对应板块和类型：' + board + ' / ' + kind)
    const ownerId = [1, 2, 13, 24].includes(n) ? null : admin.id
    const linked = [2, 4, 6, 9, 10, 11, 16, 25].includes(n)
    const person = linked ? submit : [3, 17].includes(n) ? admin : null
    const creator = linked && n !== 4 ? submit : admin
    const collaborator = [4, 5, 6, 7, 18, 23, 25].includes(n)
    const createdAt = at(-age, 9)
    const last = at(-ago, 15)
    const hasPlan = [5, 9, 11, 15, 16, 18, 19, 20, 21, 22, 25, 26].includes(n)
    const final = status === 'DONE'
    const isHeld = [7, 14].includes(n)
    const direct: Record<number, string> = {
      10: 'DECLINED',
      27: 'CANCELLED',
      28: 'DUPLICATE',
      29: 'UNNECESSARY',
    }
    const outcome = outcomes.find((d) => d.code === (direct[n] ?? 'NORMAL'))
    if (!outcome) throw Error('请先启用默认完成类型')
    if (final || n === 25) await tx.dictionary.update({ where: { id: outcome.id }, data: { used: true } })
    const dueDate = due === null ? null : date(due)
    const nextStep = final || isHeld ? null : (next ?? null)
    const nextFollowUpAt = final || remind === null ? null : date(remind)
    const closedAt = final ? at(-ago, 17) : null
    const deliveredAt = outcome.delivery ? closedAt : null
    const reason = final ? next : null
    const evaluationSummary = hasPlan ? '已确认实施范围。核对要点为' + originalContent : null
    const businessFeedback = n === 4 ? '已确认按供应商和合同查询，退款口径将在下一次对账时确认。' : null
    const relation = collaborator
      ? [{ userId: partner.id, kind: 'collaborator' }]
      : n === 15
        ? [{ userId: partner.id, kind: 'stakeholder' }]
        : n === 13
          ? [{ userId: admin.id, kind: 'collaborator' }]
          : []
    const { id: reqId } = await tx.requirement.create({
      data: {
        reqNo,
        source: 'DEMO',
        title,
        originalContent,
        domainId,
        type,
        priority,
        status,
        creator: who(creator).actor,
        creatorName: creator.name,
        ownerId,
        submitterId: person?.id,
        submitterName: n === 1 ? null : (person?.name ?? ['周明', '赵欣', '沈安', '方晓'][n % 4]),
        goal: progress ? originalContent : null,
        risk: progress
          ? riskDesc
            ? priority === 'P0' || [4, 18, 25].includes(n)
              ? 'HIGH'
              : 'MEDIUM'
            : 'NONE'
          : null,
        riskDesc,
        reason,
        isHeld,
        holdReason: isHeld ? next : null,
        completionType: final ? outcome.code : null,
        completionName: final ? outcome.name : null,
        countsAsDelivery: final && outcome.delivery,
        plannedOnlineDate: hasPlan ? dueDate : null,
        expectedOnlineDate: dueDate,
        workload: hasPlan ? 1 + (n % 5) : null,
        evaluationSummary,
        deliveredAt,
        closedAt,
        createdAt,
        lastFollowUpAt: progress ? last : createdAt,
        nextStep,
        nextFollowUpAt,
        businessFeedback,
        feedbackAt: businessFeedback ? at(-ago, 16) : null,
        deletedAt: n === 24 ? at(-1, 17) : null,
        deletedBy: n === 24 ? who(admin).actor : null,
        participants: { create: relation },
        tags: {
          create: tags
            .filter(
              (t) =>
                (riskDesc && t.name === '跨系统') ||
                (isHeld && t.name === '需协调') ||
                (['P0', 'P1'].includes(priority) && t.name === '重点项目'),
            )
            .map(({ id }) => ({ tag: { connect: { id } } })),
        },
      },
    })
    const log: {
      createdAt: Date
      actor: string
      actorName: string
      action: string
      changes: ReturnType<typeof json>
    }[] = []
    function add(time: Date, action: string, values: object = {}, actor = admin) {
      log.push({
        ...who(actor),
        createdAt: time,
        action,
        changes: json({ ownerAt: ownerId, domainAt: domainId, assessmentDomain: domainId, ...values }),
      })
    }
    add(createdAt, '创建需求', { title, priority }, creator)
    const flow =
      n === 25
        ? ['IN_PROGRESS', 'DONE', 'IN_PROGRESS']
        : direct[n]
          ? ['DONE']
          : final
            ? ['IN_PROGRESS', 'DONE']
            : status === 'PENDING'
              ? []
              : ['IN_PROGRESS']
    let before = 'PENDING'
    for (const after of flow) {
      if (!moves[before].includes(after)) throw Error('无效流转 ' + reqNo)
      const time =
        after === 'DONE' ? (closedAt ?? at(-2, 17)) : before === 'DONE' ? at(-1, 10) : at(-age + 1, 10)
      add(time, states[before] + ' → ' + states[after], {
        status: { before, after },
        ...(after === 'DONE'
          ? {
              outcome: { name: outcome.name, code: outcome.code, delivery: outcome.delivery },
              reason: { before: null, after: reason ?? '首轮修复已交付' },
            }
          : {}),
      })
      before = after
    }
    if (isHeld)
      add(at(-ago, 17), '挂起需求', {
        isHeld: { before: false, after: true },
        holdReason: { before: null, after: next },
      })
    if (hasPlan)
      add(at(-age + 2, 11), '调整跟进计划', { plannedOnlineDate: { before: null, after: dueDate } })
    async function entry(time: Date, content: string, actor: Person, shared = false, filename?: string) {
      const sharedAt = shared ? new Date(+time + 120000) : null
      const item = await tx.followUp.create({
        data: {
          reqId,
          ...who(actor),
          createdAt: time,
          occurredOn: day(time),
          content,
          ownerAt: ownerId,
          domainAt: domainId,
          sharedAt,
          sharedBy: shared ? who(admin).actor : null,
        },
      })
      const entryId = String(item.id)
      add(time, '记录进展', { entryId }, actor)
      if (filename) {
        const storageKey = randomUUID()
        const bytes = Buffer.from(
          'ReqStack 测试资料\n' +
            reqNo +
            ' ' +
            title +
            '\n' +
            content +
            '\n' +
            (shared
              ? '样本 A：合同金额 1000 元，付款 600 元，余额 400 元。'
              : '仅供内部复核。请将退款流水和抵扣明细分开核对。'),
        )
        await writeFile(resolve(storage, storageKey), bytes, fileOptions)
        const uploaded = new Date(+time + 60000)
        await tx.attachment.create({
          data: {
            reqId,
            followUpId: item.id,
            filename,
            storageKey,
            size: bytes.length,
            createdAt: uploaded,
            ...who(actor),
          },
        })
        add(uploaded, '上传附件', { filename }, actor)
      }
      if (sharedAt) add(sharedAt, '同步进展', { entryId })
    }
    if (n === 4) {
      await entry(
        at(-4, 11),
        '已与采购确认按供应商、合同和会计期间筛选，提供样本供核对。',
        admin,
        true,
        '付款样本-已同步.txt',
      )
      await entry(at(-2, 13), '内部抽查发现预付款抵扣会影响期末余额。', partner, false, '抵扣核对-内部.txt')
    }
    if (progress) {
      await entry(last, progress, collaborator ? partner : admin)
      if (nextStep)
        add(at(-ago, 16), '调整跟进计划', {
          nextStep: { before: null, after: nextStep },
          nextFollowUpAt: { before: null, after: nextFollowUpAt },
        })
    }
    if (businessFeedback)
      add(at(-ago, 16), '发布业务反馈', { businessFeedback: { before: null, after: businessFeedback } })
    if ([5, 6, 9, 15, 16, 18, 21, 25].includes(n)) {
      const ticket = 'TEST-' + (2100 + n),
        url = 'https://example.invalid/tickets/' + ticket
      const time = at(-age + 2, 14)
      await tx.link.create({ data: { reqId, ticket, url, createdAt: time, ...who(admin) } })
      add(time, '关联工单', { ticket, url })
    }
    if (n === 24) add(at(-1, 17), '移入回收站')
    log.sort((a, b) => +a.createdAt - +b.createdAt)
    const version = log.length
    if ([4, 12].includes(n)) {
      const analysisId = 'sample-' + reqNo,
        sourceVersion = n === 4 ? version : version - 1
      const business = businessOutput.parse({
        summary:
          n === 4
            ? '按合同汇总付款与冲销明细，支持导出未付余额。'
            : '按税号、发票金额和开票日期识别可自动勾稽的记录。',
        goals: [originalContent],
        businessDomain: board,
        requirementType: kind,
        questions: [n === 4 ? '是否需要按原币、记账本位币同时展示？' : '红冲发票是否必须由人工确认？'],
      })
      const internal = internalOutput.parse({
        evaluation: '【模拟分析】' + next,
        risk: { level: 'MEDIUM', description: riskDesc },
        estimatedWorkload: 3.5,
        workloadBasis: '按两类单据及一次对账验证估算，待复核。',
        suggestedPriority: 'P2',
      })
      const time = n === 4 ? at(0, 18) : at(-3, 12)
      await tx.agentResult.create({
        data: {
          reqId,
          analysisId,
          sourceVersion,
          sourceDomain: domainId,
          business,
          actor: 'demo:local',
          actorName: '模拟分析（本地样例）',
          createdAt: time,
          payload: { schemaVersion: '1.0', analysisId, sourceVersion, ...business, ...internal },
        },
      })
      add(time, '模拟分析', { sourceVersion })
    }
    log.sort((a, b) => +a.createdAt - +b.createdAt)
    await tx.history.createMany({ data: log.map((e) => ({ ...e, reqId })) })
    await tx.requirement.update({
      where: { id: reqId },
      data: {
        version,
        updatedAt: log.at(-1)!.createdAt,
        lastFollowUpAt: progress ? last : createdAt,
      },
    })
  }
}

async function main() {
  const url = new URL(process.env.DATABASE_URL!)
  if (
    !['127.0.0.1', 'localhost'].includes(url.hostname) ||
    !(
      url.pathname === '/reqstack' ||
      (process.env.REQSTACK_TEST === '1' && /^\/reqstack_\w*test\w*$/.test(url.pathname))
    )
  )
    throw Error('仅限本机 reqstack 或隔离测试库')
  const rebuild = process.argv.includes('--rebuild')
  const codes = [
    ...cases.map((_, i) => number(i + 1)),
    ...Array.from({ length: 12 }, (_, i) => 'DEMO-' + (1001 + i)),
  ]
  const current = await db.requirement.findMany({
    where: { reqNo: { in: codes } },
    select: { id: true, reqNo: true, source: true, version: true },
  })
  if (current.some((r) => r.source !== 'DEMO' || !codes.includes(r.reqNo)))
    throw Error('样例编号存在非样例记录，已停止')
  console.log(
    '命中样例（含回收站）',
    current.length,
    current
      .map((r) => r.reqNo)
      .sort()
      .join(' '),
    '其他需求',
    (await db.requirement.count()) - current.length,
    '目标样例',
    cases.length,
  )
  if (process.argv.includes('--preview')) return
  if (!rebuild && current.length) {
    if (cases.every((_, i) => current.some((r) => r.reqNo === number(i + 1)))) return
    throw Error('样例已存在，请先备份并核对 demo:preview 清单')
  }
  const existingUsers = await db.user.findMany({
    where: { username: { in: names } },
    select: { id: true, username: true, name: true },
  })
  if (
    existingUsers.length &&
    (!current.length ||
      existingUsers.length !== names.length ||
      !names.every((n) => existingUsers.some((u) => u.username === n)))
  )
    throw Error('测试账号存在冲突，保留现有数据')
  const activeDomains = await db.domain.findMany({ where: { active: true } })
  const activeTypes = await db.dictionary.findMany({ where: { active: true, kind: 'type' } })
  for (const [board, kind] of cases) {
    if (
      (board && !activeDomains.some((d) => d.name === board)) ||
      (kind && !activeTypes.some((d) => d.name === kind))
    )
      throw Error('请先核对本机板块和需求类型：' + board + ' / ' + kind)
  }
  if (await db.reportSchedule.count({ where: { enabled: true } }))
    throw Error('已有生效中的定时报告，请避免混入测试数据。')
  const admin = await db.user.findFirstOrThrow({
    where: { username: 'admin', active: true, roles: { some: { roleCode: 'ADMIN' } } },
    select: { id: true, name: true },
  })
  const hashes: string[] = []
  if (!existingUsers.length) {
    const passwords = names.map(() => randomBytes(18).toString('base64url'))
    hashes.push(...(await Promise.all(passwords.map((p) => hash(p, 12)))))
    await mkdir(resolve('output'), { recursive: true })
    await mkdir(out, { mode: 0o700 })
    await excel()
    await writeFile(
      resolve(out, '测试账号.txt'),
      names.map((name, i) => users[i] + '\n账号 ' + name + '\n密码 ' + passwords[i]).join('\n\n') +
        '\n\n仅供本机使用。测试完毕请在用户与权限中停用这两个账号。\n',
      fileOptions,
    )
  }
  const oldFiles = await db.$transaction(
    async (tx) => {
      const reqId = { in: current.map((r) => r.id) }
      const files = await tx.attachment.findMany({ where: { reqId }, select: { storageKey: true } })
      if (current.length) {
        if (!rebuild) throw Error('未指定重建')
        const reports = await tx.report.findMany({ select: { sources: true, body: true } })
        if (
          reports.some((r) =>
            current.some(
              (c) =>
                JSON.stringify(r).includes(c.reqNo) ||
                (Array.isArray(r.sources) &&
                  r.sources.some(
                    (s) => s && typeof s === 'object' && 'id' in s && String(s.id) === String(c.id),
                  )),
            ),
          )
        )
          throw Error('报告引用样例，已停止重建')
        if (
          (await tx.aiTask.count({ where: { reqId, activeReqId: { not: null } } })) ||
          (await tx.aiAction.count({ where: { reqId, state: 'EXECUTING' } }))
        )
          throw Error('样例仍有执行中的任务')
        await tx.aiAction.deleteMany({ where: { reqId } })
        await tx.aiToolCall.deleteMany({ where: { run: { task: { reqId } } } })
        await tx.aiRun.deleteMany({ where: { task: { reqId } } })
        await tx.aiTask.deleteMany({ where: { reqId } })
        await tx.notification.deleteMany({ where: { reqId } })
        await tx.attachment.deleteMany({ where: { reqId } })
        await tx.followUp.deleteMany({ where: { reqId } })
        await tx.history.deleteMany({ where: { reqId } })
        await tx.participant.deleteMany({ where: { reqId } })
        await tx.link.deleteMany({ where: { reqId } })
        await tx.agentResult.deleteMany({ where: { reqId } })
        const removed = await tx.requirement.deleteMany({ where: { OR: current } })
        if (removed.count !== current.length) throw Error('样例已变更，取消重建')
      }
      const people: Person[] = []
      for (const [i, username] of names.entries()) {
        const existing = existingUsers.find((u) => u.username === username)
        if (existing) {
          people.push(existing)
          continue
        }
        people.push(
          await tx.user.create({
            data: {
              username,
              name: users[i],
              password: hashes[i],
              roles: { create: { role: { connect: { code: 'SUBMITTER' } } } },
            },
            select: { id: true, name: true },
          }),
        )
      }
      await populate(tx, admin, people[0], people[1])
      return files
    },
    { timeout: 30000 },
  )
  if (oldFiles.length) {
    const archive = resolve(out, '旧附件-' + Date.now())
    await mkdir(archive, { recursive: true, mode: 0o700 })
    for (const { storageKey } of oldFiles)
      if (/^[a-f0-9-]{36}$/.test(storageKey)) {
        try {
          await rename(resolve(process.env.UPLOAD_DIR || 'uploads', storageKey), resolve(archive, storageKey))
        } catch {
          console.warn('旧样例附件未归档，请检查备份', storageKey)
        }
      }
  }
  console.log('已生成 ' + cases.length + ' 条协同测试需求。登录资料和 Excel 练习文件见 ' + out)
}
main()
  .catch((error) => {
    console.error(error.code ?? error.message)
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
