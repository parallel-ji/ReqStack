import { db, includeUser, profile, need } from './core'
import { initializeAdmin } from './bootstrap'
import { shift } from '../../../packages/shared'
async function demo() {
  await initializeAdmin()
  const user = await db.user.findUniqueOrThrow({ where: { username: 'admin' }, include: includeUser })
  need(user.active && profile(user).permissions.includes('admin'), '导入演示数据需要有效的 admin 管理员')
  const admin = user.id
  const domains = await db.domain.findMany({ where: { active: true } })
  const types = await db.dictionary.findMany({
    where: { kind: 'type', active: true },
    orderBy: { sort: 'asc' },
  })
  const outcome = await db.dictionary.findFirstOrThrow({
    where: { kind: 'completion', active: true },
    orderBy: { sort: 'asc' },
  })
  const titles = [
    '采购付款分析报表增加账期维度',
    '财务月结数据自动核对',
    '统一供应商主数据编码',
    '经营罗盘新增门店同比分析',
    '库存明细同步频率调整',
    '发票台账支持批量导出',
    '优化移动端费用审批体验',
    '预算执行看板权限调整',
    '核对跨系统订单状态',
    '销售日报自动发送',
    '数据仓库任务异常提醒',
    '历史采购合同数据迁移',
  ]
  for (const [i, title] of titles.entries()) {
    const reqNo = 'DEMO-' + (1001 + i),
      actor = 'user:' + admin
    const done = i % 6 === 5
    const held = i % 6 === 3
    const now = new Date()
    const status = ['PENDING', 'IN_PROGRESS', 'IN_PROGRESS', 'IN_PROGRESS', 'PENDING', 'DONE'][i % 6]
    const author = { actor, actorName: '系统管理员' }
    await db.requirement.upsert({
      where: { reqNo },
      update: {},
      create: {
        reqNo,
        title,
        originalContent: title + '，请协调相关业务团队确认范围及交付时间。',
        domainId: i === 4 ? null : (domains[i % domains.length]?.id ?? null),
        priority: ['P1', 'P0', 'P2', 'P1', 'P2', 'P3'][i % 6],
        source: 'DEMO',
        creator: actor,
        creatorName: '系统管理员',
        ownerId: status === 'PENDING' ? null : admin,
        submitterName: ['李敏', '周明', '张晓', '陈晨'][i % 4],
        type: types[i % types.length]?.code ?? null,
        status,
        isHeld: held,
        holdReason: held ? '等待业务方提供口径' : null,
        completionType: done ? outcome.code : null,
        completionName: done ? outcome.name : null,
        countsAsDelivery: done && outcome.delivery,
        closedAt: done ? now : null,
        deliveredAt: done && outcome.delivery ? now : null,
        plannedOnlineDate: i % 6 === 1 ? shift(i + 2) : null,
        expectedOnlineDate: shift(i - 2),
        nextFollowUpAt: i % 3 === 0 ? shift(0) : null,
        createdAt: new Date(Date.now() - i * 86400000),
        lastFollowUpAt: new Date(Date.now() - i * 86400000),
        history: {
          create: [
            { ...author, createdAt: new Date(+now - i * 86400000), action: '创建需求', changes: { title } },
            ...(status === 'PENDING'
              ? []
              : [
                  {
                    ...author,
                    action: done ? '待跟进 → 已完成' : '待跟进 → 跟进中',
                    changes: {
                      status: { before: 'PENDING', after: status },
                      ...(done
                        ? { outcome: { name: outcome.name, code: outcome.code, delivery: outcome.delivery } }
                        : {}),
                    },
                  },
                ]),
          ],
        },
      },
    })
  }
  if (await db.requirement.count({ where: { completionType: outcome.code } }))
    await db.dictionary.update({ where: { id: outcome.id }, data: { used: true } })
}

demo()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => db.$disconnect())
