import { discoverModels } from './model-list'
import { runPi } from './pi'
import { z } from 'zod'
import { AiProviderError } from './contract'
import type { AiProviderAdapter, ProviderContext, ProviderRunContext } from './contract'

const baseUrl = (defaultUrl?: string) =>
  z.preprocess(
    (v) => (v === '' || v == null ? defaultUrl : v),
    z
      .string()
      .trim()
      .max(512)
      .url()
      .transform((s) => s.replace(/\/+$/, ''))
      .refine((s) => {
        if (!URL.canParse(s)) return false
        const url = new URL(s)
        if (url.username || url.password || url.search || url.hash) return false
        if (url.protocol === 'https:') return true
        return (
          process.env.NODE_ENV !== 'production' &&
          ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) &&
          url.protocol === 'http:'
        )
      }, '模型服务仅支持不含凭据和参数的 HTTPS 地址'),
  )

export const compatibleConfigSchema = (defaultBaseUrl?: string) =>
  z
    .object({
      baseUrl: baseUrl(defaultBaseUrl),
      jsonMode: z.boolean().default(true),
    })
    .strict('只支持服务地址和 JSON 模式，请在模型目录中配置模型')

type CompatibleConfig = z.infer<ReturnType<typeof compatibleConfigSchema>>

const headersOf = (secret: string | null, contentType = false) => {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (contentType) headers['Content-Type'] = 'application/json'
  if (secret) headers.Authorization = 'Bearer ' + secret
  return headers
}

export function compatibleProvider(options: {
  type: string
  label: string
  requiresSecret: boolean
  defaultBaseUrl?: string
}): AiProviderAdapter {
  const configSchema = compatibleConfigSchema(options.defaultBaseUrl)
  async function request(ctx: ProviderContext, body: Record<string, unknown>, timeoutMs: number) {
    const c = configSchema.parse(ctx.config)
    const transport = ctx.transport ?? fetch
    return transport(c.baseUrl + '/chat/completions', {
      method: 'POST',
      headers: headersOf(ctx.secret, true),
      body: JSON.stringify(body),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    }).catch(() => null)
  }
  return {
    type: options.type,
    label: options.label,
    requiresSecret: options.requiresSecret,
    configSchema,
    async listModels(ctx) {
      const { baseUrl } = configSchema.parse(ctx.config)
      return discoverModels(baseUrl, options.type === 'BAILIAN', headersOf(ctx.secret), ctx.transport)
    },
    async run(ctx: ProviderRunContext) {
      const c: CompatibleConfig = configSchema.parse(ctx.config)
      return runPi(ctx, c)
    },
    async test(ctx) {
      const response = await request(
        ctx,
        {
          model: ctx.modelKey,
          messages: [{ role: 'user', content: 'ping' }],
          max_tokens: 1,
        },
        10000,
      )
      if (!response) throw new AiProviderError('模型服务不可访问（网络错误或超时）')
      await response.body?.cancel()
      if (!response.ok)
        throw new AiProviderError('模型服务不可访问（' + response.status + '），请检查地址、密钥和模型')
      return '模型服务可访问'
    },
  }
}

export const openaiProvider = compatibleProvider({
  type: 'OPENAI',
  label: 'OpenAI 兼容',
  requiresSecret: false,
})
