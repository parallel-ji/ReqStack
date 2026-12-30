import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parse } from 'dotenv'
import { afterEach, expect, it, vi } from 'vitest'
import { initializeAdmin } from '../apps/api/src/bootstrap'
import { db, type Tx } from '../apps/api/src/core'
import { compare } from 'bcryptjs'

it('生成的配置可连接 Compose 数据库，重复执行不覆盖密钥', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'reqstack-env-'))
  try {
    copyFileSync('.env.example', join(cwd, '.env.example'))
    const generate = () => spawnSync(process.execPath, [resolve('docker/env.mjs')], { cwd })
    expect(generate().status).toBe(0)
    const read = () => readFileSync(join(cwd, '.env'), 'utf8')
    const content = read()
    const env = parse(content)
    expect(content).not.toContain('replace_me')
    expect(new URL(env.DATABASE_URL).password).toBe(env.MYSQL_PASSWORD)
    expect(env.ALLOW_HTTP_AUTH_ENDPOINTS).toBe('false')
    expect(env.ADMIN_PASSWORD.length).toBeGreaterThanOrEqual(12)
    expect(Buffer.from(env.SECRETS_KEY, 'base64')).toHaveLength(32)
    expect(generate().status).not.toBe(0)
    expect(read()).toBe(content)
  } finally {
    rmSync(cwd, { recursive: true })
  }
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

function installState(pending: boolean, hasUser: boolean) {
  const tx = {
    config: { deleteMany: vi.fn().mockResolvedValue({ count: Number(pending) }) },
    user: { findFirst: vi.fn().mockResolvedValue(hasUser ? { id: 2n } : null), create: vi.fn() },
    role: { findFirst: vi.fn().mockResolvedValue({ code: 'ADMIN' }) },
  }
  vi.spyOn(db, '$transaction').mockImplementation(async (run) => run(tx as unknown as Tx))
  return tx
}

it('新装使用配置中的密码创建一次管理员，数据库只接收哈希', async () => {
  const tx = installState(true, false)
  const password = crypto.randomUUID()
  vi.stubEnv('ADMIN_PASSWORD', password)
  await initializeAdmin()
  expect(tx.config.deleteMany).toHaveBeenCalledWith({ where: { key: 'bootstrapAdmin', value: 1 } })
  expect(tx.user.create).toHaveBeenCalledTimes(1)
  const { data } = tx.user.create.mock.calls[0][0]
  expect(data.username).toBe('admin')
  expect(data.roles.create.role.connect.code).toBe('ADMIN')
  expect(await compare(password, data.password)).toBe(true)
})

it('已有用户且无新装标记时，即使没有初始密码也不补建管理员', async () => {
  const tx = installState(false, true)
  vi.stubEnv('ADMIN_PASSWORD', undefined)
  await initializeAdmin()
  expect(tx.user.create).not.toHaveBeenCalled()
  expect(tx.role.findFirst).not.toHaveBeenCalled()
})

it.each([
  [true, false, 'short', 'ADMIN_PASSWORD'],
  [true, true, crypto.randomUUID(), '已有用户'],
  [false, false, crypto.randomUUID(), '导入结果'],
] as const)('拒绝异常的安装状态，提示 %s / %s', async (pending, hasUser, password, message) => {
  const tx = installState(pending, hasUser)
  vi.stubEnv('ADMIN_PASSWORD', password)
  await expect(initializeAdmin()).rejects.toThrow(message)
  expect(tx.user.create).not.toHaveBeenCalled()
})
