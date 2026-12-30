import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { AiMcpServer, AiTool } from '@prisma/client'
import { BadRequestException } from '@nestjs/common'
import { z } from 'zod'
import Ajv from 'ajv'
import { db, digest, json, need, type Actor } from '../core'
import { encryptSecret, decryptSecret, secretsReady } from '../secrets'

export function endpoint(value: string) {
  const u = new URL(z.string().url().max(512).parse(value))
  const allowed = (process.env.MCP_ALLOWED_ENDPOINTS ?? '').split(',').map((s) => s.trim())
  need(
    ['http:', 'https:'].includes(u.protocol) &&
      !u.search &&
      !u.hash &&
      !u.password &&
      !u.username &&
      allowed.includes(u.href),
    '请在 MCP_ALLOWED_ENDPOINTS 中登记完整的 MCP 服务地址',
  )
  return u
}

export function credentials(b: Record<string, unknown>, old?: AiMcpServer) {
  const url = endpoint(String(b.endpoint))
  const authType = z.enum(['NONE', 'BEARER', 'API_KEY', 'HEADER']).parse(b.authType)
  const authHeader =
    authType === 'HEADER'
      ? z
          .string()
          .regex(/^[a-zA-Z][a-zA-Z0-9-]{0,63}$/)
          .parse(b.authHeader)
      : null
  if (authHeader)
    need(
      !/^(host|content-.*|cookie|connection|transfer-encoding|upgrade|proxy-.*|mcp-.*|accept|idempotency-key|x-forwarded-.*|forwarded)$/i.test(
        authHeader,
      ),
      '该请求头不可用',
    )
  let secret: string | null = null
  if (authType !== 'NONE') {
    if (b.secret) {
      need(secretsReady(), '请先设置 SECRETS_KEY')
      secret = encryptSecret(
        z
          .string()
          .trim()
          .min(1)
          .max(4096)
          .regex(/^[ -~]+$/)
          .parse(b.secret),
      )
    } else if (old?.endpoint === url.href && old.authType === authType && old.authHeader === authHeader)
      secret = old.secret
    need(secret, '请填写凭证，更换服务地址或认证方式后需要重新填写')
  }
  return { endpoint: url.href, authType, authHeader, secret }
}

// 未来可在这里根据当前登录身份解析个人授权，凭据不进入智能体上下文。
export type CredentialResolver = (server: AiMcpServer, actor: Actor) => Promise<Record<string, string>>
export const serviceHeaders: CredentialResolver = async (server) => {
  const headers: Record<string, string> = {}
  if (server.authType === 'NONE') return headers
  const value = decryptSecret(server.secret!)
  if (server.authType === 'BEARER') headers.Authorization = 'Bearer ' + value
  else headers[server.authHeader || 'X-API-Key'] = value
  return headers
}
async function connected<T>(
  server: AiMcpServer,
  a: Actor,
  work: (c: Client) => Promise<T>,
  signal?: AbortSignal,
  key?: string,
) {
  const url = endpoint(server.endpoint)
  need(server.enabled, '请先启用 MCP 服务')
  const client = new Client({ name: 'reqstack', version: '1.0.0' })
  const deadline = AbortSignal.timeout(15000)
  try {
    const headers = await serviceHeaders(server, a)
    const transport = new StreamableHTTPClientTransport(url, {
      requestInit: { headers, redirect: 'error' },
      reconnectionOptions: {
        maxRetries: 0,
        maxReconnectionDelay: 0,
        initialReconnectionDelay: 0,
        reconnectionDelayGrowFactor: 1,
      },
      fetch: async (input, init) => {
        need(new URL(String(input)).href === url.href)
        const h = new Headers(init?.headers)
        if (key && typeof init?.body === 'string' && JSON.parse(init.body).method === 'tools/call')
          h.set('Idempotency-Key', key)
        const response = await fetch(input, {
          ...init,
          headers: h,
          redirect: 'error',
          signal: AbortSignal.any([
            deadline,
            ...(init?.signal ? [init.signal] : []),
            ...(signal ? [signal] : []),
          ]),
        })
        if (!response.body) return response
        let n = 0
        const body = response.body.pipeThrough(
          new TransformStream<Uint8Array, Uint8Array>({
            transform(chunk, controller) {
              n += chunk.length
              if (n > 1024 * 1024) throw new Error('MCP 响应过大')
              controller.enqueue(chunk)
            },
          }),
        )
        return new Response(body, { status: response.status, headers: response.headers })
      },
    })
    await client.connect(transport, { timeout: 15000 })
    return await work(client)
  } catch {
    throw new BadRequestException('MCP 请求未完成，请核对连接、工具定义或授权')
  } finally {
    await client.close().catch(() => {})
  }
}

