import { afterEach, describe, it, expect, vi } from 'vitest'
import { safeReturnTo } from '../apps/api/src/auth/service'
import { oauth2Provider } from '../apps/api/src/auth/oauth2'
import { oidcProvider } from '../apps/api/src/auth/oidc'
import { AuthError, mapIdentity, type ClaimMapping } from '../apps/api/src/auth/provider'
import { encryptSecret, decryptSecret, secretsReady } from '../apps/api/src/secrets'

afterEach(() => vi.unstubAllEnvs())

const mapping: ClaimMapping = {
  subject: 'sub',
  name: 'name',
  email: 'email',
  username: 'preferred_username',
}
const provisioning = {
  mode: 'bind' as const,
  defaultRoles: ['SUBMITTER'] as any,
  defaultDomains: [],
  allowedEmailDomains: [],
  allowUnverifiedEmail: false,
}
const oauthConfig = {
  clientId: 'reqstack',
  scopes: ['openid', 'profile'],
  clientAuth: 'basic' as const,
  claimMapping: mapping,
  provisioning,
}

describe('登录安全工具', () => {
  it('只允许站内相对跳转地址', () => {
    expect(safeReturnTo('/requirements/1?q=a#x')).toBe('/requirements/1?q=a#x')
    expect(safeReturnTo('')).toBe('/')
    expect(safeReturnTo('https://evil.example.com/')).toBe('/')
    expect(safeReturnTo('//evil.example.com')).toBe('/')
    expect(safeReturnTo('/\\evil')).toBe('/')
    expect(safeReturnTo('/a\nb')).toBe('/')
    expect(safeReturnTo(undefined)).toBe('/')
  })
  it('密钥加密存储且可校验完整性', () => {
    const old = process.env.SECRETS_KEY
    try {
      process.env.SECRETS_KEY = Buffer.alloc(32, 5).toString('hex')
      expect(secretsReady()).toBe(true)
      const encrypted = encryptSecret('super-secret-value')
      expect(encrypted).not.toContain('super-secret-value')
      expect(encrypted.split('.')).toHaveLength(4)
      expect(decryptSecret(encrypted)).toBe('super-secret-value')
      const parts = encrypted.split('.')
      parts[3] = Buffer.from('tampered').toString('base64')
      expect(() => decryptSecret(parts.join('.'))).toThrow()
      delete process.env.SECRETS_KEY
      expect(secretsReady()).toBe(false)
      expect(() => encryptSecret('x')).toThrow()
    } finally {
      if (old === undefined) delete process.env.SECRETS_KEY
      else process.env.SECRETS_KEY = old
    }
  })
  it('按配置映射外部身份并规范化邮箱', () => {
    const identity = mapIdentity(
      { account: { id: 'u-9' }, profile: { title: '张三', mail: 'ZhangSan@Example.com' } },
      {
        claimMapping: { subject: 'account.id', name: 'profile.title', email: 'profile.mail', username: 'account.id' },
      },
    )
    expect(identity).toEqual({
      subject: 'u-9',
      name: '张三',
      email: 'zhangsan@example.com',
      username: 'u-9',
      emailVerified: false,
    })
    expect(() => mapIdentity({}, { claimMapping: mapping })).toThrow(AuthError)
  })
})

