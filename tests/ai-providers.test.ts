import { describe, it, expect } from 'vitest'
import { openaiProvider } from '../apps/api/src/ai/openai'
import { bailianProvider } from '../apps/api/src/ai/bailian'
import { AiProviderError, type RunTrace } from '../apps/api/src/ai/contract'
import { prompts } from '../apps/api/src/ai/prompts'

const config = openaiProvider.configSchema.parse({
  baseUrl: 'https://llm.example.com/v1/',
})

describe('OpenAI 兼容适配器', () => {
  it('调用 Chat Completions、使用指定模型并记录追踪信息', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const transport: typeof fetch = async (input, init) => {
      calls.push({ url: String(input), init })
      return Response.json({
        id: 'resp-1',
        choices: [{ message: { content: JSON.stringify({ ok: true }) } }],
        usage: { total_tokens: 9 },
      })
    }
    const trace: RunTrace = { key: 'trace-1' }
    let saves = 0
    const output = await openaiProvider.run({
      config,
      secret: 'sk-test',
      timeoutSeconds: 30,
      transport,
      modelKey: 'model-business',
      system: prompts.business,
      input: '{"task":"business"}',
      trace,
      save: async () => {
        saves++
      },
    })
    expect(output).toEqual({ ok: true })
    expect(calls[0].url).toBe('https://llm.example.com/v1/chat/completions')
    expect(calls[0].init?.method).toBe('POST')
    const headers = new Headers(calls[0].init?.headers)
    expect(headers.get('authorization')).toBe('Bearer sk-test')
    const body = JSON.parse(String(calls[0].init?.body))
    expect(body.model).toBe('model-business')
    expect(body.response_format).toEqual({ type: 'json_object' })
    expect(body.messages).toEqual([
      { role: 'system', content: prompts.business },
      { role: 'user', content: '{"task":"business"}' },
    ])
    expect(trace.responseId).toBe('resp-1')
    expect(trace.usage).toEqual({ total_tokens: 9 })
    expect(saves).toBe(1)
  })
  it('内部评估可显式使用不同模型且不发送空密钥', async () => {
    const localConfig = openaiProvider.configSchema.parse({
      baseUrl: 'http://127.0.0.1:11434/v1',
    })
    const bodies: any[] = []
    const headers: Headers[] = []
    const transport: typeof fetch = async (_input, init) => {
      bodies.push(JSON.parse(String(init?.body)))
      headers.push(new Headers(init?.headers))
      return Response.json({
        choices: [{ message: { content: JSON.stringify({ evaluation: 'ok' }) } }],
      })
    }
    await openaiProvider.run({
      config,
      secret: null,
      timeoutSeconds: 30,
      transport,
      modelKey: 'model-internal',
      system: prompts.internal,
      input: '{"task":"internal"}',
      trace: { key: 'trace-2' },
      save: async () => {},
    })
    expect(bodies[0].model).toBe('model-internal')
    expect(headers[0].get('authorization')).toBeNull()
    await openaiProvider.run({
      config: localConfig,
      secret: null,
      timeoutSeconds: 30,
      transport,
      modelKey: 'local-model',
      system: prompts.internal,
      input: '{"task":"internal"}',
      trace: { key: 'trace-3' },
      save: async () => {},
    })
    expect(bodies[1].model).toBe('local-model')
    expect(bodies[1].messages[0].content).toBe(prompts.internal)
  })
  it('将常见异常转换为可读错误', async () => {
    const base = {
      config,
      secret: 'sk-test',
      timeoutSeconds: 30,
      modelKey: 'model-business' as const,
      system: prompts.business,
      input: '{}',
      trace: { key: 'k' },
      save: async () => {},
    }
    await expect(
      openaiProvider.run({
        ...base,
        transport: async () => Response.json({}, { status: 401 }),
      }),
    ).rejects.toThrow(AiProviderError)
    await expect(
      openaiProvider.run({
        ...base,
        transport: async () => Response.json({ choices: [{ message: { content: '带 Markdown 的结果' } }] }),
      }),
    ).rejects.toThrow('JSON')
    await expect(
      openaiProvider.run({
        ...base,
        transport: async () => Response.json({ choices: [{ message: { content: '{}' } }] }),
      }),
    ).resolves.toEqual({})
    await expect(
      openaiProvider.run({
        ...base,
        transport: async () => Response.json({ unexpected: true }),
      }),
    ).rejects.toThrow('格式不正确')
    await expect(
      openaiProvider.run({
        ...base,
        transport: async () => Response.json({ choices: [{ message: { content: '' } }] }),
      }),
    ).rejects.toThrow('未返回正文')
  })
  it('连接检查发送最小 Chat Completions 探测并校验状态', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const ok = await openaiProvider.test({
      modelKey: 'model-default',
      config,
      secret: 'sk-test',
      timeoutSeconds: 30,
      transport: async (input, init) => {
        calls.push({ url: String(input), init })
        return Response.json({ choices: [{ message: { content: 'pong' } }] })
      },
    })
    expect(ok).toContain('可访问')
    expect(calls).toHaveLength(1)
    expect(calls[0].url).toBe('https://llm.example.com/v1/chat/completions')
    expect(calls[0].init?.method).toBe('POST')
    expect(new Headers(calls[0].init?.headers).get('authorization')).toBe('Bearer sk-test')
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({
      model: 'model-default',
      messages: [{ role: 'user', content: 'ping' }],
      max_tokens: 1,
    })
    await expect(
      openaiProvider.test({
        modelKey: 'model-default',
        config,
        secret: 'sk-test',
        timeoutSeconds: 30,
        transport: async () => Response.json({}, { status: 401 }),
      }),
    ).rejects.toThrow('不可访问（401）')
  })
  it('校验服务地址与配置结构', () => {
    expect(openaiProvider.configSchema.safeParse({ baseUrl: 'http://llm.example.com/v1' }).success).toBe(
      false,
    )
    expect(
      openaiProvider.configSchema.safeParse({
        baseUrl: 'https://llm.example.com/v1?token=1',
      }).success,
    ).toBe(false)
    for (const field of ['model', 'businessModel', 'internalModel']) {
      expect(openaiProvider.configSchema.safeParse({ ...config, [field]: 'old' }).success).toBe(false)
    }
    expect(openaiProvider.configSchema.parse({ baseUrl: 'https://llm.example.com/v1' }).jsonMode).toBe(true)
  })
})