const canonical = (v: any): any =>
  Array.isArray(v)
    ? v.map(canonical)
    : v && typeof v === 'object'
      ? Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, canonical(v[k])]),
        )
      : v
export const fingerprint = (v: unknown) => digest(JSON.stringify(canonical(v)))
async function discover(c: Client) {
  const tools = []
  let cursor: string | undefined
  for (let i = 0; i < 20; i++) {
    const page = await c.listTools({ cursor }, { timeout: 15000 })
    for (const t of page.tools) {
      need(
        tools.length < 300 && /^[\w.:-]{1,120}$/.test(t.name) && JSON.stringify(t.inputSchema).length < 32768,
      )
      tools.push({
        name: t.name,
        description: (t.description || t.name).slice(0, 1500),
        inputSchema: json(t.inputSchema),
        schemaHash: fingerprint(t),
      })
    }
    cursor = page.nextCursor
    if (!cursor) return tools
  }
  throw new Error('工具分页超限')
}
export async function syncMcp(server: AiMcpServer, a: Actor, sync: boolean) {
  const tools = await connected(server, a, discover)
  await db.$transaction(
    async (tx) => {
      await tx.aiMcpServer.update({
        where: { id: server.id, revision: server.revision },
        data: { lastCheckAt: new Date() },
      })
      if (!sync) return
      const old = await tx.aiTool.findMany({ where: { serverId: server.id } })
      for (const t of tools) {
        const toolKey = 'mcp_' + server.id + '_' + t.name
        const previous = old.find((o) => o.toolKey === toolKey)
        if (previous?.schemaHash === t.schemaHash && previous.available) continue
        await tx.aiTool.upsert({
          where: { toolKey },
          create: {
            ...t,
            toolKey,
            serverId: server.id,
            effect: 'UNKNOWN',
            permission: 'NONE',
            scenes: [],
            domains: [],
          },
          update: {
            ...t,
            enabled: false,
            available: true,
            effect: 'UNKNOWN',
            permission: 'NONE',
            scenes: [],
            domains: [],
            revision: { increment: 1 },
          },
        })
      }
      await tx.aiTool.updateMany({
        where: { serverId: server.id, name: { notIn: tools.map((t) => t.name) }, available: true },
        data: { available: false, enabled: false, revision: { increment: 1 } },
      })
    },
    { timeout: 20000 },
  )
  return { count: tools.length }
}
export function validateParams(schema: unknown, args: unknown) {
  const ajv = new Ajv({ strict: false, validateFormats: false, addUsedSchema: false })
  need(typeof schema === 'object' && schema && ajv.validate(schema as object, args), '工具参数与工具定义不符')
}
export async function invokeMcp(
  t: AiTool & { server: AiMcpServer },
  a: Actor,
  args: Record<string, unknown>,
  signal?: AbortSignal,
  key?: string,
) {
  validateParams(t.inputSchema, args)
  return connected(
    t.server,
    a,
    async (c) => {
      const live = (await discover(c)).find((x) => x.name === t.name)
      if (!live || live.schemaHash !== t.schemaHash) {
        await db.aiTool.updateMany({
          where: { id: t.id, revision: t.revision },
          data: { enabled: false, revision: { increment: 1 } },
        })
        throw new Error('工具已变化')
      }
      const result = await c.callTool({ name: t.name, arguments: args }, undefined, { timeout: 15000 })
      return { failed: !!result.isError, content: result.structuredContent ?? result.content }
    },
    signal,
    key,
  )
}