describe('OAuth2 标准适配器', () => {
  it('生成带 PKCE 与 state 的授权地址', async () => {
    const url = new URL(
      await oauth2Provider.authorizationUrl(
        {
          config: {
            ...oauthConfig,
            authorizationEndpoint: 'https://idp.example.com/authorize',
            tokenEndpoint: 'https://idp.example.com/token',
            userinfoEndpoint: 'https://idp.example.com/userinfo',
          },
          secret: 'topsecret',
          redirectUri: 'https://reqstack.example.com/api/v1/auth/oauth/1/callback',
        },
        { state: 'state-1', codeChallenge: 'challenge-1' },
      ),
    )
    expect(url.origin + url.pathname).toBe('https://idp.example.com/authorize')
    expect(url.searchParams.get('response_type')).toBe('code')
    expect(url.searchParams.get('client_id')).toBe('reqstack')
    expect(url.searchParams.get('redirect_uri')).toBe(
      'https://reqstack.example.com/api/v1/auth/oauth/1/callback',
    )
    expect(url.searchParams.get('scope')).toBe('openid profile')
    expect(url.searchParams.get('state')).toBe('state-1')
    expect(url.searchParams.get('code_challenge')).toBe('challenge-1')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
  })
  it('支持 x-auth-token 请求头并读取嵌套字段映射', async () => {
    vi.stubEnv('ALLOW_HTTP_AUTH_ENDPOINTS', 'true')
    const seen: Record<string, string | null> = {}
    const transport: typeof fetch = async (input, init) => {
      if (String(input).endsWith('/token')) return Response.json({ access_token: 'at-x' })
      const headers = new Headers(init?.headers)
      seen.token = headers.get('x-auth-token')
      seen.authorization = headers.get('authorization')
      return Response.json({
        success: true,
        code: 200,
        dataMap: { id: 'u-9', name: '张三', email: 'ZhangSan@Example.com' },
      })
    }
    const config = oauth2Provider.configSchema.parse({
      ...oauthConfig,
      authorizationEndpoint: 'http://sso.example.com/authorize',
      tokenEndpoint: 'http://sso.example.com/token',
      userinfoEndpoint: 'http://sso.example.com/userInfo',
      userinfoAuth: 'x-auth-token',
      claimMapping: {
        subject: 'dataMap.id',
        name: 'dataMap.name',
        email: 'dataMap.email',
        username: 'dataMap.name',
      },
    })
    const identity = await oauth2Provider.complete({
      config,
      secret: 'topsecret',
      redirectUri: 'http://127.0.0.1:3100/api/v1/auth/oauth/1/callback',
      code: 'c',
      state: 's',
      verifier: 'v',
      callbackUrl: 'http://127.0.0.1:3100/api/v1/auth/oauth/1/callback?code=c&state=s',
      transport,
    })
    expect(seen).toEqual({ token: 'at-x', authorization: null })
    expect(identity).toMatchObject({
      subject: 'u-9',
      name: '张三',
      email: 'zhangsan@example.com',
      username: '张三',
    })
    const defaults = oauth2Provider.configSchema.parse({
      ...oauthConfig,
      authorizationEndpoint: 'https://idp.example.com/authorize',
      tokenEndpoint: 'https://idp.example.com/token',
      userinfoEndpoint: 'https://idp.example.com/userinfo',
    })
    expect(defaults.userinfoAuth).toBe('bearer')
  })
  it('授权码换取令牌并读取用户信息', async () => {
    const calls: string[] = []
    const transport: typeof fetch = async (input, init) => {
      const url = String(input)
      calls.push(url)
      if (url === 'https://idp.example.com/token') {
        expect(init?.method).toBe('POST')
        const headers = new Headers(init?.headers)
        expect(headers.get('authorization')).toBe(
          'Basic ' + Buffer.from('reqstack:topsecret').toString('base64'),
        )
        const body = new URLSearchParams(String(init?.body))
        expect(body.get('grant_type')).toBe('authorization_code')
        expect(body.get('code')).toBe('code-1')
        expect(body.get('redirect_uri')).toBe(
          'https://reqstack.example.com/api/v1/auth/oauth/1/callback',
        )
        expect(body.get('code_verifier')).toBe('verifier-1')
        return Response.json({ access_token: 'at-1', token_type: 'Bearer' })
      }
      if (url === 'https://idp.example.com/userinfo') {
        expect(new Headers(init?.headers).get('authorization')).toBe('Bearer at-1')
        return Response.json({
          sub: 'u-1',
          name: '张三',
          email: 'ZhangSan@Example.com',
          preferred_username: 'zhangsan',
          email_verified: true,
        })
      }
      return Response.json({}, { status: 404 })
    }
    const identity = await oauth2Provider.complete({
      config: {
        ...oauthConfig,
        authorizationEndpoint: 'https://idp.example.com/authorize',
        tokenEndpoint: 'https://idp.example.com/token',
        userinfoEndpoint: 'https://idp.example.com/userinfo',
      },
      secret: 'topsecret',
      redirectUri: 'https://reqstack.example.com/api/v1/auth/oauth/1/callback',
      code: 'code-1',
      state: 'state-1',
      verifier: 'verifier-1',
      callbackUrl: 'https://reqstack.example.com/api/v1/auth/oauth/1/callback?code=code-1&state=state-1',
      transport,
    })
    expect(calls).toEqual(['https://idp.example.com/token', 'https://idp.example.com/userinfo'])
    expect(identity).toEqual({
      subject: 'u-1',
      name: '张三',
      email: 'zhangsan@example.com',
      username: 'zhangsan',
      emailVerified: true,
    })
  })
  it('支持 client_secret_post 并拒绝异常响应', async () => {
    let tokenBody = ''
    let authHeader: string | null = null
    const transport: typeof fetch = async (input, init) => {
      if (String(input) === 'https://idp.example.com/token') {
        tokenBody = String(init?.body)
        authHeader = new Headers(init?.headers).get('authorization')
        return Response.json({ access_token: 'at-2' })
      }
      return Response.json({ sub: 'u-2' })
    }
    const config = {
      ...oauthConfig,
      clientAuth: 'post' as const,
      authorizationEndpoint: 'https://idp.example.com/authorize',
      tokenEndpoint: 'https://idp.example.com/token',
      userinfoEndpoint: 'https://idp.example.com/userinfo',
    }
    const base = {
      config,
      secret: 'topsecret',
      redirectUri: 'https://reqstack.example.com/api/v1/auth/oauth/1/callback',
      code: 'c',
      state: 's',
      verifier: 'v',
      callbackUrl: 'https://reqstack.example.com/cb?code=c&state=s',
      transport,
    }
    await oauth2Provider.complete(base)
    const body = new URLSearchParams(tokenBody)
    expect(authHeader).toBeNull()
    expect(body.get('client_id')).toBe('reqstack')
    expect(body.get('client_secret')).toBe('topsecret')
    await expect(
      oauth2Provider.complete({
        ...base,
        transport: async () => Response.json({}, { status: 400 }),
      }),
    ).rejects.toThrow('换取令牌失败')
    await expect(
      oauth2Provider.complete({
        ...base,
        transport: async () => Response.json({ token_type: 'Bearer' }),
      }),
    ).rejects.toThrow('令牌格式不正确')
    await expect(
      oauth2Provider.complete({
        ...base,
        transport: async (input) =>
          String(input).endsWith('/token')
            ? Response.json({ access_token: 'at' })
            : Response.json({}, { status: 500 }),
      }),
    ).rejects.toThrow('获取外部用户信息失败')
  })
  it('自动开通默认角色接受动态角色编码、去重并拒绝自动开通空角色', () => {
    const base = {
      clientId: 'reqstack',
      scopes: [],
      clientAuth: 'basic',
      authorizationEndpoint: 'https://idp.example.com/authorize',
      tokenEndpoint: 'https://idp.example.com/token',
      userinfoEndpoint: 'https://idp.example.com/userinfo',
    }
    const roles = oauth2Provider.configSchema.parse({
      ...base,
      provisioning: { defaultRoles: ['OWNER', 'SUBMITTER', 'TEAM', 'custom-role', 'OWNER'] },
    })
    expect(roles.provisioning.defaultRoles).toEqual(['OWNER', 'SUBMITTER', 'TEAM', 'custom-role'])
    const empty = oauth2Provider.configSchema.safeParse({
      ...base,
      provisioning: { mode: 'auto', defaultRoles: [] },
    })
    expect(empty.success).toBe(false)
    const defaults = oauth2Provider.configSchema.parse(base)
    expect(defaults.provisioning.defaultRoles).toEqual(['SUBMITTER'])
  })
})

