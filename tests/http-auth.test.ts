import { generateKeyPairSync, sign } from 'node:crypto'
import request from 'supertest'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { application } from '../apps/api/src/app'
import { db } from '../apps/api/src/core'

describe.skipIf(process.env.REQSTACK_TEST !== '1')('内网 HTTP 登录', () => {
  let app: Awaited<ReturnType<typeof application>>, admin: string
  const api = () => request(app.getHttpServer())
  const base = '/api/v1/auth'
  const providers = '/api/v1/admin/auth-providers'
  const post = (path: string) =>
    api()
      .post(path)
      .set('Authorization', 'Bearer ' + admin)
  beforeAll(async () => {
    app = await application()
    const login = await api()
      .post(base + '/login')
      .send({ username: 'admin', password: process.env.ADMIN_PASSWORD })
      .expect(201)
    admin = login.body.data.token
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })
  afterAll(async () => {
    await app?.close()
    await db.$disconnect()
  })

  it.each(['OAuth2', 'OIDC 手动配置', 'OIDC 自动发现'])(
    '%s 保存、检查、授权、回调和关闭开关',
    async (mode) => {
      const oidc = mode !== 'OAuth2'
      const discover = mode === 'OIDC 自动发现'
      const issuer = discover ? 'http://sso.example.com' : 'http://192.168.1.20:8080'
      const endpoints = {
        authorizationEndpoint: issuer + '/authorize',
        tokenEndpoint: issuer + '/token',
        userinfoEndpoint: issuer + '/userinfo',
      }
      const config = {
        clientId: 'reqstack',
        provisioning: { mode: 'auto' },
        ...(oidc && { issuer }),
        ...(!discover && endpoints),
        ...(oidc && !discover && { jwksUri: issuer + '/jwks', endSessionEndpoint: issuer + '/logout' }),
      }
      const provider = { name: mode, type: oidc ? 'OIDC' : 'OAUTH2', config, enabled: true }
      vi.stubEnv('ALLOW_HTTP_AUTH_ENDPOINTS', 'false')
      await post(providers).send(provider).expect(400)
      vi.stubEnv('ALLOW_HTTP_AUTH_ENDPOINTS', 'true')
      const { id } = (await post(providers).send(provider).expect(201)).body.data
      const check = providers + '/' + id + '/check'
      const auth = base + '/oauth/' + id
      const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
      const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'fixture' }
      let nonce: string | null = null
      const encode = (data: object) => Buffer.from(JSON.stringify(data)).toString('base64url')
      const transport = vi.fn<typeof fetch>(async (input, init) => {
        const url = new URL(String(input))
        if (url.origin !== issuer) throw new Error('意外请求地址')
        if (url.pathname === '/.well-known/openid-configuration')
          return Response.json({
            issuer,
            authorization_endpoint: endpoints.authorizationEndpoint,
            token_endpoint: endpoints.tokenEndpoint,
            userinfo_endpoint: endpoints.userinfoEndpoint,
            jwks_uri: issuer + '/jwks',
          })
        if (url.pathname === '/jwks') return Response.json({ keys: [jwk] })
        if (url.pathname === '/userinfo') return Response.json({ sub: 'demo', name: mode })
        if (url.pathname !== '/token' || init?.method !== 'POST') return Response.json({})
        const token = { access_token: 'fixture', token_type: 'Bearer' }
        if (!oidc) return Response.json(token)
        const now = Math.floor(Date.now() / 1000)
        const claims = { iss: issuer, aud: config.clientId, sub: 'demo', nonce, iat: now, exp: now + 60 }
        const payload = encode({ alg: 'RS256', kid: jwk.kid }) + '.' + encode(claims)
        const signature = sign('sha256', Buffer.from(payload), privateKey).toString('base64url')
        return Response.json({ ...token, id_token: payload + '.' + signature })
      })
      vi.stubGlobal('fetch', transport)
      await post(check).send({}).expect(201)
      transport.mockClear()
      const start = await api()
        .post(auth + '/start')
        .send({})
        .expect(201)
      const url = new URL(start.body.data.authorizeUrl)
      expect(url.origin + url.pathname).toBe(endpoints.authorizationEndpoint)
      expect(url.searchParams.get('code_challenge_method')).toBe('S256')
      nonce = url.searchParams.get('nonce')
      if (oidc) expect(nonce).toBeTruthy()
      const callback = await api()
        .get(auth + '/callback')
        .query({ code: 'demo-code', state: url.searchParams.get('state') })
        .expect(302)
      const ticket = new URL(callback.headers.location).searchParams.get('ticket')
      expect(ticket).toBeTruthy()
      await api()
        .post(base + '/exchange')
        .send({ ticket })
        .expect(201)
      const paths = transport.mock.calls.map(([input]) => new URL(String(input)).pathname)
      expect(paths).toContain('/userinfo')
      if (oidc) expect(paths).toContain('/jwks')
      if (discover) expect(paths).toContain('/.well-known/openid-configuration')

      vi.stubEnv('ALLOW_HTTP_AUTH_ENDPOINTS', 'false')
      transport.mockClear()
      await post(check).send({}).expect(400)
      await api()
        .post(auth + '/start')
        .send({})
        .expect(400)
      const denied = await api()
        .get(auth + '/callback')
        .expect(302)
      expect(new URL(denied.headers.location).searchParams.get('message')).toContain('必须使用 HTTPS')
      expect(transport).not.toHaveBeenCalled()
    },
  )
})
