import { ConflictException } from '@nestjs/common'
import { Prisma } from '@prisma/client'
import { db, found, need, type Tx } from './core'

// JSON 保存的板块授权没有外键。写入前锁定授权范围，防止与删除并发产生失效引用。
export async function checkDomainScope(tx: Tx, ids: string[]) {
  if (!ids.length) return
  const unique = [...new Set(ids)].map(BigInt)
  const rows = await tx.$queryRaw<{ id: bigint }[]>`
    SELECT id FROM reqstack_business_domain WHERE id IN (${Prisma.join(unique)}) AND active = 1 FOR SHARE`
  need(rows.length === unique.length, '授权板块不存在或已停用，请重新选择')
}

function unused(count: number, resource: string, source: string) {
  if (count)
    throw new ConflictException(`该${resource}仍被${source}引用，无法删除。请先解除关联，或改为停用。`)
}

export async function deleteDirectory(resource: string, target: bigint) {
  need(['domains', 'tags', 'dict'].includes(resource), '此配置不支持删除')
  return db.$transaction(async (tx) => {
    // 先锁定父记录，再检查关联，防止数据库级联解除权限或清空需求归属。
    if (resource === 'domains') {
      await tx.$queryRaw`SELECT id FROM reqstack_business_domain WHERE id = ${target} FOR UPDATE`
      const domain = found(
        await tx.domain.findUnique({
          where: { id: target },
          select: { _count: { select: { requirements: true, users: true } } },
        }),
      )
      unused(domain._count.requirements, '业务板块', '需求（含回收站）')
      unused(domain._count.users, '业务板块', '用户授权')
      const contains = { array_contains: [String(target)] }
      unused(await tx.token.count({ where: { domains: contains } }), '业务板块', 'API 密钥')
      unused(await tx.aiTool.count({ where: { domains: contains } }), '业务板块', '智能体工具授权')
      unused(
        await tx.authProvider.count({
          where: { config: { path: '$.provisioning.defaultDomains', ...contains } },
        }),
        '业务板块',
        '登录方式的默认板块配置',
      )
      unused(await tx.agentResult.count({ where: { sourceDomain: target } }), '业务板块', '历史分析结果')
      unused(await tx.aiAction.count({ where: { sourceDomain: target } }), '业务板块', '智能体操作记录')
      await tx.domain.delete({ where: { id: target } })
    } else if (resource === 'tags') {
      await tx.$queryRaw`SELECT id FROM reqstack_tag WHERE id = ${target} FOR UPDATE`
      const tag = found(
        await tx.tag.findUnique({
          where: { id: target },
          select: { _count: { select: { requirements: true } } },
        }),
      )
      unused(tag._count.requirements, '标签', '需求（含回收站）')
      await tx.tag.delete({ where: { id: target } })
    } else {
      await tx.$queryRaw`SELECT id FROM reqstack_dictionary_item WHERE kind='completion' AND active=1 FOR UPDATE`
      const [item] = await tx.$queryRaw<{ kind: string; code: string; used: boolean }[]>`
        SELECT kind, code, used FROM reqstack_dictionary_item WHERE id = ${target} FOR UPDATE`
      if (found(item).kind === 'completion') {
        unused(
          Number(item.used) || (await tx.requirement.count({ where: { completionType: item.code } })),
          '完成类型',
          '办结记录',
        )
        need(
          await tx.dictionary.count({ where: { kind: 'completion', active: true, id: { not: target } } }),
          '至少保留一个启用的完成类型',
        )
        await tx.dictionary.delete({ where: { id: target } })
        return true
      }
      need(found(item).kind === 'type', '状态和优先级为系统固定字典，不能删除')
      unused(await tx.requirement.count({ where: { type: item.code } }), '需求类型', '需求（含回收站）')
      await tx.dictionary.delete({ where: { id: target } })
    }
    return true
  })
}
