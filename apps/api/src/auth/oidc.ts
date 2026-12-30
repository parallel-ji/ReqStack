import * as client from 'openid-client'
import type { CustomFetchOptions } from 'openid-client'
import { z } from 'zod'
import {
  AuthError,
  allowHttpAuthEndpoints,
  baseConfig,
  endpoint,
  mapIdentity,
  type AuthContext,
  type LoginProviderAdapter,
} from './provider'

const optional = (label: string) =>
  z.preprocess((v) => (v === '' || v == null ? undefined : v), endpoint(label).optional())

export const oidcConfigSchema = baseConfig
  .extend({
    issuer: endpoint('Issuer '),
    authorizationEndpoint: optional('授权端点'),
    tokenEndpoint: optional('Token 端点'),
    jwksUri: optional('JWKS 地址'),
    userinfoEndpoint: optional('用户信息端点'),
    endSessionEndpoint: optional('注销端点'),
  })
  .strict()

// 自动发现返回的地址也会用于浏览器跳转及服务端请求，包括连接检查时直接访问的 JWKS。
const discoveredEndpoints = z.object({
  issuer: endpoint('Issuer '),
  authorization_endpoint: endpoint('授权端点'),
  token_endpoint: endpoint('Token 端点'),
  jwks_uri: endpoint('JWKS 地址'),
  userinfo_endpoint: endpoint('用户信息端点').optional(),
  end_session_endpoint: endpoint('注销端点').optional(),
})

function customFetch(transport: typeof fetch) {
  return (url: string, options: CustomFetchOptions) =>
    transport(url, {
      method: options.method,
      headers: options.headers,
      body: options.body as BodyInit | null | undefined,
      redirect: options.redirect,
      signal: options.signal,
    })
}

async function configuration(ctx: AuthContext) {
  const c = ctx.config,
    secret = ctx.secret || undefined
  const auth = secret
    ? c.clientAuth === 'post'
      ? client.ClientSecretPost(secret)
      : client.ClientSecretBasic(secret)
    : client.None()
  const metadata = { redirect_uris: [ctx.redirectUri], response_types: ['code'] }
  const allowHttp = allowHttpAuthEndpoints()
  let config: client.Configuration
  if (c.authorizationEndpoint && c.tokenEndpoint && c.jwksUri) {
    const as: any = {
      issuer: c.issuer,
      authorization_endpoint: c.authorizationEndpoint,
      token_endpoint: c.tokenEndpoint,
      jwks_uri: c.jwksUri,
      ...(c.userinfoEndpoint ? { userinfo_endpoint: c.userinfoEndpoint } : {}),
      response_types_supported: ['code'],
      subject_types_supported: ['public'],
      id_token_signing_alg_values_supported: [
        'RS256',
        'RS384',
        'RS512',
        'PS256',
        'ES256',
        'ES384',
        'ES512',
      ],
      code_challenge_methods_supported: ['S256'],
    }
    config = new client.Configuration(as, c.clientId, metadata, auth)
    if (ctx.transport) config[client.customFetch] = customFetch(ctx.transport)
    if (allowHttp) client.allowInsecureRequests(config)
  } else {
    config = await client.discovery(new URL(c.issuer), c.clientId, metadata, auth, {
      execute: allowHttp ? [client.allowInsecureRequests] : [],
      ...(ctx.transport && { [client.customFetch]: customFetch(ctx.transport) }),
    })
    const parsed = discoveredEndpoints.safeParse(config.serverMetadata())
    if (!parsed.success) throw new AuthError('OIDC 自动发现配置不正确：' + parsed.error.issues[0].message)
  }
  // 明文令牌端点没有 TLS 服务器身份验证，另行校验 ID Token 签名。
  const tokenEndpoint = config.serverMetadata().token_endpoint
  if (tokenEndpoint && new URL(tokenEndpoint).protocol === 'http:') client.enableNonRepudiationChecks(config)
  return config
}

export const oidcProvider: LoginProviderAdapter = {
  type: 'OIDC',
  configSchema: oidcConfigSchema,
  async authorizationUrl(ctx, input) {
    const config = await configuration(ctx)
    const scopes = ctx.config.scopes.length ? ctx.config.scopes.join(' ') : 'openid profile email'
    return client
      .buildAuthorizationUrl(config, {
        redirect_uri: ctx.redirectUri,
        scope: scopes,
        state: input.state,
        ...(input.nonce ? { nonce: input.nonce } : {}),
        code_challenge: input.codeChallenge,
        code_challenge_method: 'S256',
      })
      .toString()
  },
  async complete(ctx) {
    const config = await configuration(ctx)
    const tokens = await client.authorizationCodeGrant(config, new URL(ctx.callbackUrl), {
      pkceCodeVerifier: ctx.verifier,
      expectedState: ctx.state,
      ...(ctx.nonce ? { expectedNonce: ctx.nonce } : {}),
    })
    const claims = tokens.claims() as Record<string, unknown> | undefined
    if (!claims?.sub) throw new AuthError('身份提供方未返回有效的 ID Token')
    let data: unknown = claims
    const meta = config.serverMetadata()
    if (meta.userinfo_endpoint && tokens.access_token) {
      const userinfo = await client.fetchUserInfo(config, tokens.access_token, String(claims.sub))
      data = { ...claims, ...userinfo }
    }
    return mapIdentity(data, ctx.config)
  },
  async test(ctx) {
    const config = await configuration(ctx)
    const jwks = config.serverMetadata().jwks_uri
    if (!jwks) throw new AuthError('OIDC 配置缺少 JWKS 地址')
    const response = await (ctx.transport ?? fetch)(jwks, {
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    }).catch(() => null)
    if (!response?.ok) {
      await response?.body?.cancel()
      throw new AuthError('OIDC 公钥地址不可访问（' + (response?.status ?? '网络错误') + '）')
    }
    await response.body?.cancel()
    return 'OIDC 发现文档与公钥地址可访问'
  },
  logoutUrl(config, redirectUri) {
    if (!config.endSessionEndpoint) return undefined
    const url = new URL(config.endSessionEndpoint)
    url.searchParams.set('client_id', config.clientId)
    url.searchParams.set('post_logout_redirect_uri', new URL(redirectUri).origin + '/')
    return url.toString()
  },
}
