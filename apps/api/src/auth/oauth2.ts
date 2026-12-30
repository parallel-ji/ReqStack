import { z } from 'zod'
import {
  AuthError,
  baseConfig,
  endpoint,
  mapIdentity,
  type AuthContext,
  type CallbackContext,
  type LoginProviderAdapter,
} from './provider'

const oauth2ConfigSchema = baseConfig
  .extend({
    authorizationEndpoint: endpoint('授权端点'),
    tokenEndpoint: endpoint('Token 端点'),
    userinfoEndpoint: endpoint('用户信息端点'),
    userinfoAuth: z.enum(['bearer', 'x-auth-token']).default('bearer'),
  })
  .strict()

const send = (transport: typeof fetch, url: string, init: RequestInit) =>
  transport(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(15000) }).catch(() => null)

export const oauth2Provider: LoginProviderAdapter = {
  type: 'OAUTH2',
  configSchema: oauth2ConfigSchema,
  async authorizationUrl(ctx, input) {
    const c = ctx.config
    const url = new URL(c.authorizationEndpoint)
    url.searchParams.set('response_type', 'code')
    url.searchParams.set('client_id', c.clientId)
    url.searchParams.set('redirect_uri', ctx.redirectUri)
    if (c.scopes.length) url.searchParams.set('scope', c.scopes.join(' '))
    url.searchParams.set('state', input.state)
    url.searchParams.set('code_challenge', input.codeChallenge)
    url.searchParams.set('code_challenge_method', 'S256')
    return url.toString()
  },
  async complete(ctx: CallbackContext) {
    const c = ctx.config
    const transport = ctx.transport ?? fetch
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code: ctx.code,
      redirect_uri: ctx.redirectUri,
      code_verifier: ctx.verifier,
    })
    const headers: Record<string, string> = {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    }
    if (ctx.secret && c.clientAuth === 'basic') {
      headers.Authorization =
        'Basic ' + Buffer.from(c.clientId + ':' + ctx.secret).toString('base64')
    } else {
      body.set('client_id', c.clientId)
      if (ctx.secret) body.set('client_secret', ctx.secret)
    }
    const tokenResponse = await send(transport, c.tokenEndpoint, {
      method: 'POST',
      headers,
      body: body.toString(),
    })
    if (!tokenResponse?.ok) {
      await tokenResponse?.body?.cancel()
      throw new AuthError('外部登录换取令牌失败（' + (tokenResponse?.status ?? '网络错误') + '）')
    }
    const token = z
      .object({ access_token: z.string().min(1) })
      .passthrough()
      .safeParse(await tokenResponse.json().catch(() => null))
    if (!token.success) throw new AuthError('外部登录返回的令牌格式不正确')
    const userinfoHeaders: Record<string, string> = { Accept: 'application/json' }
    if (c.userinfoAuth === 'x-auth-token')
      userinfoHeaders['x-auth-token'] = token.data.access_token
    else userinfoHeaders.Authorization = 'Bearer ' + token.data.access_token
    const info = await send(transport, c.userinfoEndpoint, {
      method: 'GET',
      headers: userinfoHeaders,
    })
    if (!info?.ok) {
      await info?.body?.cancel()
      throw new AuthError('获取外部用户信息失败（' + (info?.status ?? '网络错误') + '）')
    }
    const data = await info.json().catch(() => null)
    if (!data || typeof data !== 'object') throw new AuthError('外部用户信息格式不正确')
    return mapIdentity(data, c)
  },
  async test(ctx: AuthContext) {
    const c = ctx.config
    const transport = ctx.transport ?? fetch
    const checks: [string, string][] = [
      [c.authorizationEndpoint, '授权端点'],
      [c.tokenEndpoint, 'Token 端点'],
      [c.userinfoEndpoint, '用户信息端点'],
    ]
    for (const [url, label] of checks) {
      const response = await send(transport, url, { method: 'GET' })
      if (!response) throw new AuthError(label + '不可访问')
      await response.body?.cancel()
      if (response.status >= 500) throw new AuthError(label + '返回服务端错误（' + response.status + '）')
    }
    return 'OAuth2 端点可访问'
  },
}
