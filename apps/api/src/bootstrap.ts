import { hash } from 'bcryptjs'
import { db, need } from './core'
import { BUILTIN_ADMIN_ROLE } from './roles'

// 仅新装 SQL 写入标记。管理员在使用中可能被停用、降权或删除，不能按用户名补建。
export async function initializeAdmin() {
  await db.$transaction(async (tx) => {
    // 删除操作同时锁定标记。并发启动时只有一个实例能领取，失败回滚后可重新启动。
    const pending = await tx.config.deleteMany({ where: { key: 'bootstrapAdmin', value: 1 } })
    const existing = await tx.user.findFirst({ select: { id: true } })
    if (!pending.count) {
      need(existing, '未找到用户或首次安装标记，请检查初始化 SQL 的导入结果')
      return
    }

    const password = process.env.ADMIN_PASSWORD ?? ''
    need(
      password.trim().length >= 12 && password.length <= 64,
      '首次启动请在 .env 中设置 12 到 64 位的 ADMIN_PASSWORD',
    )
    need(!existing, '已有用户，已停止首次初始化，请检查数据库')
    const role = await tx.role.findFirst({
      where: {
        code: BUILTIN_ADMIN_ROLE,
        active: true,
        builtin: true,
        permissions: { some: { permissionCode: 'admin' } },
      },
      select: { code: true },
    })
    need(role, '管理员角色或权限不完整，请检查初始化 SQL 的导入结果')
    await tx.user.create({
      data: {
        username: 'admin',
        name: '系统管理员',
        global: true,
        password: await hash(password, 12),
        roles: { create: { role: { connect: { code: BUILTIN_ADMIN_ROLE } } } },
      },
    })
  })
}