describe('阿里云百炼适配器', () => {
  it('使用默认兼容地址、要求密钥并支持覆盖专属域名', () => {
    expect(bailianProvider.type).toBe('BAILIAN')
    expect(bailianProvider.requiresSecret).toBe(true)
    const defaults = bailianProvider.configSchema.parse({})
    expect(defaults.baseUrl).toBe('https://dashscope.aliyuncs.com/compatible-mode/v1')
    expect(bailianProvider.configSchema.parse({ baseUrl: '' }).baseUrl).toBe(
      'https://dashscope.aliyuncs.com/compatible-mode/v1',
    )
    expect(
      bailianProvider.configSchema.parse({
        baseUrl: 'https://workspace.cn-beijing.maas.aliyuncs.com/compatible-mode/v1/',
      }).baseUrl,
    ).toBe('https://workspace.cn-beijing.maas.aliyuncs.com/compatible-mode/v1')
    expect(bailianProvider.configSchema.safeParse({ baseUrl: 'http://llm.example.com/v1' }).success).toBe(
      false,
    )
  })
  it('复用兼容协议调用百炼并携带密钥', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    const output = await bailianProvider.run({
      config: bailianProvider.configSchema.parse({}),
      secret: 'sk-bailian',
      timeoutSeconds: 30,
      transport: async (input, init) => {
        calls.push({ url: String(input), init })
        return Response.json({
          id: 'resp-bailian',
          choices: [{ message: { content: JSON.stringify({ ok: true }) } }],
        })
      },
      modelKey: 'qwen-plus',
      system: prompts.business,
      input: '{}',
      trace: { key: 'trace-bailian' },
      save: async () => {},
    })
    expect(output).toEqual({ ok: true })
    expect(calls[0].url).toBe('https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions')
    expect(new Headers(calls[0].init?.headers).get('authorization')).toBe('Bearer sk-bailian')
  })
})

it('Pi 接收真实 SSE 分块并组装结构化响应', async () => {
  const chunks = ['{"summary":', '"成功"}'].map(
    (content, index) =>
      'data: ' +
      JSON.stringify({
        id: 'sse',
        choices: [{ index: 0, delta: { content }, finish_reason: index ? 'stop' : null }],
      }) +
      '\n\n',
  )
  const result = await openaiProvider.run({
    config,
    secret: null,
    modelKey: 'model-business',
    system: '只输出 JSON',
    input: '测试',
    timeoutSeconds: 5,
    trace: { key: 'sse' },
    save: async () => {},
    transport: async () =>
      new Response(chunks.join('') + 'data: [DONE]\n\n', {
        headers: { 'content-type': 'text/event-stream' },
      }),
  })
  expect(result).toEqual({ summary: '成功' })
})