describe('统一登录 HTTP 开关', () => {
  const http = 'http://sso.example.com'
  const oauth = {
    ...oauthConfig,
    authorizationEndpoint: http + '/authorize',
    tokenEndpoint: http + '/token',
    userinfoEndpoint: http + '/userinfo',
  }
  const oidc = { ...oauthConfig, issuer: http }
  it.each([undefined, 'production', 'development', 'test'])('NODE_ENV=%s 时仅 true 放行 HTTP', (env) => {
    vi.stubEnv('NODE_ENV', env)
    for (const value of [undefined, '', 'false', '1', 'invalid', 'true']) {
      vi.stubEnv('ALLOW_HTTP_AUTH_ENDPOINTS', value)
      expect(oauth2Provider.configSchema.safeParse(oauth).success).toBe(value === 'true')
      expect(oidcProvider.configSchema.safeParse(oidc).success).toBe(value === 'true')
      expect(oidcProvider.configSchema.safeParse({ ...oidc, issuer: 'https://idp.example.com' }).success).toBe(true)
    }
  })

  it('开启后仍拒绝凭据、查询参数、片段、非法 URL 和其他协议', () => {
    vi.stubEnv('ALLOW_HTTP_AUTH_ENDPOINTS', 'true')
    for (const url of [
      'http://user:pass@idp.example.com/authorize',
      'https://idp.example.com/authorize?client_id=x',
      'http://idp.example.com/authorize#frag',
      'ftp://idp.example.com',
      '无效地址',
    ]) {
      expect(oauth2Provider.configSchema.safeParse({ ...oauth, authorizationEndpoint: url }).success).toBe(false)
      expect(oidcProvider.configSchema.safeParse({ ...oidc, endSessionEndpoint: url }).success).toBe(false)
    }
  })

  it.each(['authorization_endpoint', 'token_endpoint', 'jwks_uri', 'userinfo_endpoint', 'end_session_endpoint'])(
    'HTTPS 发现文档中的 HTTP %s 也受开关控制',
    async (field) => {
      const issuer = 'https://idp.example.com'
      const metadata = {
        issuer,
        authorization_endpoint: issuer + '/authorize',
        token_endpoint: issuer + '/token',
        jwks_uri: issuer + '/jwks',
        [field]: http + '/service',
      }
      const transport = vi.fn<typeof fetch>(async () => Response.json(metadata))
      const ctx = {
        config: oidcProvider.configSchema.parse({ ...oidc, issuer }),
        redirectUri: 'http://reqstack.example.com/callback',
        secret: null,
        transport,
      }
      vi.stubEnv('ALLOW_HTTP_AUTH_ENDPOINTS', 'false')
      await expect(oidcProvider.test(ctx)).rejects.toThrow('必须使用 HTTPS')
      expect(transport).toHaveBeenCalledTimes(1)
      vi.stubEnv('ALLOW_HTTP_AUTH_ENDPOINTS', 'true')
      await expect(oidcProvider.test(ctx)).resolves.toContain('可访问')
      expect(String(transport.mock.calls.at(-1)?.[0])).toBe(metadata.jwks_uri)
    },
  )
})

