import { it, expect, afterAll } from 'vitest'
import { serviceHeaders, credentials } from '../apps/api/src/ai/mcp'
import type { Actor } from '../apps/api/src/core'
import type { AiMcpServer } from '@prisma/client'
const previous = { ...process.env }
const endpoint = 'https://mcp.invalid/mcp'
process.env.MCP_ALLOWED_ENDPOINTS = endpoint
process.env.SECRETS_KEY = Buffer.alloc(32, 1).toString('base64')
afterAll(() => {
  process.env = previous
})
it.each([
  ['NONE', {}],
  ['API_KEY', { 'X-API-Key': 'test-secret' }],
  ['BEARER', { Authorization: 'Bearer test-secret' }],
  ['HEADER', { 'X-App-Key': 'test-secret' }],
])('服务级凭证 %s 不向目录暴露明文', async (authType, headers) => {
  const server = credentials({
    endpoint,
    authType,
    secret: 'test-secret',
    authHeader: 'X-App-Key',
  }) as AiMcpServer
  expect(server.secret).not.toBe('test-secret')
  expect(await serviceHeaders(server, {} as Actor)).toEqual(headers)
})
it('限制地址、敏感请求头与旧凭证复用', () => {
  expect(() => credentials({ endpoint, authType: 'HEADER', authHeader: 'Host', secret: 'test' })).toThrow()
  expect(() => credentials({ endpoint: endpoint + '/other', authType: 'NONE' })).toThrow()
  expect(() =>
    credentials({ endpoint, authType: 'BEARER' }, {
      endpoint,
      authType: 'API_KEY',
      secret: 'old',
    } as AiMcpServer),
  ).toThrow()
})
