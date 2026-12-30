import { AiProviderError, type ProviderRunContext } from './contract'

// 在 Pi 的传输层兼容只返回完整 JSON 的网关。两种响应共用同一套工具循环和输出校验。
async function normalize(response: Response, ctx: ProviderRunContext) {
  if (!response.ok) {
    await response.body?.cancel()
    throw new AiProviderError('模型服务请求失败（' + response.status + '），请检查地址、密钥和模型')
  }
  const stream = response.headers.get('content-type')?.includes('text/event-stream')
  let size = 0
  const body = response.body?.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        size += chunk.length
        if (size > 4 * 1024 * 1024) throw new AiProviderError('模型响应过大')
        controller.enqueue(chunk)
      },
    }),
  )
  if (stream) return new Response(body, { headers: response.headers })
  const raw = await new Response(body).json().catch(() => null)
  const msg = raw?.choices?.[0]?.message
  if (!msg) throw new AiProviderError('模型服务返回格式不正确')
  if (!msg.content && !msg.tool_calls?.length) throw new AiProviderError('模型未返回正文')
  ctx.trace.usage = raw.usage && { total_tokens: Number(raw.usage.total_tokens) || 0 }
  const delta = { ...msg, tool_calls: msg.tool_calls?.map((t: object, index: number) => ({ ...t, index })) }
  const chunk = {
    id: raw.id,
    choices: [
      {
        index: 0,
        delta,
        finish_reason: raw.choices[0].finish_reason ?? (msg.tool_calls?.length ? 'tool_calls' : 'stop'),
      },
    ],
  }
  return new Response('data: ' + JSON.stringify(chunk) + '\n\ndata: [DONE]\n\n', {
    headers: { 'content-type': 'text/event-stream' },
  })
}

export async function runPi(ctx: ProviderRunContext, config: { baseUrl: string; jsonMode: boolean }) {
  const [{ Agent }, { stream }] = await Promise.all([
    import('@earendil-works/pi-agent-core'),
    import('@earendil-works/pi-ai/api/openai-completions'),
  ])
  const model = {
    id: ctx.modelKey,
    name: ctx.modelKey,
    api: 'openai-completions' as const,
    provider: 'reqstack',
    baseUrl: config.baseUrl,
    reasoning: false,
    input: ['text' as const],
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    contextWindow: 128000,
    maxTokens: 8192,
    compat: { supportsDeveloperRole: false, supportsStore: false, supportsUsageInStreaming: false },
  }
  let failure: unknown,
    turns = 0,
    calls = 0
  const agent = new Agent({
    initialState: { systemPrompt: ctx.system, model, tools: ctx.tools ?? [] },
    toolExecution: 'sequential',
    beforeToolCall: async () => {
      if (++calls > (ctx.maxCalls ?? 8)) {
        failure = new AiProviderError('已达工具调用上限')
        agent.abort()
        return { block: true, reason: '已达工具调用上限' }
      }
    },
    streamFn: (_, context, options) =>
      stream(model, context, {
        ...options,
        apiKey: ctx.secret || 'anonymous',
        maxRetries: 0,
        cacheRetention: 'none',
        onPayload: (payload) => {
          const data = payload as { messages: { role: string; content: any }[] }
          for (const m of data.messages)
            if (
              m.role === 'user' &&
              Array.isArray(m.content) &&
              m.content.length === 1 &&
              m.content[0].type === 'text'
            )
              m.content = m.content[0].text
          return config.jsonMode ? { ...data, response_format: { type: 'json_object' } } : data
        },
        fetch: async (url, init) => {
          try {
            if (++turns > (ctx.maxTurns ?? 6)) throw new AiProviderError('已达模型轮次上限')
            const headers = new Headers(init?.headers)
            if (!ctx.secret) headers.delete('authorization')
            const response = await (ctx.transport ?? fetch)(url, { ...init, headers, redirect: 'error' })
            return await normalize(response, ctx)
          } catch (e) {
            failure =
              e instanceof AiProviderError ? e : new AiProviderError('模型服务请求失败，请检查网络和超时设置')
            throw failure
          }
        },
      }),
  })
  const timer = setTimeout(() => {
    failure = new AiProviderError('分析超时')
    agent.abort()
  }, ctx.timeoutSeconds * 1000)
  try {
    await agent.prompt(ctx.input)
    if (failure) throw failure
    const answer = agent.state.messages.at(-1)
    if (answer?.role !== 'assistant' || answer.stopReason !== 'stop')
      throw new AiProviderError('模型未完成分析，请检查模型与工具配置')
    ctx.trace.responseId = answer.responseId
    ctx.trace.usage ??= { total_tokens: answer.usage.totalTokens }
    await ctx.save()
    const content = answer.content
      .map((x) => (x.type === 'text' ? x.text : ''))
      .join('')
      .trim()
    if (!content) throw new AiProviderError('模型未返回正文')
    try {
      return JSON.parse(content)
    } catch {
      throw new AiProviderError('模型返回的正文不是有效 JSON')
    }
  } finally {
    clearTimeout(timer)
  }
}