describe('OIDC 标准适配器', () => {
  it('使用手工元数据生成授权地址', async () => {
    const config = oidcProvider.configSchema.parse({
      issuer: 'https://idp.example.com',
      authorizationEndpoint: 'https://idp.example.com/authorize',
      tokenEndpoint: 'https://idp.example.com/token',
      jwksUri: 'https://idp.example.com/jwks',
      clientId: 'reqstack',
      scopes: [],
      clientAuth: 'post',
    })
    const url = new URL(
      await oidcProvider.authorizationUrl(
        {
          config,
          secret: 'topsecret',
          redirectUri: 'http://127.0.0.1:3100/api/v1/auth/oauth/1/callback',
        },
        { state: 'state-1', nonce: 'nonce-1', codeChallenge: 'challenge-1' },
      ),
    )
    expect(url.origin + url.pathname).toBe('https://idp.example.com/authorize')
    expect(url.searchParams.get('response_type')).toBe('code')
    expect(url.searchParams.get('client_id')).toBe('reqstack')
    expect(url.searchParams.get('redirect_uri')).toBe(
      'http://127.0.0.1:3100/api/v1/auth/oauth/1/callback',
    )
    expect(url.searchParams.get('scope')).toBe('openid profile email')
    expect(url.searchParams.get('state')).toBe('state-1')
    expect(url.searchParams.get('nonce')).toBe('nonce-1')
    expect(url.searchParams.get('code_challenge')).toBe('challenge-1')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
  })
})
